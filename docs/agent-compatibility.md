# 通用版在各智能体中的保存目录与画布联动

2027-01-01 核对，适用通用版 0.4.4。**当前只有 Qoder 桌面端通过本项目的对话与侧边画布联动实测。** Codex CLI、Pi、Qwen Code 和 Gemini CLI 做了双项目隔离测试，验证范围见下表。其余行记录官方文档或客户端源码提供的能力。「待验证」表示公开依据不足或实际行为有待确认。

## 用户切换项目时会发生什么

- 现版[安装器](../agent/src/setup.ts)把选定的绝对路径写进 `--workspace`。[服务](../agent/src/workbench.ts)按这个路径隔离画布和素材库，一个进程绑定一个项目。[文件存储配置](../agent/src/preferences.ts)目前只接受项目内的相对目录，默认 `image-gen`。切换聊天不会自动换存档。
- 表中的**启动时**表示启动服务时能传入项目路径。**每次调用**表示宿主可能随本次请求给出路径。**目录列表**可能有多个条目，无法直接判断当前对话选中了哪个。MCP 从 2026-07-28 起[弃用 Roots](https://modelcontextprotocol.io/specification/2026-07-28/client/roots)，新功能不宜依赖它。
- [内嵌模式](../agent/src/apps.ts)需要客户端声明 MCP Apps，允许加载本机页面并能回调工具。仅有交互卡片的证据时，侧栏常驻和选区回传仍需验证。普通本机 MCP 客户端可尝试对话工具和浏览器工作台。远程运行的服务所见路径可能在另一台机器上。

## 国内客户端

| 产品及官方依据 | 本地 stdio 与项目目录 | 同窗画布 |
| --- | --- | --- |
| [Qoder 桌面端](https://docs.qoder.com/zh/developers/app-plugins/protocol-and-host) | 本地可用。聊天 SDK 的工具调用可带 `cwd` 和工作区范围，直接从应用页面调用时可能缺失。插件目前[只读取会话 ID](../agent/src/mcp.ts)。 | 0.6.13 本机验证侧栏、选区改图、结果入画布和视频回看。视频采用本地测试渲染。自动换项目未验证。 |
| [Qoder CLI](https://docs.qoder.com/zh/cli/mcp-reference) | 支持。可用项目内 `.qoder/settings.local.json` 和启动参数，`cwd` 指子进程工作目录。 | 终端内嵌待验证。 |
| [WorkBuddy 办公桌面端](https://www.codebuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/MCP-Guide) | 支持本地命令。项目级 `.workbuddy/mcp.json` 可分别绑定目录。每次调用是否传目录待验证。 | [更新日志](https://www.workbuddy.cn/docs/workbuddy/Changelog)提到 MCP App WebView。普通用户导入的本地应用能否常驻侧栏待验证。 |
| [WorkBuddy Code IDE 5.0+](https://www.workbuddy.cn/docs/ide/User-guide/MCP) | 支持。启动时 `args` 可用 `${workspaceFolder}`。有工作区且未设 `cwd` 时默认用工作区根目录。 | 本地 MCP App 侧栏待验证。 |
| [CodeBuddy Code](https://www.workbuddy.cn/docs/cli/mcp) | 支持。可在项目的 `.mcp.json` 显式传目录。 | [Web UI](https://www.workbuddy.cn/docs/cli/mcp-apps)有第三方 MCP Apps 交互组件，常驻侧栏待验证。 |
| [千问个人版](https://www.qianwen.com/) | 未确认个人版提供用户自定义本机 stdio 入口或当前目录。 | 待验证。 |
| [千问办公 QwenWork](https://help.aliyun.com/zh/qwenwork/qw-connectors-1) | 桌面连接器支持本机 STDIO。可显式传目录，每次调用的目录待验证。 | [旗舰版企业侧栏](https://help.aliyun.com/zh/qwenwork/embedded-app-jsbridge-1)需管理员配置网页和专有桥接，通用 MCP Apps 侧栏待验证。 |
| [Qwen Code](https://qwenlm.github.io/qwen-code-docs/en/users/features/mcp/) | 支持项目配置与启动 `cwd`。[源码](https://github.com/QwenLM/qwen-code/blob/main/packages/core/src/tools/mcp-roots.ts)提供目录列表及变更通知。 | 本机连接检查声明 MCP Apps。[Web Shell](https://github.com/QwenLM/qwen-code/blob/main/integrations/generated-ui/README.md)有渲染能力。终端显示、侧栏常驻、画布联动均待实测。 |
| [豆包应用插件](https://open.doubao.com/apps-plugin/docs/release/package-and-submit) | 官方插件渠道只接受远程 HTTP 或 SSE，现有本地包无法直接接入。 | 即使能显示远程交互页面，也无法据此访问本机创作目录。 |
| [TRAE IDE](https://docs.trae.cn/ide_add-mcp-servers) | 支持项目内 `.trae/mcp.json`。启动时可在 `args` 传 `${workspaceFolder}`。 | 侧栏联动待验证。 |

## 其他常用客户端

| 产品及官方依据 | 本地 stdio 与项目目录 | 同窗画布 |
| --- | --- | --- |
| [Pi coding agent](https://docs.earendil.com/pi/latest/mcp) | 支持。受信任项目的 `.pi/mcp.json` 生效，启动时相对 `cwd` 基于会话目录解析。 | 官方明确跳过 MCP Apps 页面。按基础工具与浏览器工作台验收。 |
| [VS Code / Copilot](https://code.visualstudio.com/docs/agents/reference/mcp-configuration) | 支持。原 Local 模式可用 `${workspaceFolder}`。新版原生 Copilot 项目配置可用 `.mcp.json`，须按[实际运行模式](https://code.visualstudio.com/api/extension-guides/ai/mcp)核对目录。 | [1.148](https://code.visualstudio.com/updates/v1_148/) 可将 MCP App 移至编辑区或智能体窗口副侧栏。联动待验证。 |
| [Cursor 系列 Agents Window](https://cursor.com/docs/context/mcp) | [现行文档](https://docs.grok.com/build/agents-window/mcp)支持 stdio，`${workspaceFolder}` 取包含 `.cursor/mcp.json` 的项目根目录。 | 该窗口支持 MCP Apps，旧版 Cursor 和本地侧栏行为待验证。 |
| [Claude Code](https://code.claude.com/docs/en/mcp) | 支持。启动本地服务时注入 `CLAUDE_PROJECT_DIR`，可识别启动项目。 | 终端的常驻画布待验证。 |
| [Claude Desktop](https://modelcontextprotocol.io/docs/develop/connect-local-servers) | 支持本地服务。当前聊天的工作目录待验证。 | [交互连接器侧栏](https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude)按账户逐步开放，自定义本地服务待验证。 |
| [Codex](https://developers.openai.com/codex/mcp) | 支持。可信项目可用 `.codex/config.toml`，`cwd` 指启动目录。 | 需按客户端验收，不能从 CLI 推断桌面侧栏行为。 |
| [ChatGPT 桌面本地插件](https://developers.openai.com/plugins/deploy/desktop-only) | 本地会话支持按插件规范打包的 stdio 服务。插件安装目录与用户项目可能不同。 | [会话侧栏入口](https://developers.openai.com/plugins/build/extensions)有官方协议，需另验打包与联动。 |
| [Gemini CLI](https://geminicli.com/docs/tools/mcp-server/) | 支持启动 `cwd` 和[项目设置](https://geminicli.com/docs/reference/configuration/)。[源码](https://github.com/google-gemini/gemini-cli/blob/main/packages/core/src/tools/mcp-client.ts)提供目录列表及变更通知。 | 终端内嵌待验证。 |
| [OpenClaw](https://docs.openclaw.ai/cli/mcp/transports) | 支持 stdio 和 `cwd`。需核对服务和用户是否在同一台机器上。 | [Control UI](https://docs.openclaw.ai/cli/mcp/apps)能展开至聊天旁，默认关闭，需验证本机页面能否加载。 |

## 本机隔离测试

在 Windows 上用临时配置给同一份通用版传 `--workspace .`。点号在服务启动时解析为进程当前目录。默认安装器仍写入固定绝对路径。下列检查未调用模型或生成服务，未改个人客户端配置。

| 客户端与入口 | 两个项目 alpha、beta 的实测结果 | 尚未验证 |
| --- | --- | --- |
| Codex CLI 0.180.0-alpha.5.1，独立 app-server | 同一 app-server 分别执行两次 `thread/start`，各自发现 17 个工具。通过客户端调用 `status`，分别返回正确目录和 `browser` 模式。 | 桌面端侧栏、同一会话中途切目录 |
| Pi 1.12.0，`pi mcp list` | 两边均连接成功并发现 17 个工具。两次 `roots/list` 分别只返回对应项目。探针调用 `status` 返回各自目录和 `browser` 模式。 | 终端图片展示、真实对话生成 |
| Qwen Code 0.35.1，`qwen mcp list` | 两边均连接成功。客户端声明 MCP Apps，探针收到 20 个工具和各自目录，含工作台入口。另测 `--ui browser` 后返回 17 个基础工具。 | 实际聊天能否显示页面、侧栏和选区回传 |
| Gemini CLI 0.58.0，`gemini mcp list` | 两边均连接成功。进程分别在正确目录启动，探针收到 17 个工具。 | 实际聊天中的 `status`、图片和面板展示 |

探针指临时的本地 stdio 转发脚本。在客户端握手后，脚本可额外发起工具列表或状态查询，核对插件选择了哪种模式。Qwen Code 和 Gemini CLI 在 `mcp list` 时使用专门的连接检查客户端。实际对话的能力声明可能不同。以上结果只覆盖分项目启动，不能推断已打开的工作台会自动跟随目录变化。

## 通用版设计建议

1. 在设置中显示实际图片和视频路径，允许用户指定成品导出目录。仅更改导出路径时，保留原有画布和素材库。另选创作项目时再切换存档。
2. 同一份服务优先使用明确绑定的项目。能在启动时展开工作区变量的客户端，可将目录作为 `--workspace` 传入。只提供项目级配置的客户端，可在各项目分别指定。缺目录、多目录或与现有绑定冲突时保留原绑定，显示实际位置，避免猜测。
3. 将图片、视频的导出目录与可读取的项目范围分开。用户指定导出位置不应同时授权智能体读取整个目录。对话发起和画布发起的生成应使用同一保存规则，慢任务按提交时的项目和路径保存。

## 新增功能时怎样验证

| 场景 | 最小检查 |
| --- | --- |
| 只有工具 | 从普通 MCP 客户端检查工具和结果路径，确认无内嵌页面也能完成操作。 |
| 可以内嵌页面 | 分别从对话和面板操作。验证选区、结果回填和重连，另测声明支持但加载失败时的浏览器回退。 |
| 多项目 | 用两个不同目录分别启动、同时打开并切换。检查历史记录隔离，确认后台任务完成后仍落在原项目。 |
| 保存位置 | 改目录后检查图片、视频的实际位置和旧素材可用性。关闭导出后检查是否仍可从素材库访问。 |
| 原生 DSH | 核对原有工作区绑定、设置、凭证和保存逻辑不受影响。 |
