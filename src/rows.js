import { t } from './i18n.js'
import { agentLabel } from './preferences.js'

export const accent = '\x1b[1;36m', muted = '\x1b[2m', warn = '\x1b[33m', reset = '\x1b[0m'
const clean = text => text.replace(/[\x00-\x1f\x7f-\x9f]/g, ' ')
const size = c => c.codePointAt(0) > 255 && !/[★›…●○─]/.test(c) ? 2 : 1
export const columns = s => [...s].reduce((sum, c) => sum + size(c), 0)
export function fit(text, width) {
  let out = ''
  const chars = [...clean(text)]
  for (const [i, c] of chars.entries()) {
    width -= size(c)
    if (width < 0 || (width === 0 && i < chars.length - 1)) return out + '…'
    out += c
  }
  return out
}

const colors = { working: 32, done: 32, idle: 34, blocked: 33, missing: 31, terminal: 36 }
export function projectRow({ project, hits }, selected, width, status) {
  const style = selected ? accent : ''
  const prefix = (selected ? '› ' : '  ') + (project.pinned ? '★ ' : '')
  const state = status?.state
  const label = state ? t(state) : ''
  const agent = status?.agent && width >= 42 ? fit(agentLabel(status.agent), 14) : ''
  const stateColumn = ' '.repeat(Math.max(2, 11 - columns(label))) + label
  const right = !state || width < 24 ? '' : width < 42 ? stateColumn :
    `  ${agent}${' '.repeat(Math.max(0, 12 - columns(agent)))}${stateColumn}`
  const name = fit(project.name, width - columns(prefix) - columns(right))
  const highlighted = [...name].map((c, i) => hits.includes(i) ? `\x1b[4m${c}\x1b[24m` : c).join('')
  const gap = Math.max(0, width - columns(prefix + name + right))
  const tail = right ? ' '.repeat(gap) + `\x1b[${colors[state] ?? 90}m${clean(right)}${reset}` : ''
  return ` ${style}${prefix}${highlighted}${reset}${tail}`
}
