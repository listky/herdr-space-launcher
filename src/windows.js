import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { join } from 'node:path'
import { directory } from './projects.js'

export function explore(folder) {
  const target = directory(folder)
  return new Promise((resolve, reject) => {
    const child = spawn(join(process.env.SystemRoot, 'explorer.exe'), [target], { stdio: 'ignore' })
    child.once('error', reject)
    child.once('spawn', () => { child.unref(); resolve() })
  })
}

export async function copyPath(folder) {
  await promisify(execFile)('pwsh.exe', ['-NoProfile', '-NonInteractive', '-Command',
    '$ErrorActionPreference="Stop"; Set-Clipboard -Value $env:LAUNCHER_FOLDER'], {
    env: { ...process.env, LAUNCHER_FOLDER: folder }, windowsHide: true, timeout: 5000
  })
}
