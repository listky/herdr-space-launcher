import { stat } from 'node:fs/promises'
import { agentFor } from './preferences.js'

// Score names only. A slash or drive prefix explicitly opts into path filtering.
function match(name, term) {
  const chars = [...name.toLowerCase()]
  const target = [...term]
  const start = chars.join('').indexOf(term)
  if (start >= 0) {
    const offset = [...chars.join('').slice(0, start)].length
    return { rank: start ? 2 : chars.length === target.length ? 0 : 1,
      hits: target.map((_, i) => offset + i) }
  }
  for (const rank of [3, 4]) {
    const hits = []
    for (let i = 0; i < chars.length; i++) {
      if (rank === 3 && i && /[\p{L}\p{N}]/u.test(chars[i - 1])) continue
      if (chars[i] === target[hits.length]) hits.push(i)
      if (hits.length === target.length) return { rank, hits }
    }
  }
}

export function ranked(projects, query, order = 'recent') {
  const term = query.trim().toLowerCase().replaceAll('/', '\\')
  const byPath = term.includes('\\') || /^[a-z]:/.test(term)
  const rows = []
  for (const project of projects) {
    if (byPath && !project.path.toLowerCase().replaceAll('/', '\\').includes(term)) continue
    const result = term && !byPath ? match(project.name, term) : { rank: 0, hits: [] }
    if (result) rows.push({ project, ...result })
  }
  return rows.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank
    const x = a.project, y = b.project
    if (x.pinned || y.pinned) return Number(!!y.pinned) - Number(!!x.pinned)
    if (order === 'name') return x.name.localeCompare(y.name, undefined, { numeric: true })
    if (order === 'recent') return (Date.parse(y.lastOpenedAt) || 0) - (Date.parse(x.lastOpenedAt) || 0)
    return 0
  })
}

export function filterProjects(projects, query, order) {
  return ranked(projects, query, order).map(row => row.project)
}

const states = ['working', 'idle', 'blocked', 'done']
export async function snapshot(data, { call, choosePane, session, signal, probe = stat }) {
  const status = new Map()
  let panes
  try { ({ panes } = await call('pane', 'list')) } catch { /* Keep the picker usable offline. */ }
  if (signal?.aborted) return status
  if (!Array.isArray(panes)) panes = undefined
  await Promise.all(data.projects.map(async p => {
    const pane = panes && choosePane(p, panes, session, agentFor(p, data.defaultAgent))
    let state = 'unknown'
    const agent = pane?.agent_status === 'exited' ? undefined : pane?.agent
    if (agent) state = states.includes(pane.agent_status) ? pane.agent_status : 'unknown'
    else if (pane) state = 'terminal'
    else if (panes) state = 'closed'
    status.set(p.id, { state, agent })
    // Avoid blocking on disconnected network shares. Opening still validates the directory.
    if (signal?.aborted || p.path.startsWith('\\\\') || pane) return
    try {
      if (!(await probe(p.path)).isDirectory()) status.set(p.id, { state: 'missing' })
    } catch (err) {
      if (['ENOENT', 'ENOTDIR'].includes(err.code)) status.set(p.id, { state: 'missing' })
    }
  }))
  return status
}
