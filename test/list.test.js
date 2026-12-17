import test from 'node:test'
import assert from 'node:assert/strict'
import { filterProjects, ranked, snapshot } from '../src/list.js'
import { choosePane } from '../src/herdr.js'
import { projectRow } from '../src/rows.js'
import { stripVTControlCharacters } from 'node:util'

const projects = ['Alpha Work', 'awk', 'aw', 'a-new', 'draw'].map((name, i) => ({
  id: String(i), name, path: `C:\\workspace\\${name}`, lastOpenedAt: `2026-12-0${i + 1}T00:00:00Z`
}))

test('exact, prefix, substring, initials and subsequence outrank recency', () => {
  const rows = ranked(projects, 'aw')
  assert.deepEqual(rows.map(r => r.project.name), ['aw', 'awk', 'draw', 'Alpha Work', 'a-new'])
  assert.deepEqual(rows[3].hits, [0, 6])
  assert.match(projectRow(rows[3], true, 50), /\x1b\[4mA/)
  assert.match(stripVTControlCharacters(projectRow(rows[3], true, 50)), /Alpha Work/)
  assert.deepEqual(filterProjects(projects, 'workspace/alph'), [projects[0]])
  assert.deepEqual(filterProjects(projects, 'workspace'), [])
})

test('pinned rows stay in registration order while other projects follow selected sort', () => {
  const input = projects.map((p, i) => ({ ...p, pinned: i < 2 }))
  assert.deepEqual(filterProjects(input, '').map(p => p.id), ['0', '1', '4', '3', '2'])
  assert.deepEqual(filterProjects(input, '', 'addedOrder'), input)
  assert.deepEqual(filterProjects(input, '', 'name').map(p => p.id), ['0', '1', '3', '2', '4'])
})

test('one snapshot resolves live agent, terminal, missing and unknown without treating API failures as closed', async () => {
  let calls = 0
  const call = async (...args) => {
    calls++
    assert.deepEqual(args, ['pane', 'list'])
    return { panes: [{ cwd: projects[0].path, agent: 'claude', agent_status: 'blocked' }, { cwd: projects[1].path }] }
  }
  const probe = async path => ({ isDirectory: () => path !== projects[2].path })
  const states = await snapshot({ projects }, { call, choosePane, probe })
  assert.equal(calls, 1)
  assert.deepEqual(states.get('0'), { state: 'blocked', agent: 'claude' })
  assert.equal(states.get('1').state, 'terminal')
  assert.equal(states.get('2').state, 'missing')
  assert.equal(states.get('3').state, 'closed')
  const failed = await snapshot({ projects }, { call: async () => { throw Error() }, choosePane, probe })
  assert.equal(failed.get('3').state, 'unknown')
})
