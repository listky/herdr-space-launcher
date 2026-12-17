import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { resolveLanguage, t } from '../src/i18n.js'

function configDir(test) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'launcher-lang-'))
  test.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('automatic language and explicit settings are independent of project data', context => {
  const dir = configDir(context)
  const file = path.join(dir, 'settings.json')
  assert.equal(resolveLanguage(dir, 'zh-Hans-CN'), 'zh-CN')
  assert.equal(resolveLanguage(dir, 'zh-TW'), 'zh-CN')
  assert.equal(resolveLanguage(dir, 'fr-FR'), 'en-US')
  assert.deepEqual(fs.readdirSync(dir), [])
  for (const [language, locale] of [['en-US', 'zh-CN'], ['zh-CN', 'en-US']]) {
    fs.writeFileSync(file, '\uFEFF' + JSON.stringify({ language }))
    assert.equal(resolveLanguage(dir, locale), language)
  }
  for (const content of ['{', 'null', '{}', '{"language":"auto"}', '{"language":"de"}']) {
    fs.writeFileSync(file, content)
    assert.equal(resolveLanguage(dir, 'zh-CN'), 'zh-CN')
    assert.equal(resolveLanguage(dir, 'en-GB'), 'en-US')
    assert.equal(fs.readFileSync(file, 'utf8'), content)
  }
})

test('both catalogs contain the same messages and placeholders', () => {
  const catalog = lang => JSON.parse(fs.readFileSync(new URL(`../locales/${lang}.json`, import.meta.url)))
  const en = catalog('en-US'), zh = catalog('zh-CN')
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort())
  const tokens = text => (text.match(/\{\w+\}/g) || []).sort()
  for (const key of Object.keys(en)) {
    assert.ok(en[key].trim() && zh[key].trim(), key)
    assert.deepEqual(tokens(en[key]), tokens(zh[key]), key)
  }
  const name = 'demo $& {path} 测试'
  assert.ok(t('bookmarked', { name }).endsWith(name))
})

test('each popup loads its own language for labels and input errors', context => {
  const dir = configDir(context)
  for (const language of ['en-US', 'zh-CN']) {
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ language }))
    const frames = execFileSync(process.execPath, ['--input-type=module', '-e', `
      import { PassThrough } from 'node:stream'
      import { launcher } from './src/launcher.js'
      import { normalize } from './src/projects.js'
      const input = Object.assign(new PassThrough(), { isTTY: true, setRawMode() {} })
      const output = Object.assign(new PassThrough(), { isTTY: true, columns: 100, rows: 16 })
      output.pipe(process.stdout)
      const done = launcher({ read: () => ({ projects: [] }), add: normalize }, input, output)
      input.write('\\x10relative\\r\\x03')
      await done
    `], { cwd: new URL('../', import.meta.url), env: { ...process.env, HERDR_PLUGIN_CONFIG_DIR: dir }, encoding: 'utf8' })
    if (language === 'zh-CN') {
      assert.match(frames, /输入项目名筛选.*\+ 添加项目.*Windows 绝对路径/s)
      assert.doesNotMatch(frames, /Add Project/)
    } else {
      assert.match(frames, /Filter projects.*\+ Add Project.*absolute Windows path/s)
      assert.doesNotMatch(frames, /\p{Script=Han}/u)
    }
  }
})
