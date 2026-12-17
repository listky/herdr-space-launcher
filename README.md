# Workspace Launcher 1.4.0

English | [简体中文](README.zh-CN.md)

Bookmark folders, filter projects, and open `pi-bolt` in the Herdr TUI. Even empty folders work. The launcher checks the selected folder and queries Herdr panes without scanning files, looking for a Git root, or entering subfolders. No npm install, WSL, browser extension, or extra background service is required.

## Installation

Use Windows 11, Herdr TUI 0.9.5, PowerShell 7, and Node.js 20.10 or later. Set Herdr’s default shell to `pwsh.exe` and install Git and `pi-bolt`. Choose one installation method per machine.

### Install from GitHub

Run these commands in a Herdr PowerShell pane on the target machine. Herdr uses Git over HTTPS to fetch the public repository. No GitHub login or GitHub CLI is required.

```powershell
Get-Command herdr, node, pwsh, pi-bolt, git
herdr plugin install listky/herdr-space-launcher
herdr plugin list
herdr plugin action invoke workspace-launcher.open
```

The first time you open the launcher, press **Enter** to enable **Ctrl+B → F** and **Ctrl+B → A**, or **Esc** to skip. Press **F2** in the project list to [change shortcuts](#bookmarks-and-optional-shortcuts) anytime. Press Ctrl+A to choose a folder. Projects and shortcuts are local to each machine. To update, run `herdr plugin update workspace-launcher`.

### Link a local checkout

Run these commands from the cloned repository root.

```powershell
herdr plugin link (Get-Location).Path --enabled
herdr plugin list
herdr plugin action list
```

If the listing shows `workspace-launcher ... enabled`, you’re ready. Otherwise, enable a disabled link with `herdr plugin enable workspace-launcher`. Run `herdr plugin unlink workspace-launcher` before moving the source directory. To disable the plugin temporarily, run `herdr plugin disable workspace-launcher`.

## Interface language

The default `auto` setting reads the OS locale through Node.js `Intl.DateTimeFormat().resolvedOptions().locale`. All `zh` locales use Simplified Chinese. All other locales use English.

To override the language, run `herdr plugin config-dir workspace-launcher`. Create or edit the optional `settings.json` in the returned directory (`HERDR_PLUGIN_CONFIG_DIR`). Keep it separate from `HERDR_PLUGIN_STATE_DIR`, which holds the project list.

```json
{ "language": "zh-CN" }
```

Use `zh-CN` for `+ 添加项目` or `en-US` for `+ Add Project`. Save and reopen the popup to apply the change. If the file or language setting is missing or invalid, the launcher uses `auto` without creating or rewriting the settings file.

Herdr manifest and action titles stay in English. Native Windows controls use the OS language. External diagnostics appear unchanged.

## Open a project

Run this command at an idle PowerShell prompt in the current Herdr session.

```powershell
herdr plugin action invoke workspace-launcher.open
```

Select `+ Add Project` and press Enter, or press Ctrl+A. Windows opens a separate folder picker. Confirm your choice, then press Enter in the list to open the project. Canceling the picker saves nothing. Without a desktop, press Ctrl+P to enter an absolute path such as `D:\workspace\admin-web`. If the picker process fails to start, the launcher switches to manual entry automatically.

| Key | Action |
| --- | --- |
| Type, Backspace | Filter by project name, ignoring case. Include `\`, `/`, or a drive prefix to filter by path, as in `workspace/admin` or `D:`. |
| F2 | Configure launcher and bookmark shortcuts. |
| Ctrl+R | Rename the selected project. Press Ctrl+U to clear the current name, Enter to save or Esc to cancel. |
| Ctrl+U | Clear the filter or the name being edited. |
| ↑ / ↓ | Move the selection. `+ Add Project` is at the bottom. |
| Enter | Open a project, submit a path, or confirm removal. |
| Ctrl+A / Ctrl+P | Choose a folder / enter a path manually. |
| Del | Request removal, then press Enter to confirm. The folder, workspace, and agent remain intact. |
| Esc | Close the list even with a filter active. From path entry or removal confirmation, return to the list. |
| Ctrl+C | Exit the popup from the list or input mode. |

## Bookmarks and optional shortcuts

Herdr 0.9.5 doesn’t support plugin entries in the upper-left workspace context menu. Select the workspace there, check that the focused pane is at the project root, then invoke `Add to Workspace Launcher`. Ordinary workspaces have no fixed root field, so a pane in a subfolder bookmarks that subfolder. At an idle PowerShell prompt, run the following command.

```powershell
herdr plugin action invoke workspace-launcher.bookmark
```

Bookmarks use the current workspace label. Folders added by hand or through the folder picker start with the folder name. Bookmark the same folder again to replace the saved name with the latest workspace label, including any name you set with Ctrl+R. The path stays the same and the list keeps one entry per folder.

Ctrl+R edits the launcher name only. It leaves the folder and any open workspace unchanged. You can search by the new name immediately.

When an agent occupies the pane, use a Herdr shortcut to avoid sending the command to the agent. Open the launcher once with `herdr plugin action invoke workspace-launcher.open`. If both actions already have shortcuts, the launcher opens the project list directly.

Press **F2** in the list to open Shortcuts. Use ↑/↓ to choose an action and type a letter to change the key after your Herdr prefix. Press **Enter** to save both bindings or **Esc** to return without changing Herdr’s config. If a key is taken, try another letter.

Saving checks the proposed config with Herdr, backs up the existing `config.toml` next to the original before changing it, then reloads the current server. If reload fails, the plugin restores the previous file unless it has changed elsewhere. Installing or updating alone never changes your bindings.

For custom combinations or unsupported TOML layouts, use [examples/keys.toml](examples/keys.toml) as a reference. Edit `$env:APPDATA\herdr\config.toml` or `HERDR_CONFIG_PATH` if set, then run `herdr config check && herdr server reload-config`.

| Example binding | Default prefix sequence |
| --- | --- |
| `prefix+f` | Press Ctrl+B, release, then press F to open the launcher. |
| `prefix+a` | Press Ctrl+B, release, then press A to bookmark the current folder. |

## Opening and resuming projects

1. The launcher checks that the folder exists, then checks the cached pane ID and folder for the current session. If needed, it queries `pane list` for a matching folder. It reuses a matching workspace or creates one with the saved display name and the original folder as its working directory.
2. The launcher switches to the workspace and tab. If the pane reports `agent: pi-bolt`, it sends nothing. If the agent has exited, the launcher checks the foreground process and the default idle `PS path>` prompt before sending `pi-bolt` to the same pane. It queries Herdr again to verify startup.
3. After deleting a workspace, reopen the project to find or create a match. If the path is invalid, restore it or remove and re-add the entry. If the linked terminal changed directories, return to the original folder first.

## Data and recovery

`projects.json` lives in `HERDR_PLUGIN_STATE_DIR`, typically `$env:LOCALAPPDATA\herdr\plugins\workspace-launcher\projects.json`, separate from the directory returned by `herdr plugin config-dir workspace-launcher`. A missing file counts as an empty list until the first write. The [example file](examples/projects.json) is for reference only.

- `version` is 1 and `defaultAgent` is fixed at `pi-bolt`. The `source` field uses `bookmark` for bookmarks and `manual` for both picker and typed paths. Windows paths are deduplicated across sources, ignoring case and trailing separators. Links, mapped drives, and physical paths remain distinct.
- `workspaceId` and `paneId` can be empty. A binding also records `terminalId` and `session`. Sessions share the list. Each project caches its latest binding and matches again when switching sessions. Agent status is read live.
- Updates acquire an exclusive `projects.json.lock`, reread and validate the data, then write, flush, and rename a temporary file in the same directory. Invalid JSON, duplicate records, or unknown versions block writes. Back up the original before repairing or moving it. After an interruption, only move a leftover lock once the plugin process identified by its PID has exited and no writes are active.

## Limitations and troubleshooting

- Custom prompts, nested PowerShell sessions, pending input, or another agent can prevent automatic startup. Retry at an empty default PowerShell 7 prompt. If `pi-bolt` is missing, run `Get-Command pi-bolt` in the target pane and check that session’s PATH.
- Startup relies on Herdr’s agent detection and the prompt. The check and command send are separate, so avoid typing in the target pane during startup. If startup remains unconfirmed after about 12 seconds, inspect the pane. In split layouts, focus may stay in another pane on the selected tab.
- Herdr allows one popup at a time. It stays with the tab that opened it. For `ui_busy`, return to that tab and close the popup. Without a foreground client, notifications may appear only in logs. Run `herdr plugin log list --limit 10` to inspect action logs.

## Source and verification

Start with [herdr-plugin.toml](herdr-plugin.toml) and [index.js](index.js). [src/projects.js](src/projects.js) handles storage, [src/herdr.js](src/herdr.js) manages sessions and startup, and [src/launcher.js](src/launcher.js) implements the TUI. [src/folder-picker.js](src/folder-picker.js) calls [src/pick-folder.ps1](src/pick-folder.ps1).

Run `npm test` from the repository root. See the [API notes](docs/API.md) and [manual acceptance checks](docs/ACCEPTANCE.md).
