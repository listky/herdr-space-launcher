import { herdr, notify } from './src/herdr.js'
import { Projects } from './src/projects.js'

try {
  switch (process.argv[2]) {
    case 'open':
      await herdr('plugin', 'pane', 'open', '--plugin', 'workspace-launcher', '--entrypoint', 'picker')
      break
    case 'bookmark': {
      const project = new Projects().bookmark(JSON.parse(process.env.HERDR_PLUGIN_CONTEXT_JSON || '{}'))
      await notify(project ? `已收藏 ${project.name}` : '该目录已收藏')
      break
    }
    case 'picker': {
      const { launcher } = await import('./src/launcher.js')
      await launcher(new Projects())
      break
    }
    default: throw new Error('请通过 Herdr 调用 workspace-launcher.open 或 workspace-launcher.bookmark')
  }
} catch (error) {
  console.error(error.message)
  if (process.env.HERDR_PLUGIN_ID) await notify(error.message).catch(() => {})
  process.exitCode = 1
}
