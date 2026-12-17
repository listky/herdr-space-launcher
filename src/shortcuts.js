import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { herdr } from './herdr.js'
import { t } from './i18n.js'

const actions = ['open', 'bookmark']
const titles = ['Workspace Launcher', 'Add to Workspace Launcher']
const defaults = ['f', 'a']
// Herdr gives user commands priority over built-ins, even with a clean config check.
const reserved = 'bceghjklnopqrsvwxz'

function read(file) {
  const info = fs.lstatSync(file, { throwIfNoEntry: false })
  if (!info) return null
  if (!info.isFile() || info.nlink !== 1) throw new Error(t('keysUnsupported'))
  const data = fs.readFileSync(file)
  const text = data.toString('utf8')
  if (!Buffer.from(text).equals(data)) throw new Error(t('keysUnsupported'))
  return text
}

// Only edit plain [[keys.command]] entries. Preserve comments, quoting, BOM and line endings.
export function inspectKeys(text) {
  const rows = text.split('\n')
  const entries = [null, null]
  let prefix = 'Ctrl+B', section = '', block = {}
  const unsupported = () => { throw new Error(t('keysUnsupported')) }
  if (/^(?!\s*#).*?(?:"""|''')/m.test(text)) unsupported()
  function finish() {
    if (section !== '[[keys.command]]') return
    const i = actions.findIndex(id => block.command === `workspace-launcher.${id}`)
    if (i < 0) return
    if (entries[i] || block.type !== 'plugin_action' || !/^prefix\+[a-z]$/.test(block.key)) unsupported()
    entries[i] = { key: block.key.at(-1), row: block.row }
  }
  for (const [row, value] of rows.entries()) {
    const line = value.trim()
    if (!line || line.startsWith('#')) continue
    if (line.startsWith('[')) {
      finish()
      section = line.split('#')[0].replace(/\s/g, '')
      block = {}
      continue
    }
    const field = /^(key|type|command|prefix)\s*=\s*(["'])(.*?)\2\s*(?:#.*)?$/.exec(line)
    if (section === '[keys]' && /^prefix\s*=/.test(line)) prefix = field?.[3] || 'prefix'
    if (section === '[[keys.command]]' && field) {
      block[field[1]] = field[3]
      if (field[1] === 'key') block.row = row
    }
    if (/workspace-launcher\.(open|bookmark)/.test(line.split('#')[0]) &&
        (section !== '[[keys.command]]' || field?.[1] !== 'command')) unsupported()
  }
  finish()
  return { entries, prefix, keys: entries.map((entry, i) => entry?.key ?? defaults[i]) }
}

export function updateKeys(text, keys) {
  const { entries } = inspectKeys(text)
  if (keys.length !== 2 || keys[0] === keys[1]) throw new Error(t('keysDuplicate'))
  const rows = text.split('\n')
  const nl = text.includes('\r\n') ? '\r\n' : '\n'
  let extra = ''
  for (const [i, key] of keys.entries()) {
    const entry = entries[i]
    if (entry?.key === key) continue
    if (!/^[a-z]$/.test(key) || reserved.includes(key)) throw new Error(t('keysBusy', { key }))
    if (entry) {
      rows[entry.row] = rows[entry.row].replace(`prefix+${entry.key}`, `prefix+${key}`)
    } else {
      extra += [ '[[keys.command]]', `key = "prefix+${key}"`, 'type = "plugin_action"',
        `command = "workspace-launcher.${actions[i]}"`, `description = "${titles[i]}"`, '', '' ].join(nl)
    }
  }
  return rows.join('\n') + (extra && text ? (text.endsWith('\n') ? nl : nl + nl) : '') + extra.trimEnd() + (extra ? nl : '')
}

function check(file) {
  try {
    execFileSync(process.env.HERDR_BIN_PATH || 'herdr', ['config', 'check'], {
      env: { ...process.env, HERDR_CONFIG_PATH: file }, windowsHide: true, timeout: 5000, stdio: 'pipe'
    })
  } catch { throw new Error(t('keysInvalid')) }
}

async function reload() {
  const result = await herdr('server', 'reload-config')
  if (result?.status !== 'applied' || result.diagnostics?.length) throw new Error(t('keysInvalid'))
}

export function shortcuts(file, state, validate = check, apply = reload) {
  const skipped = path.join(state, 'shortcuts-skipped')
  function load() {
    if (!path.isAbsolute(file)) throw new Error(t('keysUnsupported'))
    const original = read(file)
    return { original, ...inspectKeys(original ?? '') }
  }
  return {
    load,
    first() {
      if (fs.existsSync(skipped)) return null
      const info = load()
      return info.entries.every(Boolean) ? null : info
    },
    skip() {
      fs.mkdirSync(state, { recursive: true })
      fs.writeFileSync(skipped, '', { flag: 'wx' })
    },
    async save({ original, keys }) {
      const next = updateKeys(original ?? '', keys)
      const lock = file + '.workspace-launcher.lock'
      const tmp = `${file}.${randomUUID()}.tmp`
      fs.mkdirSync(path.dirname(file), { recursive: true })
      const fd = fs.openSync(lock, 'wx')
      try {
        fs.writeFileSync(tmp, next, { flag: 'wx', flush: true })
        validate(tmp)
        if (read(file) !== original) throw new Error(t('keysChanged'))
        if (next === original) {
          try { return await apply() } catch { throw new Error(t('keysInvalid')) }
        }
        if (original !== null) fs.writeFileSync(`${file}.bak-launcher-${Date.now()}`, original, { flag: 'wx', flush: true })
        fs.renameSync(tmp, file)
        try { await apply() } catch {
          if (read(file) !== next) throw new Error(t('keysChanged'))
          if (original === null) fs.unlinkSync(file)
          else {
            fs.writeFileSync(tmp, original, { flag: 'wx', flush: true })
            fs.renameSync(tmp, file)
          }
          try { await apply() } catch { /* The original file is already restored. */ }
          throw new Error(t('keysRolledBack'))
        }
      } finally {
        fs.closeSync(fd)
        fs.rmSync(lock, { force: true })
        fs.rmSync(tmp, { force: true })
      }
    }
  }
}

export function pluginShortcuts(env = process.env) {
  if (!env.HERDR_PLUGIN_CONFIG_DIR || !env.HERDR_PLUGIN_STATE_DIR) return null
  const file = env.HERDR_CONFIG_PATH || path.resolve(env.HERDR_PLUGIN_CONFIG_DIR, '../../..', 'config.toml')
  return shortcuts(file, env.HERDR_PLUGIN_STATE_DIR)
}
