# 通用版在各智能体中的保存目录与画布联动

**Qoder 桌面端和 WorkBuddy AI 桌面端均已实测左侧对话、右侧画布。** 2027-01-01 的本机测试分别使用通用版 0.4.4 和 0.5.1。Codex CLI、Pi、Qwen Code 和 Gemini CLI 做了双项目隔离测试，验证范围见下表。其余行记录官方文档或客户端源码提供的能力。「待验证」表示公开依据不足或实际行为有待确认。对话图片上的重生、重绘等按钮另见[可行性复查](agent-result-card-review.md)。

## 用户切换项目时会发生什么

- [安装器](../agent/src/setup.ts)把选定的绝对路径写进 `--workspace`。0.5.2 起，WorkBuddy AI 桌面端安装时可省略此参数，使用默认项目 `~/dsh-image-gen-agent`。0.5.0 起可在[文件存储](../agent/README.md#保存位置)里选择固定导出目录或跟随工作区。[工作区识别](../agent/src/workspaces.ts)按会话或连接选择项目，[工作台](../agent/src/workbench.ts)按项目隔离存档。已打开的画布保留在原项目。
- 表中的**启动时**表示启动服务时能传入项目路径。**每次调用**表示宿主可能随本次请求给出路径。**目录列表**可能有多个条目，无法直接判断当前对话选中了哪个。MCP 从 2026-07-28 起[弃用 Roots](https://modelcontextprotocol.io/specification/2026-07-28/client/roots)，新功能不宜依赖它。
- [内嵌模式](../agent/src/apps.ts)需要客户端声明 MCP Apps，允许加载本机页面并能回调工具。仅有交互卡片的证据时，侧栏常驻和选区回传仍需验证。普通本机 MCP 客户端可尝试对话工具和浏览器工作台。远程运行的服务所见路径可能在另一台机器上。

## 国内客户端

| 产品及官方依据 | 本地 stdio 与项目目录 | 同窗画布 |
| --- | --- | --- |
| [Qoder 桌面端](https://docs.qoder.com/zh/developers/app-plugins/protocol-and-host) | 本地可用。插件会读取[会话 ID](../agent/src/mcp.ts)，跟随模式下结合[工作区范围和执行目录](../agent/src/workspaces.ts)识别项目。页面直接调用工具时可能缺少这些信息。 | 0.6.13 本机验证侧栏、选区改图、结果入画布和视频回看。视频采用本地测试渲染。自动换项目未验证。 |
| [Qoder CLI](https://docs.qoder.com/zh/cli/mcp-reference) | 支持。可用项目内 `.qoder/settings.local.json` 和启动参数，`cwd` 指子进程工作目录。 | 终端内嵌待验证。 |
| [WorkBuddy AI 桌面端](https://www.codebuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/MCP-Guide) | Windows 5.13.4 自定义连接器使用 `~/.workbuddy-ai/mcp.json`，详见[安装指南](../INSTALL.md#接入当前项目)。 | 在「开发」模式的本地项目验证右侧画布、选区改图、结果回填和消息内图片、视频播放。使用本机模拟渠道。[实测细节](#workbuddy-ai-桌面端实测) |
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

在 Windows 上用临时配置给同一份通用版传 `--workspace .`。点号在服务启动时解析为进程当前目录。以下仅验证这种启动方式，未调用模型或生成服务，未改个人客户端配置。

| 客户端与入口 | 两个项目 alpha、beta 的实测结果 | 尚未验证 |
| --- | --- | --- |
| Codex CLI 0.180.0-alpha.5.1，独立 app-server | 同一 app-server 分别执行两次 `thread/start`，各自发现 17 个工具。通过客户端调用 `status`，分别返回正确目录和 `browser` 模式。 | 桌面端侧栏、同一会话中途切目录 |
| Pi 1.12.0，`pi mcp list` | 两边均连接成功并发现 17 个工具。两次 `roots/list` 分别只返回对应项目。探针调用 `status` 返回各自目录和 `browser` 模式。 | 终端图片展示、真实对话生成 |
| Qwen Code 0.35.1，`qwen mcp list` | 两边均连接成功。客户端声明 MCP Apps，探针收到 20 个工具和各自目录，含工作台入口。另测 `--ui browser` 后返回 17 个基础工具。 | 实际聊天能否显示页面、侧栏和选区回传 |
| Gemini CLI 0.58.0，`gemini mcp list` | 两边均连接成功。进程分别在正确目录启动，探针收到 17 个工具。 | 实际聊天中的 `status`、图片和面板展示 |

探针指临时的本地 stdio 转发脚本。在客户端握手后，脚本可额外发起工具列表或状态查询，核对插件选择了哪种模式。Qwen Code 和 Gemini CLI 在 `mcp list` 时使用专门的连接检查客户端。实际对话的能力声明可能不同。以上结果只覆盖分项目启动，不能推断已打开的工作台会自动跟随目录变化。

## WorkBuddy AI 桌面端实测

在 Delta 项目中只配置 `.workbuddy/mcp.json` 时，新任务未找到插件。通过「自定义连接器」保存后，用户确认首次信任并启用，「我的 MCP」显示 20 个工具。开发模式下用 `--workspace .` 启动，聊天中的 `status` 返回 Delta。切换固定目录和跟随工作区都能保存。新任务在该项目中重新打开后可以看到原来的分镜。

0.5.2 新增 `setup --host workbuddy-desktop --apply`，写入用户级配置。默认不传 `--workspace`，工作台沿用通用版默认项目。只在用户明确指定项目时绑定绝对路径。隔离测试覆盖写入、启用状态保留、从配置启动 MCP、恢复备份和移除。使用 WorkBuddy 自带的 Node 22.23.4 并将内置 CLI 的 `CODEBUDDY_CONFIG_DIR` 指向该测试配置所在目录，`mcp list` 报告 Connected。此次没有替用户写入真实桌面配置，首次信任和客户端刷新仍需在实际桌面端确认。

通用版 0.5.1 为工作台和设置声明 `_meta.workbuddy.ui.launchSurface = "panel"`，为生成结果声明 `"inline"`。它们共用 MCP Apps 资源。5.13.4 的行内页面发送同源请求时可能省略 Origin，插件仅在面板协议中允许浏览器明确标记为 `Sec-Fetch-Site: same-origin` 的此类请求，仍需一次性配对。该客户端会把每次选区提示追加到输入框，故直接通过 `canvas_state` 读取选区。

实测包含分镜草稿、图片生成、按素材编号和手动选区改图、视频提交与查询、消息内播放 5 秒 MP4，以及新素材进入右侧画布。使用预制测试图和短片验证链路，未验证云端模型质量和计费。首次打开时，画布可能在本轮回复结束后才加载。服务重连后旧标签可能失效或重复，建议关掉旧标签，在同一项目新建任务再打开。办公模式、不同桌面项目间自动切换仍待验证。

WorkBuddy AI 5.13.4（Windows）内置的 CLI 2.185.0 读取了隔离的用户级配置。`mcp list` 报告 Connected，客户端请求 17 个工具，未声明 Roots 或 MCP Apps。使用 `--workspace .` 分别从 Alpha 和 Gamma 启动，探针调用 `status` 得到两个项目各自的目录。传固定的 Alpha 绝对路径，从 Gamma 启动仍绑定 Alpha。通过探针调用生图、改图和视频任务，模拟渠道的测试文件分别写入对应项目。此项验证连接和文件路径，不代表桌面聊天中的操作或视频播放效果。

## 0.5.0 起的工作区选择规则

0.5.0 在本机 Codex CLI 0.180.0-alpha.5.1 的独立 app-server 上又测了一次。将安装参数固定在第三个目录 Fixed，开启跟随模式，分别从 Alpha 和 Beta 两个临时项目通过 `mcpServer/tool/call` 调用 `status`。两边都返回了各自的图片和视频路径，来源为客户端启动目录。此项没有调用模型或验证桌面侧栏。

1. 固定目录只改变导出位置，沿用安装时绑定的存档。跟随模式下，对话有明确项目时使用该项目，Qoder 的用户级对话使用备用目录。切换后回到目标对话重新打开工作台，避免旧页面覆盖新项目。
2. 客户端声明支持 Roots 时，通用版检查唯一的本机目录，也处理目录变更通知。多目录、空列表、远程或无效路径进入备用模式。没有 Roots 时，可使用 Claude 提供的项目环境变量、Codex MCP 客户端的启动目录或明确指定的 `--workspace`。其他客户端不会把任意进程的当前目录当作项目。
3. 只支持启动绑定的客户端可通过工作区变量或项目级配置传入目录。固定的 `--workspace` 只能识别启动项目。成品目录不扩大参考图读取范围，视频任务保留提交时的目标路径。

## 新增功能时怎样验证

| 场景 | 最小检查 |
| --- | --- |
| 只有工具 | 从普通 MCP 客户端检查工具和结果路径，确认无内嵌页面也能完成操作。 |
| 可以内嵌页面 | 分别从对话和面板操作。验证选区、结果回填和重连，另测声明支持但加载失败时的浏览器回退。 |
| 多项目 | 用两个不同目录分别启动、同时打开并切换。检查历史记录隔离，确认后台任务完成后仍落在原项目。 |
| 保存位置 | 改目录后检查图片、视频的实际位置和旧素材可用性。关闭导出后检查是否仍可从素材库访问。 |
| 原生 DSH | 核对原有工作区绑定、设置、凭证和保存逻辑不受影响。 |
