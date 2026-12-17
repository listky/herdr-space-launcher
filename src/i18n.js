import { readFileSync, writeFileSync, renameSync, rmSync, mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { join } from 'node:path'

// createRequire supports JSON on all supported Node versions, including 20.10.
const require = createRequire(import.meta.url)
const english = require('../locales/en-US.json')
const chinese = require('../locales/zh-CN.json')

export function resolveLanguage(configDir, locale = Intl.DateTimeFormat().resolvedOptions().locale) {
  if (configDir) {
    try {
      const settings = readFileSync(join(configDir, 'settings.json'), 'utf8').replace(/^\uFEFF/, '')
      const language = JSON.parse(settings)?.language
      if (language === 'zh-CN' || language === 'en-US') return language
    } catch {
      // Optional settings must never prevent access to the project list.
    }
  }
  return /^zh(?:-|$)/i.test(locale) ? 'zh-CN' : 'en-US'
}

let messages = resolveLanguage(process.env.HERDR_PLUGIN_CONFIG_DIR) === 'zh-CN' ? chinese : english
export const languages = ['auto', 'zh-CN', 'en-US']

export function languageSetting(dir) {
  try {
    const value = JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8').replace(/^\uFEFF/, '')).language
    if (languages.includes(value)) return value
  } catch { /* Invalid settings remain untouched until explicitly changed. */ }
  return 'auto'
}

export function saveLanguage(dir, language) {
  if (!dir || !languages.includes(language)) throw new Error(t('languageError'))
  const file = join(dir, 'settings.json'), tmp = `${file}.${randomUUID()}.tmp`
  try {
    let settings = {}
    try { settings = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) }
    catch (error) { if (error.code !== 'ENOENT') throw error }
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error()
    mkdirSync(dir, { recursive: true })
    writeFileSync(tmp, JSON.stringify({ ...settings, language }, null, 2) + '\n', { flag: 'wx', flush: true })
    renameSync(tmp, file)
    messages = resolveLanguage(dir) === 'zh-CN' ? chinese : english
  } catch { throw new Error(t('languageError')) }
  finally { rmSync(tmp, { force: true }) }
}

export function t(key, values = {}) {
  const text = messages[key] ?? english[key] ?? key
  return text.replace(/\{(\w+)\}/g, (token, name) => values[name] ?? token)
}
