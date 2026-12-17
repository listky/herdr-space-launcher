import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { Projects, samePath, normalize } from '../src/projects.js'
import { openProject } from '../src/herdr.js'
import { PassThrough } from 'node:stream'
import { stripVTControlCharacters } from 'node:util'
import { filterProjects, launcher } from '../src/launcher.js'

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'launcher-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const cwd = path.join(dir, '测试 project')
  fs.mkdirSync(cwd)
  const store = new Projects(dir)
  const pane = { workspace_id: 'w1', pane_id: 'w1:p1', tab_id: 'w1:t1', terminal_id: 't1', cwd }
  const context = { workspace_cwd: cwd, workspace_id: pane.workspace_id, focused_pane_id: pane.pane_id }
  return { store, cwd, pane, context }
}

const windows = { skip: process.platform !== 'win32' }

test('Windows drive, UNC, quotes, case and separators', () => {
  assert.ok(samePath('"D:/Dev/App/../demo/"', 'd:\\dev\\Demo'))
  assert.ok(samePath('//server/share', '\\\\Server\\Share\\'))
  assert.equal(normalize('C:/'), 'C:\\')
  for (const value of ['D:project', '/root', 'demo', '\\\\?\\C:\\x', '']) assert.throws(() => normalize(value))
})

const projects = ['agent-tools', 'admin-web', 'order-system'].map(name => ({ name, path: `D:\\workspace\\${name}` }))

test('filter project names by default and paths only for path queries', () => {
  for (const word of ['w', ' WEB ', 'workspace/admin', 'D:\\WORKSPACE\\admin']) {
    assert.deepEqual(filterProjects(projects, word), [projects[1]])
  }
  for (const word of ['', 'D:', 'workspace/']) assert.deepEqual(filterProjects(projects, word), projects)
  assert.deepEqual(filterProjects(projects, 'workspace'), [])
})

test('Ctrl+U clears search and a single Esc closes a filtered list promptly', { timeout: 2000 }, async () => {
  const input = Object.assign(new PassThrough(), { isTTY: true, setRawMode() {} })
  let screen = ''
  const output = Object.assign(new PassThrough(), { isTTY: true, columns: 80, rows: 16 })
  output.on('data', chunk => { screen = stripVTControlCharacters(chunk.toString()) })
  const done = launcher({ read: () => ({ projects }) }, input, output)
  input.write('w')
  assert.match(screen, /1\/3\r\n › admin-web/)
  input.write('\x15')
  assert.match(screen, /3\/3/)
  input.write('\x1b[B')
  assert.match(screen, /› admin-web/)
  input.write('w')
  const start = performance.now()
  input.write('\x1b')
  await done
  assert.ok(performance.now() - start < 350)
})

test('manual and bookmark deduplicate in both directions and removal preserves disk', windows, t => {
  const { store, cwd, context } = fixture(t)
  assert.deepEqual(store.read().projects, [])
  assert.equal(fs.existsSync(store.file), false)
  const first = store.bookmark(context)
  assert.equal(first.name, '测试 project')
  assert.equal(store.add(cwd.toUpperCase().replaceAll('\\', '/') + '/'), false)
  assert.equal(store.bookmark(context), false)
  assert.ok(store.remove(first.id))
  assert.ok(fs.statSync(cwd).isDirectory())
  store.add(cwd)
  assert.equal(store.bookmark(context), false)
  assert.equal(new Projects(path.dirname(store.file)).read().projects.length, 1)
})

test('workspace labels refresh old entries by path without losing bindings', windows, t => {
  const { store, context, cwd, pane } = fixture(t)
  const labeled = { ...context, workspace_label: '  Portal  ' }
  const first = store.bookmark(labeled)
  assert.equal(first.name, 'Portal')
  assert.equal(first.path, cwd)
  store.bind(first, pane, 'test-session')
  const [before] = store.read().projects
  const renamed = store.bookmark({ ...context, workspace_label: '控制台' })
  assert.deepEqual(renamed, { ...before, name: '控制台' })
  assert.equal(store.bookmark({ ...context, workspace_label: ' ' }), false)
  assert.equal(store.add(cwd), false)
  assert.deepEqual(store.read().projects, [renamed])
  assert.throws(() => store.rename(first, 'stale'))
  store.remove(first.id)
  store.add(cwd)
  const [manual] = store.read().projects
  assert.deepEqual(store.bookmark(labeled), { ...manual, name: 'Portal' })
  assert.equal(store.read().projects.length, 1)
})

test('Ctrl+R edits the filtered entry, cancels safely and keeps the new selection', windows, async t => {
  const { store, context, cwd } = fixture(t)
  store.add(path.dirname(cwd))
  const original = store.bookmark({ ...context, workspace_label: 'Old label' })
  const input = Object.assign(new PassThrough(), { isTTY: true, setRawMode() {} })
  const output = Object.assign(new PassThrough(), { isTTY: true, columns: 90, rows: 16 })
  let screen = ''
  output.on('data', chunk => { screen = stripVTControlCharacters(chunk.toString()) })
  const done = launcher(store, input, output)
  input.write('old\x12')
  assert.match(screen, /> Old label/)
  input.write('\x15discard')
  input.emit('keypress', '', { name: 'escape' })
  assert.match(screen, /old  1\/2/)
  input.write('\x12\x15   \r')
  assert.match(screen, /非空名称|Enter a name/)
  assert.equal(store.read().projects[1].name, 'Old label')
  input.write('\x15新名称 2\r')
  assert.match(screen, /2\/2[\s\S]*› 新名称 2/)
  const saved = store.read().projects[1]
  assert.equal(saved.id, original.id)
  assert.equal(saved.path, cwd)
  assert.equal(saved.name, '新名称 2')
  assert.throws(() => store.rename(saved, 'bad\x1bname'))
  input.write('\x03')
  await done
})

test('recreation uses the saved name and the original directory', windows, async t => {
  const { store, cwd, pane } = fixture(t)
  const saved = store.rename(store.add(cwd), 'New label')
  await openProject(store, saved.id, async (...args) => {
    if (args[0] === 'pane' && args[1] === 'list') return { panes: [] }
    assert.deepEqual(args, ['workspace', 'create', '--cwd', cwd, '--label', 'New label', '--focus'])
    return { root_pane: { ...pane, agent: 'pi-bolt' } }
  })
  assert.equal(store.read().projects[0].name, 'New label')
})

test('bad JSON or schema is preserved, locked config is not replaced', t => {
  const { store } = fixture(t)
  for (const text of ['{', '{}', '{"version":1,"defaultAgent":"pi-bolt","projects":[null]}']) {
    fs.writeFileSync(store.file, text)
    assert.throws(() => store.remove('x'), /保留原文件|Original preserved/)
    assert.equal(fs.readFileSync(store.file, 'utf8'), text)
  }
  fs.writeFileSync(store.file + '.lock', 'other')
  assert.throws(() => store.remove('x'), /正在写入|Write in progress/)
})

test('missing directory blocks all Herdr calls and still allows removal', windows, async t => {
  const { store, cwd } = fixture(t)
  const p = store.add(cwd)
  fs.rmdirSync(cwd)
  await assert.rejects(openProject(store, p.id, () => assert.fail()), /目录不可用|Folder unavailable/)
  assert.ok(store.remove(p.id))
})

test('cached live agent uses only pane get and workspace focus', windows, async t => {
  const { store, pane, context } = fixture(t)
  const p = store.bookmark(context)
  const calls = []
  await openProject(store, p.id, async (...args) => {
    calls.push(args)
    return { pane: { ...pane, agent: 'pi-bolt', agent_status: 'unknown' }, workspace: { active_tab_id: pane.tab_id } }
  })
  assert.deepEqual(calls, [['pane', 'get', pane.pane_id], ['workspace', 'focus', pane.workspace_id]])
})

test('stale pane is rebound by directory without creating a workspace', windows, async t => {
  const { store, pane, context } = fixture(t)
  const p = store.bookmark(context)
  const next = { ...pane, pane_id: 'w1:p7', agent: 'pi-bolt' }
  await openProject(store, p.id, async (group, verb) => {
    if (verb === 'get') throw Object.assign(new Error('missing'), { code: 'pane_not_found' })
    if (verb === 'list') return { panes: [next] }
    assert.equal(verb, 'focus')
    return { workspace: { active_tab_id: pane.tab_id } }
  })
  assert.equal(store.read().projects[0].paneId, next.pane_id)
})

test('transport failure does not trigger fallback creation', windows, async t => {
  const { store, context } = fixture(t)
  const p = store.bookmark(context)
  let calls = 0
  await assert.rejects(openProject(store, p.id, async () => { calls++; throw new Error('unavailable') }), /unavailable/)
  assert.equal(calls, 1)
})

test('only an idle pwsh prompt receives pi-bolt and unsuccessful startup never marks success', windows, async t => {
  const { store, cwd, pane } = fixture(t)
  const p = store.add(cwd)
  let ran = false
  await assert.rejects(openProject(store, p.id, async (...args) => {
    switch (args.slice(0, 2).join(' ')) {
      case 'pane list': return { panes: [] }
      case 'workspace create':
        assert.deepEqual(args.slice(2), ['--cwd', cwd, '--label', p.name, '--focus'])
        return { root_pane: pane }
      case 'pane get': return { pane }
      case 'pane read': return ran ? `PS ${cwd}> pi-bolt\npi-bolt: 术语 'pi-bolt' 不会被识别为 cmdlet、函数、脚本文件或可执行程序的名称。\nPS ${cwd}>` : `PS ${cwd}>`
      case 'pane process-info': return { process_info: { shell_pid: 42, foreground_processes: [{ pid: 42, name: 'pwsh.exe' }] } }
      case 'pane run':
        assert.deepEqual(args.slice(2), [pane.pane_id, 'pi-bolt'])
        ran = true
        return
      default: assert.fail(args.join(' '))
    }
  }), /找不到 pi-bolt|cannot find pi-bolt/)
  const saved = store.read().projects[0]
  assert.equal(saved.workspaceId, pane.workspace_id)
  assert.equal(saved.agent, undefined)
})

test('different agent is never sent a command', windows, async t => {
  const { store, context, pane } = fixture(t)
  const p = store.bookmark(context)
  await assert.rejects(openProject(store, p.id, async (group, verb) => {
    assert.ok(['get', 'focus'].includes(verb))
    return { pane: { ...pane, agent: 'other' }, workspace: { active_tab_id: pane.tab_id } }
  }), /正在运行 other|running other/)
})
