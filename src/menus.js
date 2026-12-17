import { languageSetting, languages, saveLanguage, t } from './i18n.js'
import { agents, agentLabel, orders } from './preferences.js'
import { accent, muted } from './rows.js'
import { createRequire } from 'node:module'

const version = createRequire(import.meta.url)('../package.json').version
const toggle = value => t(value ? 'on' : 'off')
const languageNames = { auto: 'Auto', 'zh-CN': '简体中文', 'en-US': 'English' }

export function settingsMenu(data, dir) {
  const language = languageSetting(dir)
  return {
    title: `${t('settings')}   v${version}`,
    draft: { language, defaultAgent: data.defaultAgent ?? 'pi-bolt', order: data.order ?? 'recent', showStatus: data.showStatus !== false },
    fields: [
      ['shortcuts'], ['language', languages, key => languageNames[key]],
      ['defaultAgent', agents, agentLabel], ['order', orders, t], ['showStatus', [true, false], toggle], ['configFolder']
    ],
    save(store, draft) {
      if (draft.language !== language) saveLanguage(dir, draft.language)
      if (draft.defaultAgent !== data.defaultAgent || draft.order !== (data.order ?? 'recent') || draft.showStatus !== (data.showStatus !== false)) {
        store.setOptions(draft)
      }
    }
  }
}

export function projectMenu(project, defaultAgent) {
  return {
    title: t('project'), path: project.path,
    draft: { name: project.name, agentOverride: project.agentOverride ?? null, autoStart: project.autoStart !== false, pinned: !!project.pinned },
    fields: [
      ['agentOverride', [null, ...agents], value => value ? agentLabel(value) : `${t('inherit')} (${agentLabel(defaultAgent)})`, 'agent'],
      ['autoStart', [true, false], toggle], ['pinned', [true, false], toggle], ['editName']
    ],
    save(store, draft) { store.edit(project, draft) }
  }
}

export function editMenu(menu, name) {
  const [key, options] = menu.fields[menu.index]
  if (name === 'return') return options ? 'save' : key
  if (name === 'up' || name === 'down' || name === 'tab') {
    const n = menu.fields.length
    menu.index = (menu.index + (name === 'up' ? -1 : 1) + n) % n
  } else if (options && (name === 'left' || name === 'right')) {
    const index = options.indexOf(menu.draft[key])
    menu.draft[key] = options[(index + (name === 'left' ? -1 : 1) + options.length) % options.length]
  }
}

export function renderMenu(menu, line) {
  line(menu.path ? `${menu.title}   ${menu.draft.name}` : menu.title, accent)
  if (menu.path) line(menu.path, muted)
  line('')
  menu.fields.forEach(([key, options, label, title], i) => {
    const active = i === menu.index
    const value = options ? `‹ ${label(menu.draft[key])} ›` : '→'
    line(`${active ? '›' : ' '} ${t(title ?? key)}   ${value}`, active ? accent : '')
  })
  line('')
  line(menu.fields[menu.index][1] ? t('configure') : t('navigateMenu'), muted)
}

export function renderHelp(line) {
  line(`${t('help')}   ·   ${t('typeSearch')}`, accent)
  for (const [keys, label] of [
    ['↑↓ / Enter', 'open'], ['Ctrl+T', 'pin'], ['Ctrl+E', 'project'], ['Ctrl+R', 'rename'],
    ['Ctrl+O', 'explore'], ['Ctrl+Y', 'copyPath'], ['Ctrl+A', 'add'], ['Ctrl+P', 'path'],
    ['Ctrl+U', 'clear'], ['Del', 'remove'], ['F2', 'settings'], ['F5', 'refresh'], ['Esc', 'back']
  ]) line(`  ${keys.padEnd(14)}${t(label)}`)
}
