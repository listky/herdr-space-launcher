import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import { stripVTControlCharacters } from 'node:util'
import { inspectKeys, pluginShortcuts, shortcuts, updateKeys } from '../src/shortcuts.js'
import { launcher } from '../src/launcher.js'

function fixture(t, original) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'launcher-keys-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'config.toml')
  if (original !== undefined) fs.writeFileSync(file, original)
  return { dir, file, state: path.join(dir, 'state') }
}

const example = fs.readFileSync(new URL('../examples/keys.toml', import.meta.url), 'utf8')

test('recognizes existing shortcuts, preserves comments, BOM, unrelated keys and exact formatting', t => {
  const text = `\uFEFF[keys]\r\nprefix = 'ctrl+t'\r\n# prefix+f\r\n` + example.replace('"prefix+f"', "'prefix+f' # note")
  const { file, state } = fixture(t, text)
  const manager = pluginShortcuts({ HERDR_CONFIG_PATH: file, HERDR_PLUGIN_CONFIG_DIR: state, HERDR_PLUGIN_STATE_DIR: state })
  assert.equal(manager.first(), null)
  assert.equal(manager.load().prefix, 'ctrl+t')
  assert.equal(updateKeys(text, ['f', 'a']), text)
  assert.equal(updateKeys(text, ['u', 'a']), text.replace("'prefix+f'", "'prefix+u'"))
  const partial = text.slice(0, text.lastIndexOf('[[keys.command]]'))
  const completed = updateKeys(partial, ['f', 'a'])
  assert.ok(completed.startsWith(partial))
  assert.deepEqual(inspectKeys(completed).entries.map(e => e.key), ['f', 'a'])
  assert.equal(completed.match(/workspace-launcher\.open/g).length, 1)
})

test('rejects unsupported layouts, duplicate letters and shadowing built-ins', () => {
  assert.throws(() => inspectKeys(example + '\n' + example))
  assert.throws(() => inspectKeys(example.replace('prefix+f', 'ctrl+alt+f')))
  assert.throws(() => updateKeys('', ['f', 'f']))
  assert.throws(() => updateKeys('', ['s', 'a']))
  assert.throws(() => updateKeys('', ['f', 'x"']))
})

test('validate before writing, back up once, reload and protect concurrent edits', async t => {
  const original = '# user settings\n'
  const { file, dir, state } = fixture(t, original)
  const read = () => fs.readFileSync(file, 'utf8')
  let applied = 0
  const manager = shortcuts(file, state, tmp => {
    assert.ok(fs.readFileSync(tmp, 'utf8').includes('workspace-launcher.open'))
  }, async () => { applied++ })
  const initial = manager.first()
  await manager.save(initial)
  await manager.save(manager.load())
  assert.equal(applied, 2)
  assert.ok(read().startsWith(original))
  const backups = fs.readdirSync(dir).filter(name => name.includes('.bak-launcher-'))
  assert.equal(backups.length, 1)
  assert.equal(fs.readFileSync(path.join(dir, backups[0]), 'utf8'), original)
  fs.writeFileSync(file, '# modified')
  await assert.rejects(manager.save(initial))
  assert.equal(read(), '# modified')
  assert.equal(applied, 2)
})

test('rejects invalid candidate and rolls back a failed reload with or without a previous file', async t => {
  for (const original of [undefined, 'onboarding = false\r\n']) {
    const { file, state, dir } = fixture(t, original)
    const invalid = shortcuts(file, state, () => { throw new Error('invalid') }, assert.fail)
    await assert.rejects(invalid.save(invalid.load()), /invalid/)
    assert.equal(fs.readdirSync(dir).length, Number(original !== undefined))
    let reloads = 0
    const failed = shortcuts(file, state, () => {}, async () => { if (++reloads === 1) throw new Error('reload') })
    await assert.rejects(failed.save(failed.first()), /恢复原配置|Original file restored/)
    assert.equal(reloads, 2)
    if (original === undefined) assert.ok(!fs.existsSync(file))
    else assert.equal(fs.readFileSync(file, 'utf8'), original)
    assert.ok(!fs.readdirSync(dir).some(name => /\.(lock|tmp)$/.test(name)))
  }
})

test('first-run Esc skips without editing config, F2 changes shortcuts in the popup', async t => {
  const { file, state } = fixture(t)
  const manager = shortcuts(file, state, () => {}, async () => {})
  const input = Object.assign(new PassThrough(), { isTTY: true, setRawMode() {} })
  const output = Object.assign(new PassThrough(), { isTTY: true, columns: 95, rows: 16 })
  let screen = ''
  output.on('data', chunk => { screen = stripVTControlCharacters(chunk.toString()) })
  const done = launcher({ read: () => ({ projects: [] }) }, input, output, manager)
  assert.match(screen, /Ctrl\+B → F/)
  input.emit('keypress', '', { name: 'escape' })
  assert.match(screen, /F2 /)
  assert.equal(manager.first(), null)
  assert.equal(fs.existsSync(file), false)
  input.write('\x1bOQ')
  assert.match(screen, /默认 Agent|Default agent/)
  input.write('\ru\x1b[By\r')
  await new Promise(resolve => setImmediate(resolve))
  assert.match(screen, /快捷键已生效|Shortcuts enabled/)
  assert.deepEqual(manager.load().keys, ['u', 'y'])
  input.write('\x03')
  await done
})
