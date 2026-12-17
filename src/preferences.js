import { t } from './i18n.js'

export const agents = ['pi-bolt', 'claude', 'codex', 'gemini', 'omp', 'terminal']
export const orders = ['recent', 'name', 'addedOrder']

export function agentFor(project, defaultAgent = 'pi-bolt') {
  const agent = project.agentOverride ?? defaultAgent
  if (!agents.includes(agent)) throw new Error(t('invalidProject'))
  return project.autoStart === false ? 'terminal' : agent
}

export function agentLabel(agent) {
  if (agent === 'terminal') return t('terminalOnly')
  return ({ claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini CLI' })[agent] ?? agent
}
