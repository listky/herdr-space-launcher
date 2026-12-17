# Phase 1 · Herdr TUI 0.9.5 接口验证

2026-12-16 在 Windows 11 build 26300、PowerShell 7.6.9、Node 26.15.0 上验证。`herdr status` 的客户端和服务端均为 0.9.5，协议 22。接口探测使用独立命名会话及临时插件。

| 能力 | 结果 |
| --- | --- |
| 左上角右键菜单 | **不支持扩展**。核对 `herdr api schema --json` 的 `PluginManifestAction`、`PluginActionContext`、`EventKind`，以及 [v0.9.5 菜单源码](https://github.com/herdrdev/herdr/blob/v0.9.5/src/client/shell/context_menu.rs)。没有 Workspace 右键事件或菜单注入点。`contexts = ["workspace"]` 只能声明动作上下文。替代方式是先选中项目，再用 `[[keys.command]]` 的 `type = "plugin_action"` 收藏。 |
| 目录 | 实测 `herdr plugin link <绝对目录>`、`herdr plugin action invoke <插件ID.动作ID>`。`HERDR_PLUGIN_CONTEXT_JSON` 给出 `workspace_id`、`focused_pane_id`、`workspace_cwd`、`focused_pane_cwd`。在 order-system 两个路径均为 `D:\workspace\order-system`。依据 [context.rs](https://github.com/herdrdev/herdr/blob/v0.9.5/src/app/api/plugins/context.rs)，workspace_cwd 优先采用焦点 Pane 当前目录。普通 Workspace 无不可变根目录字段。收藏前请让焦点 Pane 位于项目根。 |
| 弹窗 | `[[panes]]` 指定 `placement = "popup"`，调用 `herdr plugin pane open --plugin <ID> --entrypoint <入口>` 返回 ok，实测 Node 收到 TTY 和底层焦点上下文。CLI 的 `--placement` 枚举不含 popup，须用清单。`herdr notification show <标题> --body <正文> --sound none` 可提示，无前台客户端时返回 `shown:false`。 |
| 创建、复用 | `herdr workspace create --cwd <绝对路径> --label <名称> --focus` 返回 `result.workspace.workspace_id` 和 `result.root_pane.pane_id`。实测 `workspace focus <ID>`、`workspace get <ID>`、`pane get <ID>`、`pane list [--workspace <ID>]`。失效 ID 分别报 `workspace_not_found`、`pane_not_found`。 |
| Agent | `agent start --kind` 没有 pi-bolt。实测 `herdr pane run w1:p1 pi-bolt` 成功只返回退出码 0。之后 `pane get w1:p1` 的 `agent` 为 `pi-bolt`、状态为 idle，退出后 agent 字段消失。`pane process-info --pane <ID>` 在 Windows 运行 Agent 时也可能只给出 pwsh.exe。不能据此单独判活。`pane read <ID> --lines 4` 可验证默认 PowerShell 提示符。 |
| 选择器 | `pwsh -NoProfile -STA` 实测可加载 `System.Windows.Forms`、构造并释放 `FolderBrowserDialog`，`AutoUpgradeEnabled` 为 True。使用独立系统对话框。 |

参考 [Herdr TUI Plugins](https://herdr.dev/tui/docs/plugins/)、本机 `herdr --skill`、`herdr workspace`、`herdr pane`、`herdr agent` 和 [v0.9.5 源码](https://github.com/herdrdev/herdr/tree/v0.9.5)。通过 `HERDR_BIN_PATH` 及继承的 `HERDR_SOCKET_PATH` 调用当前会话。插件状态写在 `HERDR_PLUGIN_STATE_DIR`。
