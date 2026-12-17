import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'

export async function pickFolder() {
  const script = fileURLToPath(new URL('./pick-folder.ps1', import.meta.url))
  const { stdout } = await promisify(execFile)('pwsh.exe',
    ['-NoLogo', '-NoProfile', '-STA', '-File', script], { windowsHide: true })
  return stdout.trim() || null
}
