import { readFileSync } from 'node:fs'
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

// Herdr starts a fresh process for each action or popup.
const messages = resolveLanguage(process.env.HERDR_PLUGIN_CONFIG_DIR) === 'zh-CN' ? chinese : english

export function t(key, values = {}) {
  const text = messages[key] ?? english[key] ?? key
  return text.replace(/\{(\w+)\}/g, (token, name) => values[name] ?? token)
}
