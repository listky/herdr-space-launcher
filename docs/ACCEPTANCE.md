# Workspace Launcher 验收记录

## 2026-12-17 v1.5.1 pi-bolt 与 omp

在隔离的 Herdr 0.9.5 会话中，分别通过插件打开两个临时项目。`omp` 19.5.0 在 `w1:p1` 启动，`pi-bolt` 在 `w2:p1` 启动。两次重新打开都只调用了 `pane get` 与 `workspace focus`，未重复发送启动命令。Herdr 最初将 `omp` 的状态报告为 `unknown`，再次查询时两者均为 `idle`。自动化测试还覆盖同目录下两个 Agent 的定向选择。

## 2026-12-17 v1.5.0 项目列表与启动偏好

在 Windows 11、Node 26.15.0 和 Herdr 0.9.5 下使用两个独立的测试会话操作真实 TUI。输入 `hsl` 命中 `herdr-space-launcher`，Ctrl+T 置顶，Ctrl+E 选仅终端并打开，确认创建工作区且没有 Agent。F1 显示帮助，F2 可切换界面语言、默认 Agent、名称排序和状态显示。F5 可以刷新列表。

`order-system` 启动 pi-bolt 后显示 Idle。`alpha-web` 选择 Claude Code 时，测试会话 PATH 里的第一个 `claude.exe` 返回 `error: CommandNotFound`，这次失败没有更新 `lastOpenedAt`。仅在测试 Pane 调整 PATH，使用可执行的 Claude Code 2.1.123 重新打开，Herdr 报告 `claude` 和 `blocked`，停在目录信任提示。未确认授权。此时显示两个运行中的 Agent，置顶项目在首行，其他项目按最近成功打开的时间排序。

Codex 和 Gemini CLI 通过模拟 Herdr 调用验证。资源管理器和剪贴板的快捷键通过注入替身验证目标路径。见 `test/agents.test.js`、`test/efficiency.test.js` 和 `test/list.test.js`。

## v1.1.0 初始验收

2026-12-16 在 Windows 11 build 26300、PowerShell 7.6.9、Node 26.15.0、Herdr TUI 0.9.5 客户端和服务端上执行。使用独立命名会话运行项目，通过另一测试会话附加真实 TUI，发送键盘输入并读取界面。快捷键仅在测试配置中加载。系统目录选择器由 Windows UI Automation 操作。

## 三个非 Git 空目录

| 路径 | 操作与观测 | 结果 |
| --- | --- | --- |
| `D:\workspace\order-system` | 在已有 `w2` 收藏，重复收藏没有新增记录。在 `w2:p1` 启动 `pi-bolt`，再次打开仍为原 Pane。退出 Agent 后重新打开，在原 Pane 重启。 | 通过 |
| `D:\workspace\admin-web` | 系统对话框选择目录后加入列表。首次打开创建 `w3:p1`，再次打开复用。按目录重新匹配也找到同一 Workspace。 | 通过 |
| `D:\workspace\agent-tools` | Ctrl+P 输入路径后首次创建 `w5:p1`。关闭 Workspace 后重开得到 `w6:p1`。再次关闭并从真实弹窗筛选、回车，创建 `w7:p1`，焦点、cwd 与 Agent 均正确。 | 通过 |

重启命名测试会话后登记仍在。通过 `pane list` 观察到三个项目分别位于正确的根目录，均报告 `agent` 为 `pi-bolt`。Herdr 自身可能恢复已有 Agent，另行测试了主动退出 Agent 后由插件重启的情形。

## 界面与异常

| 场景 | 验证结果 |
| --- | --- |
| 快捷键 | `herdr config check` 校验示例通过。Ctrl+B 后按 F 显示 3/3 列表，输入 `admin` 得到 1/3，Enter 切换到 `admin-web`。Ctrl+B 后按 A 触发 `bookmark`，日志成功，文件中恢复 `order-system` 登记。未从终端画面捕获到收藏通知文字。 |
| 删除 | 发送 Del 对应转义序列后出现确认页，Enter 后 3/3 变为 2/2。`w2:p1` 仍报告 `pi-bolt`，目录仍存在。 |
| 选择器取消 | Ctrl+A 打开真实系统选择器，取消返回列表。单独对比取消前后文件 SHA-256 一致。 |
| 非空输入 | 在测试 Pane 中预先输入 `Write-Output pending-input` 并保留未提交状态。插件拒绝启动，末行文本原样保留。 |
| 缺少命令 | 仅在测试 Pane 临时缩小 PATH。中文 PowerShell 输出“不会被识别”时曾被归为一般退出，修复后复测能提示找不到 `pi-bolt`。恢复 PATH 后在 `w4:p1` 启动成功。 |
| 菜单限制 | 0.9.5 无左上角右键菜单扩展点，使用选中 Workspace 后触发收藏动作的流程。见 [API 调查](API.md)。 |

## 本机耗时样本

| 操作 | 观测值 |
| --- | --- |
| 快捷键发送至读取到 3/3 列表，含外层 CLI | 377 ms |
| 复用正在运行的项目，核心打开函数 | order-system 102 ms，admin-web 126 ms，agent-tools 194 ms |
| 首次创建并确认 Agent，核心打开函数 | admin-web 2.46 s，agent-tools 3.57 s |
| 退出后在原 Pane 重启 | order-system 1.56 s |
| 删除后重建，核心打开函数 | agent-tools 3.35 s |
| 再次删除后从弹窗按 Enter 至 `pane list` 报告 Agent，含 CLI 和轮询 | agent-tools 2.26 s |

以上为本机少量样本。核心函数耗时不含打开列表、人工选择和界面渲染。各项测量起止点不同，不能直接相加作为稳定性能保证。

## 自动测试和收尾

Windows 下运行 `npm test`，10 项通过，0 项失败，0 项跳过。测试使用临时目录和模拟的 Herdr 响应，覆盖路径、关键词、跨来源去重、移除、损坏配置保护、锁冲突、失效目录、缓存命中、重新绑定、通信失败、启动失败和其他 Agent 占用。实机测试独立于自动测试。

验收后停止并删除两个测试会话，保留默认会话、已链接的插件、三个目录和登记。清空这三条记录指向已删除会话的绑定，首次在日常会话打开时重新匹配或创建。本轮隔离测试未向用户的 Herdr 主配置写入快捷键。

## 2026-12-17 默认会话快捷键验证

备份 Windows 日常使用的 `%APPDATA%\herdr\config.toml` 后，追加 `examples/keys.toml` 中的两条 `plugin_action` 绑定。对比备份确认原设置保留。`herdr config check` 通过，`herdr server reload-config` 返回 `applied`，诊断列表为空。全程未重启默认 Server。

通过临时 TUI 客户端附加到正在运行的 `default` 会话，发送 Ctrl+B 后按 F，读取到 `Workspace Launcher 3/3`、筛选栏和 `+ Add Project`。默认会话的 `open` 动作日志为 `succeeded`。随后关闭弹窗并清理临时客户端。Ctrl+B 后按 A 的收藏动作此前已在隔离会话验证，本轮没有在日常会话重复收藏。

## 2026-12-17 筛选和 Esc 回归验证

在独立 Herdr 会话中通过 TUI 复现了 `w` 命中三个项目共同父目录 `D:\workspace` 的问题。原先按一次 Esc 清空搜索约耗时 560 ms，再按一次关闭约耗时 563 ms。Node.js 解析单独 Esc 的实测等待时间约为 515 ms。

调整后，普通关键词只匹配项目名，输入 `w` 显示 `admin-web` 和 `1/3`。输入 `workspace/admin` 可以按路径筛选。实测 Ctrl+U 清空筛选、方向键选项和 Esc 取消路径输入正常。将转义序列等待时间设为 30 ms 后，列表按一次 Esc 即关闭，三次实测为 94、99、97 ms，含外层 CLI 发送和读取界面时间。`npm test` 共 11 项通过。

## 2026-12-17 v1.4.0 收藏名称和重命名

在独立 Herdr 0.9.5 会话中收藏名为 `main` 的工作区，再用 `workspace rename` 改名并重新按 Ctrl+B → A。对比项目记录确认只有 `name` 更新，原目录和绑定保留。按 Ctrl+B → F 打开列表，Ctrl+R、Ctrl+U 输入 `ICMS Portal` 后按 Enter，显示名立即更新，已打开的工作区保留原标签。输入 `portal` 筛选命中。关闭该工作区并从列表重新打开，新工作区 `w3` 的标签为 `ICMS Portal`，Pane 的 cwd 仍为临时目录下的 `demo\main`，Agent 为 `pi-bolt`。

## 2026-12-17 v1.3.0 快捷键设置

在独立 Herdr 0.9.5 会话中使用 `HERDR_CONFIG_PATH` 指向只有 `onboarding = false` 的测试文件。首次打开显示两组建议快捷键。按 Enter 后生成备份并热加载，关闭弹窗后 Ctrl+B → F 成功打开列表。按 F2 修改打开键，S 提示占用，改用 U 后保存成功。Ctrl+B → A 收藏当前目录，Ctrl+B → U 打开列表并显示收藏的目录。两项动作日志均为 `succeeded`。测试后移除独立会话和临时文件。

自动化测试覆盖跳过设置、已配置的快捷键、部分绑定、重复键、保留键、备份、并发修改保护和热加载失败时的文件回滚。

## 2026-12-17 v1.2.0 中英文界面

在独立配置和状态目录中启动 Herdr 0.9.5，通过 Ctrl+B → A 收藏一个项目。未创建 `settings.json` 时本机默认显示简体中文。依次切换 `en-US`、`zh-CN`、`auto`，每次用 Ctrl+B → F 重新打开，分别显示 `Filter projects`、`输入项目名筛选`、`输入项目名筛选`。逐次验证添加选项、移除确认、路径输入、无效路径提示和 Esc 返回，项目文件内容始终一致。未重启服务。

分别指定英文和中文运行 `npm test`，两轮均通过 14 项。覆盖语言回退、带 BOM 的设置文件、无效设置保留、翻译键和占位符一致性，以及新弹窗读取语言设置。
