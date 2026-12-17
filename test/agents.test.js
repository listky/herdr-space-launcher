import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { choosePane, openProject } from '../src/herdr.js'
import { t } from '../src/i18n.js'

const cwd = 'D:\\dev\\测试 project'
const pane = { cwd, workspace_id: 'w1', tab_id: 't1', pane_id: 'p1', terminal_id: 'term1' }
const prompt = `PS ${cwd}>`
const shell = { pid: 42, name: 'pwsh.exe' }

function fixture(ctx, { defaultAgent, agentOverride, panes = [pane], foreground = [shell], read, get } = {}) {
  const stat = fs.statSync
  ctx.mock.method(fs, 'statSync', (name, ...args) => name === cwd ? { isDirectory: () => true } : stat(name, ...args))
  const project = { id: 'project', path: cwd, name: 'Demo', agentOverride }
  const events = []
  const store = {
    read: () => ({ projects: [project], defaultAgent }),
    bind: (p, selected, session) => {
      assert.equal(p, project)
      assert.equal(session, 'current')
      events.push(['bind', selected.pane_id])
    },
    opened: p => {
      assert.equal(p, project)
      events.push(['opened'])
    }
  }
  let command
  async function call(group, verb, ...args) {
    const action = `${group} ${verb}`
    events.push([action, ...args])
    switch (action) {
      case 'pane list': return { panes }
      case 'workspace create': return { root_pane: pane }
      case 'workspace focus': return { workspace: { active_tab_id: pane.tab_id } }
      case 'tab focus': return
      case 'pane read': return read ? read(command) : prompt
      case 'pane process-info': return { process_info: { shell_pid: shell.pid, foreground_processes: foreground } }
      case 'pane run': command = args[1]; return
      case 'pane get': return { pane: get ? get(command) : { ...pane, agent: command } }
      default: assert.fail(action)
    }
  }
  function open() {
    command = undefined
    return openProject(store, project.id, call, 'current')
  }
  return { project, events, open }
}

test('snapshot matches cwd, respects current bindings and prefers the requested live agent on discovery', () => {
  const project = { path: cwd, session: 'current', workspaceId: 'w1', paneId: 'p1' }
  const other = { ...pane, agent: 'claude' }
  const match = { ...pane, cwd: cwd.toUpperCase(), pane_id: 'p2', agent: 'CODEX' }
  const wrong = { ...match, cwd: `${cwd}2` }
  assert.equal(choosePane(project, [wrong], 'current', 'codex'), undefined)
  assert.equal(choosePane(project, [match, other], 'current', 'claude'), other)
  assert.equal(choosePane(project, [wrong, other, match], 'new', 'codex'), match)
  assert.equal(choosePane(project, [other, match], 'current', 'codex'), match)
  assert.equal(choosePane(project, [match, other], 'current', 'terminal'), other)
  assert.equal(choosePane({ path: cwd }, [pane, other, match], 'current', 'codex'), match)
})

for (const [defaultAgent, agentOverride, expected] of [
  [undefined, undefined, 'pi-bolt'], ['claude', undefined, 'claude'],
  ['terminal', 'codex', 'codex'], ['claude', 'gemini', 'gemini'],
  ['pi-bolt', 'omp', 'omp'], ['omp', undefined, 'omp'], ['omp', 'pi-bolt', 'pi-bolt']
]) {
  test(`only the selected command ${expected} is sent after both prompt checks`, async ctx => {
    const { events, open } = fixture(ctx, { defaultAgent, agentOverride })
    assert.equal(await open(), 'p1')
    assert.deepEqual(events.slice(2), [
      ['bind', 'p1'], ['pane read', 'p1', '--source', 'recent-unwrapped', '--lines', '1'],
      ['pane process-info', '--pane', 'p1'], ['pane run', 'p1', expected], ['pane get', 'p1'], ['opened']
    ])
  })
}

for (const [agent, other] of [['omp', 'pi-bolt'], ['pi-bolt', 'omp']]) {
  test(`selects ${agent} when ${other} shares the folder, without sending input`, async ctx => {
    const cached = { ...pane, agent: other, agent_status: 'working' }
    const target = { ...pane, pane_id: 'p2', agent, agent_status: 'idle' }
    const { project, events, open } = fixture(ctx, { defaultAgent: agent, panes: [cached, target], get: () => cached })
    Object.assign(project, { paneId: 'p1', workspaceId: 'w1', session: 'current' })
    assert.equal(await open(), 'p2')
    assert.ok(!events.some(([action]) => action === 'pane run' || action === 'workspace create'))
  })
}

test('discovery reuses a working matching agent and focuses its tab without typing', async ctx => {
  const active = { ...pane, pane_id: 'p2', tab_id: 't2', agent: 'Claude', agent_status: 'working' }
  const { events, open } = fixture(ctx, { defaultAgent: 'claude', panes: [pane, active] })
  assert.equal(await open(), 'p2')
  assert.deepEqual(events, [['pane list'], ['workspace focus', 'w1'], ['tab focus', 't2'], ['bind', 'p2'], ['opened']])
})

test('a cached shell or different supported agent does not hide a live match', async ctx => {
  for (const cached of [pane, { ...pane, agent: 'claude' }]) {
    const active = { ...pane, pane_id: 'p2', agent: 'codex' }
    const { project, events, open } = fixture(ctx, { defaultAgent: 'codex', panes: [cached, active], get: () => cached })
    Object.assign(project, { paneId: 'p1', workspaceId: 'w1', session: 'current' })
    assert.equal(await open(), 'p2')
    assert.deepEqual(events, [['pane get', 'p1'], ['pane list'], ['workspace focus', 'w1'], ['bind', 'p2'], ['opened']])
  }
})

test('terminal mode only focuses or creates, binds and records success', async ctx => {
  for (const panes of [[{ ...pane, agent: 'gemini' }], []]) {
    const { events, open } = fixture(ctx, { defaultAgent: 'codex', agentOverride: 'terminal', panes })
    await open()
    assert.deepEqual(events.map(([name]) => name), ['pane list', panes.length ? 'workspace focus' : 'workspace create', 'bind', 'opened'])
  }
})

test('early exit keeps the binding, ignores old diagnostics and permits a later relaunch', async ctx => {
  let retry = false
  const { events, open, project } = fixture(ctx, {
    defaultAgent: 'codex',
    get: command => retry && command ? { ...pane, agent: command } : { ...pane, agent: 'codex', agent_status: 'exited' },
    read: command => command && !retry ? `codex: not recognized\n${prompt} codex\n${prompt}` : prompt
  })
  await assert.rejects(open(), { message: t('agentExited', { agent: 'codex' }), focusChanged: true })
  assert.ok(events.some(([name]) => name === 'bind'))
  assert.ok(!events.some(([name]) => name === 'opened'))
  Object.assign(project, { paneId: 'p1', workspaceId: 'w1', session: 'current' })
  retry = true
  await open()
  assert.equal(events.filter(([name]) => name === 'pane run').length, 2)
  assert.deepEqual(events.at(-1), ['opened'])
})

for (const diagnostic of ["The term 'gemini' is not recognized", "无法将“gemini”项识别为 cmdlet"]) {
  test(`missing command reports the selected agent for ${diagnostic}`, async ctx => {
    const { events, open } = fixture(ctx, {
      defaultAgent: 'gemini', get: () => pane,
      read: command => command ? `${prompt} gemini\r\n${diagnostic}\r\n${prompt}` : prompt
    })
    await assert.rejects(open(), { message: t('agentMissing', { agent: 'gemini' }), focusChanged: true })
    assert.ok(!events.some(([name]) => name === 'opened'))
  })
}

test('another agent, a nonempty prompt and foreground applications block input', async ctx => {
  for (const options of [
    { panes: [{ ...pane, agent: 'codex' }] },
    { read: () => `${prompt} echo pending`, get: () => ({ ...pane, agent: 'codex' }) },
    { foreground: [shell, { pid: 45, name: 'vim.exe' }] },
    { foreground: [{ pid: 42, name: 'cmd.exe' }] }
  ]) {
    const { events, open } = fixture(ctx, { defaultAgent: 'claude', ...options })
    await assert.rejects(open(), { focusChanged: true })
    assert.ok(!events.some(([name]) => name === 'pane run' || name === 'opened'))
  }
})

test('invalid command strings are rejected before any Herdr call', async ctx => {
  const { events, open } = fixture(ctx, { agentOverride: 'claude; echo unexpected' })
  await assert.rejects(open())
  assert.deepEqual(events, [])
})
