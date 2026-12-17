import { t } from './i18n.js'
import { emitKeypressEvents } from 'node:readline'
import process from 'node:process'
import { choosePane, notify, openProject } from './herdr.js'
import { settingsMenu, projectMenu, editMenu, renderMenu, renderHelp } from './menus.js'
import { copyPath, explore } from './windows.js'
import { ranked, snapshot } from './list.js'
import { accent, muted, warn, reset, fit, projectRow, columns } from './rows.js'
export { filterProjects } from './list.js'
import { pickFolder } from './folder-picker.js'

export async function launcher(store, stdin = process.stdin, stdout = process.stdout, shortcuts = null, services = {}) {
  if (!stdin.isTTY || !stdout.isTTY) throw new Error(t('terminalRequired'))
  let data = store.read(), status = new Map(), controller
  let query = '', input = '', mode = 'list', cursor = 0, message = '', busy = false
  const results = () => ranked(data.projects, query, data.order)
  const selected = () => results()[cursor]?.project
  async function refreshStatus() {
    controller?.abort()
    controller = new AbortController()
    const { signal } = controller
    if (data.showStatus === false || !data.projects.length || !services.status) {
      status.clear()
      return
    }
    const next = await snapshot(data, { call: () => services.status(signal), choosePane,
      session: process.env.HERDR_SOCKET_PATH, signal })
    if (signal.aborted) return
    status = next
    if (mode === 'list') render()
  }
  const configDir = services.configDir ?? process.env.HERDR_PLUGIN_CONFIG_DIR
  const showFolder = services.explore ?? explore
  let setup, menu, field = 0, firstRun = false
  try {
    setup = shortcuts?.first()
    if (setup) { mode = 'shortcuts'; firstRun = true }
  } catch (error) { message = error.message }

  function render() {
    const width = Math.max(10, stdout.columns - 5), rows = Math.max(1, stdout.rows - 6)
    const list = results(), item = list[cursor]?.project
    const lines = []
    const line = (text = '', style = '') => lines.push(' ' + style + fit(text, width) + reset)
    if (mode === 'help') {
      renderHelp(line)
    } else if (mode === 'menu') {
      renderMenu(menu, line)
    } else if (mode === 'shortcuts') {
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
    } else if (mode === 'rename' || mode === 'editName') {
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
      const running = [...status.values()].filter(s => s.agent).length
      const summary = status.size && width >= 50 && [...status.values()].some(s => s.agent || !['unknown', 'missing'].includes(s.state)) ? ` · ${t('running', { count: running })}` : ''
      const count = `${list.length}/${data.projects.length}${summary}`
      const search = fit('/ ' + (query || t('filter')), width - columns(count) - 2)
      lines.push(` ${query ? '' : muted}${search}${reset}  ${muted}${count}${reset}`)
      const start = Math.max(0, cursor - rows + 1)
      for (let i = start; i < Math.min(start + rows, list.length + 1); i++) {
        if (i === list.length) line((cursor === i ? '› ' : '  ') + t('addProject'), cursor === i ? accent : '')
        else lines.push(projectRow(list[i], cursor === i, width, status.get(list[i].project.id)))
      }
      const hint = query && !list.length ? t('noMatches') : t('chooseHint')
      line(`  └ ${item ? item.path : hint}`, muted)
      const clear = query ? `   Ctrl+U ${t('clear')}` : ''
      const pin = item && (!query || width >= 74) ? `   Ctrl+T ${t(item.pinned ? 'unpin' : 'pin')}` : ''
      line(`↑↓ ${t('select')}   Enter ${item ? t('open') : t('add')}   Esc ${t('close')}${clear}${pin}`)
      const action = item ? `Ctrl+E ${t('project')}` : `Ctrl+P ${t('path')}`
      line(`F1 ${t('help')}   F2 ${t('settings')}   Ctrl+A ${t('add')}   ${action}`, muted)
    }
    if (message) line(message, warn)
    stdout.write('\x1b[H\x1b[2J' + lines.slice(0, stdout.rows).join('\r\n'))
  }

  function refresh(note, id) {
    data = store.read()
    mode = 'list'
    message = note
    if (id && !results().some(row => row.project.id === id)) query = ''
    cursor = id ? Math.max(0, results().findIndex(row => row.project.id === id)) : Math.min(cursor, results().length)
    void refreshStatus()
  }

  function add(value) {
    const p = store.add(value)
    query = ''
    refresh(p ? t('added', { name: p.name }) : t('duplicate'), p?.id)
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
            mode = mode === 'editName' || (mode === 'shortcuts' && !firstRun) ? 'menu' : 'list'
            if (firstRun) { firstRun = false; shortcuts.skip() }
          } else if (mode === 'help') {
            if (name === 'f1' || name === 'return') mode = 'list'
          } else if (mode === 'menu') {
            const action = editMenu(menu, name)
            if (action === 'shortcuts' && shortcuts) {
              setup = shortcuts.load()
              field = 0
              mode = 'shortcuts'
            } else if (action === 'configFolder') {
              busy = true
              await showFolder(configDir)
            } else if (action === 'editName') {
              input = menu.draft.name
              mode = 'editName'
            } else if (action === 'save') {
              const id = selected()?.id
              menu.save(store, menu.draft)
              refresh(t('saved'), id)
            }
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
          } else if (mode === 'list' && name === 'f1') {
            mode = 'help'
          } else if (mode === 'list' && name === 'f2') {
            menu = { ...settingsMenu(data, configDir), index: 0 }
            mode = 'menu'
          } else if (mode === 'list' && ctrl && name === 'e' && selected()) {
            menu = { ...projectMenu(selected(), data.defaultAgent), index: 0 }
            mode = 'menu'
          } else if (mode === 'list' && ctrl && name === 'o' && selected()) {
            busy = true
            await showFolder(selected().path)
          } else if (mode === 'list' && ctrl && name === 'y' && selected()) {
            busy = true
            await (services.copyPath ?? copyPath)(selected().path)
            message = t('copied')
          } else if (mode === 'list' && name === 'f5') {
            refresh('', selected()?.id)
          } else if (mode === 'list' && ctrl && name === 't' && selected()) {
            const project = selected()
            store.edit(project, { pinned: !project.pinned })
            refresh('', project.id)
          } else if (mode === 'list' && ctrl && name === 'r' && selected()) {
            input = selected().name
            mode = 'rename'
          } else if ((mode === 'rename' || mode === 'editName') && ctrl && name === 'u') {
            input = ''
          } else if (mode === 'editName' && name === 'return') {
            if (!input.trim()) throw new Error(t('invalidName'))
            menu.draft.name = input.trim()
            menu.index = 0
            mode = 'menu'
          } else if (mode === 'rename' && name === 'return') {
            const project = selected()
            const renamed = store.rename(project, input)
            refresh(renamed ? t('renamed', { name: renamed.name }) : '', project.id)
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
          } else if (mode !== 'list' || !ctrl) {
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
      void refreshStatus()
    })
  } finally {
    controller?.abort()
    stdout.off('resize', render)
    stdin.setRawMode(false)
    stdin.pause()
    stdout.write('\x1b[?25h')
  }
}
