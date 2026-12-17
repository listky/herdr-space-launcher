import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { PassThrough } from 'node:stream'
import { stripVTControlCharacters } from 'node:util'
import { launcher } from '../src/launcher.js'
import { Projects } from '../src/projects.js'
import { agentFor } from '../src/preferences.js'
import { languageSetting, saveLanguage } from '../src/i18n.js'

const tick = () => new Promise(resolve => setImmediate(resolve))
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wl-options-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const store = new Projects(dir)
  const projects = ['alpha-web', 'beta-client'].map(name => ({
    id: name, name, source: 'manual', path: `D:\\test\\${name}`, createdAt: new Date().toISOString()
  }))
  fs.writeFileSync(store.file, JSON.stringify({ version: 1, defaultAgent: 'pi-bolt', projects }))
  return { dir, store, projects }
}

function popup(store, services) {
  const input = Object.assign(new PassThrough(), { isTTY: true, setRawMode() {} })
  const output = Object.assign(new PassThrough(), { isTTY: true, columns: 95, rows: 16 })
  let screen
  output.on('data', chunk => { screen = stripVTControlCharacters(chunk.toString()) })
  const done = launcher(store, input, output, null, services)
  return { send: text => input.write(text), screen: () => screen, close: async () => { input.write('\x03'); await done } }
}

test('old data loads unchanged, successful opens and preferences survive reopening', t => {
  const { store, dir, projects } = fixture(t)
  assert.deepEqual(store.read().projects, projects)
  store.opened(projects[1])
  store.setOptions({ defaultAgent: 'gemini', order: 'name', showStatus: false })
  store.edit(projects[1], { pinned: true, agentOverride: 'claude', autoStart: false })
  const data = new Projects(dir).read()
  assert.equal(data.order, 'name')
  assert.equal(data.showStatus, false)
  assert.ok(Date.parse(data.projects[1].lastOpenedAt))
  assert.equal(agentFor(data.projects[1], data.defaultAgent), 'terminal')
  assert.equal(agentFor(data.projects[0], data.defaultAgent), 'gemini')
  assert.throws(() => store.edit(data.projects[0], { agentOverride: 'calc.exe' }))
  assert.throws(() => store.edit(data.projects[0], { pinned: 'yes' }))
  assert.deepEqual(store.read(), data)
})

test('keyboard actions target the selected project after resort, save options, and preserve the path', async t => {
  const { store, projects, dir } = fixture(t)
  const actions = []
  const app = popup(store, { configDir: dir, explore: p => actions.push(p), copyPath: p => actions.push(p) })
  const down = '\x1b[B', right = '\x1b[C'
  app.send(down + '\x14')
  assert.match(app.screen(), /› ★ beta-client[\s\S]*alpha-web/)
  app.send('\x0f')
  await tick()
  app.send('\x19')
  await tick()
  assert.deepEqual(actions, [projects[1].path, projects[1].path])
  app.send('\x05' + right.repeat(3) + down + right + '\r')
  const selected = store.read().projects[1]
  assert.equal(selected.agentOverride, 'codex')
  assert.equal(selected.autoStart, false)
  app.send('\x1bOQ' + down.repeat(2) + right + down + right + down + right + '\r')
  const data = store.read()
  assert.equal(data.defaultAgent, 'claude')
  assert.equal(data.order, 'name')
  assert.equal(data.showStatus, false)
  app.send('\x1bOP')
  assert.match(app.screen(), /Ctrl\+O[\s\S]*Ctrl\+Y[\s\S]*F5/)
  await app.close()
})

test('a late snapshot cannot steal selection or repaint after close', async t => {
  const { store } = fixture(t)
  const pending = []
  const app = popup(store, { status: signal => new Promise(resolve => pending.push({ signal, resolve })) })
  app.send('bc\x1b[15~')
  assert.equal(pending.length, 2)
  assert.ok(pending[0].signal.aborted)
  pending[0].resolve({ panes: [] })
  await tick()
  assert.match(app.screen(), /› beta-client/)
  await app.close()
  assert.ok(pending[1].signal.aborted)
  pending[1].resolve({ panes: [] })
  await tick()
  assert.equal(app.screen(), '')
})

test('language changes preserve unknown settings and refuse to replace damaged JSON', t => {
  const { dir } = fixture(t)
  const file = path.join(dir, 'settings.json')
  fs.writeFileSync(file, '{"theme":"custom"}')
  saveLanguage(dir, 'en-US')
  assert.equal(languageSetting(dir), 'en-US')
  assert.equal(JSON.parse(fs.readFileSync(file)).theme, 'custom')
  fs.writeFileSync(file, '{')
  assert.throws(() => saveLanguage(dir, 'zh-CN'))
  assert.equal(fs.readFileSync(file, 'utf8'), '{')
})
