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

export async function launcher(store, stdin = process.stdin, stdout = process.stdout) {
  if (!stdin.isTTY || !stdout.isTTY) throw new Error('需要 Herdr 交互式终端')
  let projects = store.read().projects
  let query = '', input = '', mode = 'list', cursor = 0, message = '', busy = false
  const results = () => filterProjects(projects, query)
  const selected = () => results()[cursor]

  function render() {
    const width = Math.max(10, stdout.columns - 5), rows = Math.max(1, stdout.rows - 6)
    const list = results(), item = list[cursor]
    const lines = []
    const line = (text = '', style = '') => lines.push(' ' + style + fit(text, width) + reset)
    if (mode === 'path') {
      line('输入或粘贴绝对路径')
      line('> ' + input + '▏', accent)
      line('Enter 添加   Esc 取消', muted)
    } else if (mode === 'delete') {
      line('移除登记？目录、Workspace 和 Agent 将保留。', warn)
      line(item.path)
      line('Enter 移除   Esc 取消', muted)
    } else {
      const count = `${list.length}/${projects.length}`
      const search = fit('/ ' + (query || '输入项目名筛选'), width - count.length - 2)
      lines.push(` ${query ? '' : muted}${search}${reset}  ${muted}${count}${reset}`)
      const start = Math.max(0, cursor - rows + 1)
      for (let i = start; i < Math.min(start + rows, list.length + 1); i++) {
        const name = i === list.length ? '+ Add Project' : list[i].name
        line((cursor === i ? '› ' : '  ') + name, cursor === i ? accent : '')
      }
      const hint = query && !list.length ? '没有匹配的项目' : '选择文件夹，或按 Ctrl+P 输入路径'
      line(`  └ ${item ? item.path : hint}`, muted)
      line('↑↓ 选择   Enter ' + (item ? '打开' : '添加') + '   Esc 关闭' + (query ? '   Ctrl+U 清空' : ''))
      line('Ctrl+A 添加   Ctrl+P 输入路径   Del 移除', muted)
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
    refresh(p ? `已添加 ${p.name}` : '该目录已登记')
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
          } else if (mode === 'list' && ctrl && name === 'u') {
            query = ''
            cursor = 0
          } else if (mode === 'delete') {
            if (name === 'return') {
              store.remove(selected().id)
              refresh('已移除登记')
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
              message = `正在打开 ${p.name}…`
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
            message = '请选择文件夹…'
            render()
            let folder
            try {
              folder = await pickFolder()
              message = ''
            } catch {
              mode = 'path'
              input = ''
              message = '选择器不可用，请手动输入路径'
            }
            if (folder) add(folder)
          } else {
            const value = mode === 'path' ? input : query
            let next = value
            if (name === 'backspace') next = [...value].slice(0, -1).join('')
            else if (str && !ctrl && !key.meta && !/[\x00-\x1f\x7f]/.test(str)) next += str
            if (mode === 'path') input = next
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
