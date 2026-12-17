import { t } from './i18n.js'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { directory, samePath } from './projects.js'
import { agentFor, agents } from './preferences.js'

const execute = promisify(execFile)

export function herdr(...args) {
  return request(args)
}

export function listPanes(signal) {
  return request(['pane', 'list'], signal)
}

async function request(args, signal) {
  let output
  try {
    const result = await execute(process.env.HERDR_BIN_PATH || 'herdr', args, {
      windowsHide: true, timeout: 8000, maxBuffer: 8 * 1024 * 1024, signal
    })
    output = result.stdout
  } catch (err) {
    let api
    try { api = JSON.parse(err.stderr).error } catch { /* CLI unavailable */ }
    if (api) throw Object.assign(new Error(api.message), { code: api.code })
    throw new Error(t('herdrUnavailable', { detail: err.stderr?.trim() || err.message }))
  }
  if (args[0] === 'pane' && args[1] === 'read') return output.trimEnd()
  if (!output.trim()) return
  return JSON.parse(output).result
}

export async function notify(message) {
  const result = await herdr('notification', 'show', 'Workspace Launcher', '--body', message, '--sound', 'none')
  if (!result.shown) console.log(message)
}

const commands = agents.filter(agent => agent !== 'terminal')
const activeAgent = pane => pane.agent_status === 'exited' ? undefined : pane.agent?.toLowerCase()
const sameSession = (project, session) => !project.session || project.session === session
const bound = (project, pane) => pane.pane_id === project.paneId && pane.workspace_id === project.workspaceId

export function choosePane(project, panes, session, agent) {
  const candidates = panes.filter(p => samePath(p.cwd, project.path))
  const local = sameSession(project, session) && project.workspaceId
    ? candidates.filter(p => p.workspace_id === project.workspaceId) : []
  const cached = local.find(p => bound(project, p))
  if (cached && keepBinding(cached, agent)) return cached
  const matches = p => activeAgent(p) === agent
  const pool = local.length ? local : candidates
  return pool.find(matches) || candidates.find(matches) || cached || pool.find(p => !activeAgent(p)) || pool[0]
}

function keepBinding(pane, agent) {
  const running = activeAgent(pane)
  // Unknown applications stay bound and are rejected by launch without touching input.
  return agent === 'terminal' || running === agent || (running && !commands.includes(running))
}

async function lookup(project, session, agent, call) {
  if (sameSession(project, session) && project.paneId) {
    try {
      const { pane } = await call('pane', 'get', project.paneId)
      if (bound(project, pane) && samePath(pane.cwd, project.path)) {
        if (keepBinding(pane, agent)) return pane
      } else if (project.terminalId && project.terminalId === pane.terminal_id) {
        throw new Error(t('cwdChanged'))
      }
    } catch (err) {
      if (!['pane_not_found', 'workspace_not_found'].includes(err.code)) throw err
    }
  }
  // Check for a live match before starting a duplicate or reporting an agent conflict.
  const { panes } = await call('pane', 'list')
  return choosePane(project, panes, session, agent)
}

async function launch(pane, project, agent, call) {
  const command = commands.find(name => name === agent)
  if (!command) throw new Error(t('invalidConfig'))
  const id = pane.pane_id
  // On Windows process-info alone can report pwsh even while an application owns input.
  // Only submit a fixed command to an empty, standard PowerShell prompt.
  for (let i = 0; i < 24; i++) {
    if (!samePath(pane.cwd, project.path)) throw new Error(t('cwdMismatch'))
    const running = activeAgent(pane)
    if (running === agent) return
    if (running) throw new Error(t('agentRunning', { agent: pane.agent }))
    const last = await call('pane', 'read', id, '--source', 'recent-unwrapped', '--lines', '1')
    if (last.toLowerCase() === `ps ${pane.cwd}>`.toLowerCase()) {
      const { process_info: info } = await call('pane', 'process-info', '--pane', id)
      if (info.foreground_processes.length !== 1 || !info.foreground_processes.some(p =>
        p.pid === info.shell_pid && /^pwsh(?:\.exe)?$/i.test(p.name))) break
      await call('pane', 'run', id, command)
      return confirmStart(id, project.path, command, call)
    }
    await delay(100)
    pane = (await call('pane', 'get', id)).pane
  }
  throw new Error(t('promptRequired'))
}

async function confirmStart(id, cwd, agent, call) {
  const deadline = Date.now() + 12000
  const invocation = new RegExp(`^PS .+?>[ \\t]*${agent}[ \\t]*$`, 'im')
  const missing = new RegExp(`${agent}.*(?:not recognized|无法识别|不会被识别|找不到|项识别为)|CommandNotFoundException|^error: CommandNotFound$`, 'im')
  while (Date.now() < deadline) {
    await delay(150)
    const { pane } = await call('pane', 'get', id)
    if (!samePath(pane.cwd, cwd)) throw new Error(t('cwdMismatch'))
    if (activeAgent(pane) === agent) return
    const tail = await call('pane', 'read', id, '--source', 'recent-unwrapped', '--lines', '6')
    // Ignore diagnostics left in scrollback by a previous attempt.
    const latest = tail.split(invocation).at(-1)
    if (missing.test(latest)) throw new Error(t('agentMissing', { agent }))
    if (/^PS .+>$/i.test(tail.split('\n').at(-1))) throw new Error(t('agentExited', { agent }))
  }
  throw new Error(t('startUnconfirmed'))
}

export async function openProject(store, id, call = herdr, session = process.env.HERDR_SOCKET_PATH) {
  const { projects, defaultAgent } = store.read()
  const project = projects.find(p => p.id === id)
  if (!project) throw new Error(t('projectRemoved'))
  const agent = agentFor(project, defaultAgent)
  const cwd = directory(project.path)
  let pane = await lookup(project, session, agent, call)
  let focused = false
  try {
    if (!pane) {
      const created = await call('workspace', 'create', '--cwd', cwd, '--label', project.name, '--focus')
      pane = created.root_pane
      focused = true
    } else {
      const { workspace } = await call('workspace', 'focus', pane.workspace_id)
      focused = true
      if (workspace.active_tab_id !== pane.tab_id) await call('tab', 'focus', pane.tab_id)
    }
    // Persist only the actual layout, even on startup failure. Agent status is always live.
    store.bind(project, pane, session)
    if (agent !== 'terminal') await launch(pane, project, agent, call)
    store.opened(project)
    return pane.pane_id
  } catch (error) {
    error.focusChanged = focused
    throw error
  }
}
