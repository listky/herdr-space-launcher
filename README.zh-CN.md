# Workspace Launcher 1.4.0

[English](README.md) | 简体中文

在 Herdr TUI 里收藏目录、筛选项目并打开 `pi-bolt`。可直接使用普通空目录。插件只校验选定目录并查询 Herdr 的 Pane 信息，不扫描目录内容、不查找 Git 根目录、不进入子目录。无需 npm 安装、WSL、浏览器扩展或额外常驻服务。

## 安装与启用

适用于 Windows 11、Herdr TUI 0.9.5、PowerShell 7 和 Node.js 20.10 以上版本。请将 Herdr 的默认 shell 设为 `pwsh.exe`，并安装 Git 和 `pi-bolt`。

### 从 GitHub 安装到另一台电脑

在目标电脑的 Herdr PowerShell Pane 中运行以下命令。Herdr 通过 Git HTTPS 从公开仓库下载插件，无需登录 GitHub 或安装 GitHub CLI。

```powershell
Get-Command herdr, node, pwsh, pi-bolt, git
herdr plugin install listky/herdr-space-launcher
herdr plugin list
herdr plugin action invoke workspace-launcher.open
```

首次打开启动器时，按 **Enter** 启用 **Ctrl+B → F** 和 **Ctrl+B → A**，或按 **Esc** 跳过。以后可在项目列表按 **F2** [修改快捷键](#收藏当前项目和可选快捷键)。按 Ctrl+A 选择项目目录。项目登记和快捷键保存在本机。更新 GitHub 安装的插件可执行 `herdr plugin update workspace-launcher`。

### 本地开发安装

在已克隆的仓库根目录中执行以下命令。每台电脑选一种安装方式即可。

```powershell
herdr plugin link (Get-Location).Path --enabled
herdr plugin list
herdr plugin action list
```

已经显示 `workspace-launcher ... enabled` 时可以直接使用。若插件已链接但被禁用，执行 `herdr plugin enable workspace-launcher`。本地链接依赖源码目录，移动目录前先执行 `herdr plugin unlink workspace-launcher`。暂时停用可执行 `herdr plugin disable workspace-launcher`。

## 界面语言

默认值 `auto` 使用 Node.js 的 `Intl.DateTimeFormat().resolvedOptions().locale` 读取系统默认区域设置。所有语言代码为 `zh` 的区域都显示简体中文，其他区域显示英文。

如需指定语言，运行 `herdr plugin config-dir workspace-launcher`，在返回的配置目录（`HERDR_PLUGIN_CONFIG_DIR`）中创建或编辑可选的 `settings.json`。请勿放在存放项目列表的 `HERDR_PLUGIN_STATE_DIR` 中。

```json
{ "language": "zh-CN" }
```

`zh-CN` 显示“+ 添加项目”，`en-US` 显示“+ Add Project”。保存后重新打开弹窗即可。文件或语言设置缺失、无效时，插件使用 `auto`，不会创建或改写设置文件。

Herdr 插件清单中的标题和动作名称保持英文。Windows 原生控件使用系统语言，外部诊断信息原样显示。

## 立即打开

在当前 Herdr 会话的空闲 PowerShell 提示符执行以下命令。

```powershell
herdr plugin action invoke workspace-launcher.open
```

弹窗中选择 `+ 添加项目` 并按 Enter，或按 Ctrl+A。Windows 会打开独立的系统文件夹选择器。确认后回到列表，再按 Enter 打开选中的项目。取消选择不会写入配置。没有桌面或无法启动选择器时，可按 Ctrl+P 输入绝对路径，如 `D:\workspace\admin-web`。选择器进程启动失败时会自动转入路径输入。

| 按键 | 操作 |
| --- | --- |
| 输入文字、Backspace | 默认按项目名筛选，忽略大小写。带 `\`、`/` 或盘符的输入按路径筛选，例如 `workspace/admin` 或 `D:` |
| F2 | 设置打开启动器和收藏当前目录的快捷键 |
| Ctrl+R | 重命名选中的项目。按 Ctrl+U 清空原名，Enter 保存，Esc 取消。 |
| Ctrl+U | 清空筛选或正在编辑的项目名 |
| ↑ / ↓ | 移动选择，底部为 `+ 添加项目` |
| Enter | 打开项目、提交路径或确认移除 |
| Ctrl+A / Ctrl+P | 选择文件夹 / 手动输入 |
| Del | 请求移除登记，按 Enter 确认。磁盘目录、Workspace 和 Agent 都保留 |
| Esc | 列表中按一次关闭弹窗，保留搜索文字时也可关闭。在路径输入或移除确认页按 Esc 返回列表 |
| Ctrl+C | 在列表或输入模式退出弹窗 |

## 收藏当前项目和可选快捷键

Herdr 0.9.5 无法给左上角 Workspace 右键菜单添加插件项。先在左上角选中项目，确认焦点 Pane 位于项目根目录，再触发 `Add to Workspace Launcher` 动作。普通 Workspace 没有不可变的根目录字段，若当前 Pane 已切换到子目录，收藏结果也会是该子目录。可在空闲的 PowerShell 中执行以下命令。

```powershell
herdr plugin action invoke workspace-launcher.bookmark
```

收藏时使用左上角的 Workspace 名称。手动输入路径或通过目录选择器添加时，默认使用文件夹名。再次收藏同一目录会用最新的 Workspace 名称覆盖列表中的显示名，包括用 Ctrl+R 设置的名称。路径保持不变，也不会新增重复记录。

在列表中按 Ctrl+R 可以单独修改启动器里的名称，保存后即可用新名称搜索。磁盘目录和已经打开的 Workspace 名称都保持不变。

在 Agent 正占用 Pane 时，使用快捷键可避免将命令输入 Agent。第一次在空闲终端执行 `herdr plugin action invoke workspace-launcher.open`。如果已配置两个动作的快捷键，启动器会直接显示项目列表。

在项目列表按 **F2** 打开快捷键设置。用 ↑/↓ 选中操作，按字母键修改 Herdr 前缀后的按键。按 **Enter** 保存并启用两组快捷键，按 **Esc** 返回并保留原配置。提示冲突时可换一个字母。

安装或更新插件不会改动快捷键。确认保存后，插件会先用 Herdr 校验新配置，在原文件旁备份已有的 `config.toml`，再写入更改并热加载当前会话，无需重启。如果热加载失败且文件没有被其他程序修改，插件会恢复原文件。

如需组合键或使用了界面无法编辑的 TOML 格式，可参考 [examples/keys.toml](examples/keys.toml) 手动修改 `$env:APPDATA\herdr\config.toml`（指定了 `HERDR_CONFIG_PATH` 时以它为准），再执行 `herdr config check && herdr server reload-config`。

| 示例绑定 | 默认前缀下的操作 |
| --- | --- |
| `prefix+f` | 按 Ctrl+B，松开后按 F，打开启动器 |
| `prefix+a` | 按 Ctrl+B，松开后按 A，收藏当前目录 |

## 打开和恢复

1. 校验登记目录仍存在。先检查当前会话缓存的 Pane ID 和目录，未命中时查询 `pane list` 按目录匹配。发现已打开的 Workspace 时复用它。没有匹配才创建 Workspace，标签使用启动器中保存的显示名，工作目录为登记路径。
2. 切换 Workspace 和对应 Tab。若 Pane 已报告 `agent: pi-bolt`，不再发送命令。若 Agent 已退出，确认前台进程和默认的空闲 `PS 路径>` 提示符后，在原 Pane 发送固定命令 `pi-bolt`。启动后再查询 Herdr 验证。
3. 删除 Workspace 后再次打开会重新匹配或创建。目录失效时可修复路径，或移除登记并重新添加。已绑定终端的工作目录发生变化时，请先回到原目录。

## 数据与恢复

数据文件为 `HERDR_PLUGIN_STATE_DIR` 下的 `projects.json`。本机默认位置为 `$env:LOCALAPPDATA\herdr\plugins\workspace-launcher\projects.json`，与 `herdr plugin config-dir workspace-launcher` 输出的配置目录分开。第一次写入前，缺失文件视为空列表。可查看 [结构示例](examples/projects.json)，无需复制或覆盖现有文件。

- `version` 为 1，`defaultAgent` 固定为 `pi-bolt`。`source` 中 `bookmark` 表示收藏，`manual` 包括系统选择器和手动输入。按规范化 Windows 路径跨来源去重，忽略大小写和末尾分隔符。不同的链接、映射盘与物理路径不会自动合并。
- `workspaceId`、`paneId` 可为空，绑定后还会记录 `terminalId` 和 `session`。多个 Herdr 会话共享项目列表，每个项目缓存最近一次绑定。跨会话时重新匹配当前会话。Agent 运行状态实时读取。
- 更新时独占创建 `projects.json.lock`，重新读取并校验现有数据，同目录写入临时文件、刷新后重命名。损坏的 JSON、重复记录和未知版本会阻止写入。先备份原文件，再修复或移走它。若异常中断留下锁文件，确认文件内 PID 对应的插件进程已退出且没有写入任务后再移走锁文件。

## 已知限制和排查

- 自定义提示符、多层 PowerShell、非空输入或其他 Agent 可能阻止自动启动。恢复默认 PowerShell 7 空提示符后重试。若找不到 `pi-bolt`，在目标 Pane 运行 `Get-Command pi-bolt`，检查该会话继承的 PATH。
- 自动启动依赖 Herdr 的 Agent 识别和提示符，检查和发送之间没有原子保证。启动期间避免同时向目标 Pane 输入。约 12 秒仍未确认时，请检查目标 Pane。多分屏布局会切到对应 Workspace 和 Tab，键盘焦点可能仍在同 Tab 的其他分屏。
- Herdr 同时只允许一个 popup，且弹窗跟随打开它的 Tab。遇到 `ui_busy` 时回到原 Tab 关闭已有弹窗。无前台客户端时通知可能只出现在日志中。可执行 `herdr plugin log list --limit 10` 检查动作日志。

## 源码与验证

插件入口为 [herdr-plugin.toml](herdr-plugin.toml) 和 [index.js](index.js)。[src/projects.js](src/projects.js) 负责存储，[src/herdr.js](src/herdr.js) 负责会话与启动，[src/launcher.js](src/launcher.js) 负责 TUI，[src/folder-picker.js](src/folder-picker.js) 调用 [src/pick-folder.ps1](src/pick-folder.ps1)。

在源码目录执行 `npm test`。详见 [API 调查](docs/API.md) 和 [实机验收](docs/ACCEPTANCE.md)。
