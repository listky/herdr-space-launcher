import { t } from './i18n.js'
import { emitKeypressEvents } from 'node:readline'
import process from 'node:process'
import { notify, openProject } from './herdr.js'
import { pickFolder } from './folder-picker.js'

const accent = '\x1b[1;36m', muted = '\x1b[2m', warn = '\x1b[33m', reset = '\x1b[0m'
const clean = text => text.replace(/[\x00-\x1f\x7f-\x9f]/g, ' ')
function fit(text, width) {
  let out = ''
  for (const c of clean(text)) {
    width -= c.codePointAt(0) > 255 ? 2 : 1
    if (width < 1) return out + '…'
    out += c
  }
  return out
}

export function filterProjects(projects, query) {
  const term = query.trim().toLowerCase()
  if (!/[\\/]/.test(term) && !/^[a-z]:/.test(term)) {
    return projects.filter(p => p.name.toLowerCase().includes(term))
  }
  const fragment = term.replaceAll('/', '\\')
  return projects.filter(p => p.path.toLowerCase().replaceAll('/', '\\').includes(fragment))
}

export async function launcher(store, stdin = process.stdin, stdout = process.stdout, shortcuts = null) {
  if (!stdin.isTTY || !stdout.isTTY) throw new Error(t('terminalRequired'))
  let projects = store.read().projects
  let query = '', input = '', mode = 'list', cursor = 0, message = '', busy = false
  const results = () => filterProjects(projects, query)
  const selected = () => results()[cursor]
  let setup, field = 0, firstRun = false
  try {
    setup = shortcuts?.first()
    if (setup) { mode = 'shortcuts'; firstRun = true }
  } catch (error) { message = error.message }

  function render() {
    const width = Math.max(10, stdout.columns - 5), rows = Math.max(1, stdout.rows - 6)
    const list = results(), item = list[cursor]
    const lines = []
    const line = (text = '', style = '') => lines.push(' ' + style + fit(text, width) + reset)
    if (mode === 'shortcuts') {
      line(t('shortcuts'), accent)
      line(t('keysConsent'), muted)
      line('')
      for (const [i, key] of setup.keys.entries()) {
        const label = i === 0 ? t('keysOpen') : t('keysBookmark')
        line(`${field === i ? '›' : ' '} ${setup.prefix} → ${key.toUpperCase()}   ${label}`, field === i ? accent : '')
      }
      line('')
      line(t('keysEdit'), muted)
      line(`Enter ${t('keysApply')}   Esc ${t(firstRun ? 'keysSkip' : 'cancel')}`)
    } else if (mode === 'rename') {
      line(t('renameHint'))
      line(`  └ ${item.path}`, muted)
      line('> ' + input + '▏', accent)
      line(`Enter ${t('save')}   Ctrl+U ${t('clear')}   Esc ${t('cancel')}`, muted)
    } else if (mode === 'path') {
      line(t('enterPath'))
      line('> ' + input + '▏', accent)
      line(`Enter ${t('add')}   Esc ${t('cancel')}`, muted)
    } else if (mode === 'delete') {
      line(t('confirmRemove'), warn)
      line(item.path)
      line(`Enter ${t('remove')}   Esc ${t('cancel')}`, muted)
    } else {
      const count = `${list.length}/${projects.length}`
      const search = fit('/ ' + (query || t('filter')), width - count.length - 2)
      lines.push(` ${query ? '' : muted}${search}${reset}  ${muted}${count}${reset}`)
      const start = Math.max(0, cursor - rows + 1)
      for (let i = start; i < Math.min(start + rows, list.length + 1); i++) {
        const name = i === list.length ? t('addProject') : list[i].name
        line((cursor === i ? '› ' : '  ') + name, cursor === i ? accent : '')
      }
      const hint = query && !list.length ? t('noMatches') : t('chooseHint')
      line(`  └ ${item ? item.path : hint}`, muted)
      const clear = query ? `   Ctrl+U ${t('clear')}` : ''
      const rename = item ? `   Ctrl+R ${t('rename')}` : ''
      line(`↑↓ ${t('select')}   Enter ${item ? t('open') : t('add')}${rename}   Esc ${t('close')}${clear}`)
      const settings = shortcuts ? `F2 ${t('shortcuts')}   ` : ''
      line(`${settings}Ctrl+A ${t('add')}   Ctrl+P ${t('path')}   Del ${t('remove')}`, muted)
    }
    if (message) line(message, warn)
    stdout.write('\x1b[H\x1b[2J' + lines.slice(0, stdout.rows).join('\r\n'))
  }

  function refresh(note) {
    projects = store.read().projects
    mode = 'list'
    message = note
    cursor = Math.min(cursor, results().length)
  }

  function add(value) {
    const p = store.add(value)
    query = ''
    refresh(p ? t('added', { name: p.name }) : t('duplicate'))
    if (p) cursor = projects.findIndex(x => x.id === p.id)
  }

  // Allow a short gap for split arrow-key sequences without delaying Esc by 500 ms.
  emitKeypressEvents(stdin, { escapeCodeTimeout: 30 })
  stdin.setRawMode(true)
  stdout.write('\x1b[?25l')
  try {
    await new Promise(resolve => {
      async function onKey(str, key) {
        if (busy || !key) return
        const { name, ctrl } = key
        message = ''
        try {
          if (ctrl && name === 'c') return resolve()
          if (name === 'escape') {
            if (mode === 'list') return resolve()
            mode = 'list'
            if (firstRun) { firstRun = false; shortcuts.skip() }
          } else if (mode === 'shortcuts') {
            if (name === 'up' || name === 'down' || name === 'tab') field = 1 - field
            else if (name === 'return') {
              busy = true
              message = t('keysSaving')
              render()
              await shortcuts.save(setup)
              mode = 'list'
              firstRun = false
              message = t('keysSaved')
            } else if (!ctrl && !key.meta && /^[a-z]$/.test(name)) setup.keys[field] = name
          } else if (mode === 'list' && name === 'f2' && shortcuts) {
            setup = shortcuts.load()
            field = 0
            mode = 'shortcuts'
          } else if (mode === 'list' && ctrl && name === 'r' && selected()) {
            input = selected().name
            mode = 'rename'
          } else if (mode === 'rename' && ctrl && name === 'u') {
            input = ''
          } else if (mode === 'rename' && name === 'return') {
            const project = selected()
            const renamed = store.rename(project, input)
            refresh(renamed ? t('renamed', { name: renamed.name }) : '')
            if (!results().some(p => p.id === project.id)) query = ''
            cursor = Math.max(0, results().findIndex(p => p.id === project.id))
          } else if (mode === 'list' && ctrl && name === 'u') {
            query = ''
            cursor = 0
          } else if (mode === 'delete') {
            if (name === 'return') {
              store.remove(selected().id)
              refresh(t('removed'))
            }
          } else if (mode === 'path' && name === 'return') {
            add(input)
          } else if (mode === 'list' && ctrl && name === 'p') {
            mode = 'path'
            input = ''
          } else if (mode === 'list' && name === 'delete' && selected()) {
            mode = 'delete'
          } else if (mode === 'list' && (name === 'up' || name === 'down')) {
            const n = results().length + 1
            cursor = (cursor + (name === 'up' ? -1 : 1) + n) % n
          } else if (mode === 'list' && (name === 'return' || (ctrl && name === 'a'))) {
            busy = true
            const p = selected()
            if (p && name === 'return') {
              message = t('opening', { name: p.name })
              render()
              try {
                await openProject(store, p.id)
              } catch (error) {
                // Herdr ties popup visibility to the original tab. Report errors on the
                // destination too, and release the popup if focus has moved.
                const context = JSON.parse(process.env.HERDR_PLUGIN_CONTEXT_JSON || '{}')
                if (error.focusChanged && context.tab_id) {
                  await notify(error.message).catch(() => {})
                  return resolve()
                }
                throw error
              }
              return resolve()
            }
            message = t('chooseFolder')
            render()
            let folder
            try {
              folder = await pickFolder()
              message = ''
            } catch {
              mode = 'path'
              input = ''
              message = t('pickerUnavailable')
            }
            if (folder) add(folder)
          } else {
            const value = mode === 'list' ? query : input
            let next = value
            if (name === 'backspace') next = [...value].slice(0, -1).join('')
            else if (str && !ctrl && !key.meta && !/[\x00-\x1f\x7f]/.test(str)) next += str
            if (mode !== 'list') input = next
            else if (query !== next) { query = next; cursor = 0 }
          }
        } catch (error) { message = error.message }
        finally { busy = false }
        render()
      }
      stdin.on('keypress', onKey)
      stdout.on('resize', render)
      stdin.once('end', resolve)
      render()
    })
  } finally {
    stdin.setRawMode(false)
    stdin.pause()
    stdout.write('\x1b[?25h')
  }
}
