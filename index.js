import { t } from './src/i18n.js'
import { herdr, listPanes, notify } from './src/herdr.js'
import { Projects } from './src/projects.js'

try {
  switch (process.argv[2]) {
    case 'open':
      await herdr('plugin', 'pane', 'open', '--plugin', 'workspace-launcher', '--entrypoint', 'picker')
      break
    case 'bookmark': {
      const project = new Projects().bookmark(JSON.parse(process.env.HERDR_PLUGIN_CONTEXT_JSON || '{}'))
      await notify(project ? t('bookmarked', { name: project.name }) : t('alreadyBookmarked'))
      break
    }
    case 'picker': {
      const { launcher } = await import('./src/launcher.js')
      const { pluginShortcuts } = await import('./src/shortcuts.js')
      await launcher(new Projects(), process.stdin, process.stdout, pluginShortcuts(), { status: listPanes })
      break
    }
    default: throw new Error(t('usage'))
  }
} catch (error) {
  console.error(error.message)
  if (process.env.HERDR_PLUGIN_ID) await notify(error.message).catch(() => {})
  process.exitCode = 1
}
