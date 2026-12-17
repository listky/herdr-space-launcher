import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { directory, samePath } from './projects.js'

const execute = promisify(execFile)

export async function herdr(...args) {
  let output
  try {
    const result = await execute(process.env.HERDR_BIN_PATH || 'herdr', args, {
      windowsHide: true, timeout: 8000, maxBuffer: 8 * 1024 * 1024
    })
    output = result.stdout
  } catch (err) {
    let api
    try { api = JSON.parse(err.stderr).error } catch { /* CLI unavailable */ }
    if (api) throw Object.assign(new Error(api.message), { code: api.code })
    throw new Error(`无法调用 Herdr，请检查服务是否运行。${err.stderr?.trim() || err.message}`)
  }
  if (args[0] === 'pane' && args[1] === 'read') return output.trimEnd()
  if (!output.trim()) return
  return JSON.parse(output).result
}

export async function notify(message) {
  const result = await herdr('notification', 'show', 'Workspace Launcher', '--body', message, '--sound', 'none')
  if (!result.shown) console.log(message)
}

const isBolt = pane => pane.agent?.toLowerCase() === 'pi-bolt'

async function lookup(project, session, call) {
  const cached = !project.session || project.session === session
  const matches = p => samePath(p.cwd, project.path)
  if (cached && project.paneId) {
    try {
      const { pane } = await call('pane', 'get', project.paneId)
      if (pane.workspace_id === project.workspaceId && matches(pane)) return pane
      if (project.terminalId && project.terminalId === pane.terminal_id) {
        throw new Error('该 Pane 的目录已改变，请先返回项目根目录')
      }
    } catch (err) {
      if (!['pane_not_found', 'workspace_not_found'].includes(err.code)) throw err
    }
  }
  // Only discover by directory on first use or after losing the cached binding.
  const { panes } = await call('pane', 'list')
  const candidates = panes.filter(matches)
  const local = cached ? candidates.filter(p => p.workspace_id === project.workspaceId) : []
  const pool = local.length ? local : candidates
  return pool.find(isBolt) || pool.find(p => !p.agent) || pool[0]
}

async function launch(pane, project, call) {
  const id = pane.pane_id
  // On Windows process-info alone can report pwsh even while an application owns input.
  // Only submit a fixed command to an empty, standard PowerShell prompt.
  for (let i = 0; i < 24; i++) {
    if (!samePath(pane.cwd, project.path)) throw new Error('Pane 工作目录不匹配，已取消启动')
    if (isBolt(pane)) return
    if (pane.agent) throw new Error(`Pane 正在运行 ${pane.agent}，未发送命令`)
    const last = await call('pane', 'read', id, '--source', 'recent-unwrapped', '--lines', '1')
    if (last.toLowerCase() === `ps ${pane.cwd}>`.toLowerCase()) {
      const { process_info: info } = await call('pane', 'process-info', '--pane', id)
      if (info.foreground_processes.length !== 1 || !info.foreground_processes.some(p =>
        p.pid === info.shell_pid && /^pwsh(?:\.exe)?$/i.test(p.name))) break
      await call('pane', 'run', id, 'pi-bolt')
      return confirmStart(id, project.path, call)
    }
    await delay(100)
    pane = (await call('pane', 'get', id)).pane
  }
  throw new Error('未检测到空闲的 PS 路径> 提示符，请先让 PowerShell 7 返回空提示符')
}

async function confirmStart(id, cwd, call) {
  const deadline = Date.now() + 12000
  while (Date.now() < deadline) {
    await delay(150)
    const { pane } = await call('pane', 'get', id)
    if (isBolt(pane) && samePath(pane.cwd, cwd)) return
    const tail = await call('pane', 'read', id, '--source', 'recent-unwrapped', '--lines', '6')
    // Ignore diagnostics left in scrollback by a previous attempt.
    const latest = tail.split(/^PS .+?>\s*pi-bolt\s*$/im).at(-1)
    if (/pi-bolt.*(?:not recognized|无法识别|不会被识别|找不到)|CommandNotFoundException/i.test(latest)) {
      throw new Error('PowerShell 找不到 pi-bolt，请检查 Herdr 的 PATH')
    }
    if (/^PS .+>$/i.test(tail.split('\n').at(-1))) throw new Error('pi-bolt 已退出，请检查 Pane 内的错误')
  }
  throw new Error('Herdr 未能确认 pi-bolt 启动，请检查 Pane')
}

export async function openProject(store, id, call = herdr, session = process.env.HERDR_SOCKET_PATH) {
  const project = store.read().projects.find(p => p.id === id)
  if (!project) throw new Error('项目登记已移除')
  const cwd = directory(project.path)
  let pane = await lookup(project, session, call)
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
    await launch(pane, project, call)
    return pane.pane_id
  } catch (error) {
    error.focusChanged = focused
    throw error
  }
}
