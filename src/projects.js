import { t } from './i18n.js'
import fs from 'node:fs'
import path, { win32 } from 'node:path'
import { randomUUID } from 'node:crypto'
import { agents, orders } from './preferences.js'

export function normalize(input) {
  const value = input.trim().replace(/^"(.*)"$/, '$1').replaceAll('/', '\\')
  if (!/^(?:[a-z]:\\|\\\\[^\\?.][^\\]*\\[^\\]+)/i.test(value) || /[\x00-\x1f"<>|*?]/.test(value)) {
    throw new Error(t('absolutePath'))
  }
  const full = win32.normalize(value)
  return full === win32.parse(full).root ? full : full.replace(/\\$/, '')
}

const key = p => normalize(p).toLowerCase()
const displayName = value => typeof value === 'string' && !/[\x00-\x1f\x7f-\x9f]/.test(value) ? value.trim() : ''
export function samePath(a, b) {
  try { return key(a) === key(b) } catch { return false }
}

export function directory(input) {
  const full = normalize(input)
  try { if (fs.statSync(full).isDirectory()) return full } catch { /* unavailable */ }
  throw new Error(t('unavailable', { path: full }))
}

function validate(data) {
  if (data?.version !== 1 || !agents.includes(data.defaultAgent) || !Array.isArray(data.projects) ||
      (data.order !== undefined && !orders.includes(data.order)) ||
      (data.showStatus !== undefined && typeof data.showStatus !== 'boolean')) {
    throw new Error(t('invalidConfig'))
  }
  const ids = new Set(), paths = new Set()
  for (const p of data.projects) {
    const text = v => typeof v === 'string' && v.trim() && !/[\x00-\x1f]/.test(v)
    if (!p || !text(p.id) || !text(p.name) || !text(p.path) || !text(p.createdAt) ||
        !Number.isFinite(Date.parse(p.createdAt)) || !['manual', 'bookmark'].includes(p.source) ||
        [p.workspaceId, p.paneId, p.terminalId, p.session].some(v => v != null && !text(v)) ||
        (p.agentOverride != null && !agents.includes(p.agentOverride)) ||
        [p.pinned, p.autoStart].some(v => v !== undefined && typeof v !== 'boolean') ||
        (p.lastOpenedAt !== undefined && (!text(p.lastOpenedAt) || !Number.isFinite(Date.parse(p.lastOpenedAt)))) ||
        ids.has(p.id) || paths.has(key(p.path))) throw new Error(t('invalidProject'))
    ids.add(p.id)
    paths.add(key(p.path))
  }
  return data
}

export class Projects {
  constructor(root = process.env.HERDR_PLUGIN_STATE_DIR) {
    if (!root) throw new Error(t('pluginRequired'))
    fs.mkdirSync(root, { recursive: true })
    this.file = path.join(root, 'projects.json')
  }

  read() {
    try {
      return validate(JSON.parse(fs.readFileSync(this.file, 'utf8').replace(/^\uFEFF/, '')))
    } catch (err) {
      if (err.code === 'ENOENT') return { version: 1, defaultAgent: 'pi-bolt', projects: [] }
      throw new Error(t('readFailed', { path: this.file, detail: err.message }))
    }
  }

  // Re-read inside the lock so an already-open picker cannot overwrite a new bookmark.
  update(change) {
    const lock = `${this.file}.lock`
    try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }) } catch (err) {
      if (err.code === 'EEXIST') throw new Error(t('locked', { path: lock }))
      throw err
    }
    const tmp = `${this.file}.${randomUUID()}.tmp`
    try {
      const data = this.read()
      const result = change(data.projects, data)
      if (result !== false) {
        fs.writeFileSync(tmp, JSON.stringify(validate(data), null, 2) + '\n', { flag: 'wx', flush: true })
        fs.renameSync(tmp, this.file)
      }
      return result
    } finally {
      fs.unlinkSync(lock)
      fs.rmSync(tmp, { force: true })
    }
  }

  add(input, context) {
    const full = directory(input)
    const label = displayName(context?.workspace_label)
    return this.update(list => {
      const existing = list.find(p => samePath(p.path, full))
      if (existing) {
        if (!label || label === existing.name) return false
        existing.name = label
        return existing
      }
      const project = {
        id: randomUUID(), name: label || win32.basename(full) || full, path: full,
        source: context ? 'bookmark' : 'manual', createdAt: new Date().toISOString(),
        workspaceId: context?.workspace_id ?? null, paneId: context?.focused_pane_id ?? null,
        session: context ? process.env.HERDR_SOCKET_PATH : undefined
      }
      list.push(project)
      return project
    })
  }

  bookmark(context) {
    const cwd = context.workspace_cwd || context.focused_pane_cwd
    if (!cwd) throw new Error(t('selectRoot'))
    return this.add(cwd, context)
  }

  rename(project, value) {
    const name = displayName(value)
    if (!name) throw new Error(t('invalidName'))
    return this.update(list => {
      const saved = list.find(p => p.id === project.id && samePath(p.path, project.path))
      if (!saved) throw new Error(t('projectRemoved'))
      if (saved.name !== project.name) throw new Error(t('projectChanged'))
      if (saved.name === name) return false
      saved.name = name
      return saved
    })
  }

  setOptions({ defaultAgent, order, showStatus }) {
    this.update((_, data) => { Object.assign(data, { defaultAgent, order, showStatus }) })
  }

  edit(project, { pinned, agentOverride, autoStart, name }) {
    if (name !== undefined && !displayName(name)) throw new Error(t('invalidName'))
    return this.update(list => {
      const saved = list.find(p => p.id === project.id && samePath(p.path, project.path))
      if (!saved) throw new Error(t('projectRemoved'))
      for (const [key, value] of Object.entries({ pinned, agentOverride, autoStart, name: name?.trim() })) {
        if (value === undefined) continue
        if (saved[key] !== project[key]) throw new Error(t('projectChanged'))
        if (value === null) delete saved[key]
        else saved[key] = value
      }
      return saved
    })
  }

  opened(project) {
    this.update(list => {
      const saved = list.find(p => p.id === project.id && samePath(p.path, project.path))
      if (!saved) return false
      saved.lastOpenedAt = new Date().toISOString()
    })
  }

  remove(id) {
    return this.update(list => {
      const i = list.findIndex(p => p.id === id)
      if (i < 0) return false
      list.splice(i, 1)
      return true
    })
  }

  bind(project, pane, session) {
    const binding = { workspaceId: pane.workspace_id, paneId: pane.pane_id, terminalId: pane.terminal_id, session }
    if (Object.entries(binding).every(([k, v]) => project[k] === v)) return
    this.update(list => {
      const saved = list.find(p => p.id === project.id && samePath(p.path, project.path))
      if (!saved) throw new Error(t('projectChanged'))
      Object.assign(saved, binding)
    })
  }
}
