# 通用版对话图片卡片可行性复查

> 下文记录开发前的检查。当前工作区已接入[共享图片和视频卡片](../agent/browser/card.tsx)，通过[受限媒体操作](../agent/src/media.ts)对接已有任务、素材库和画布。使用说明见[通用版 README](../agent/README.md)。浏览器模拟宿主的自动化验证与真实客户端验收分别记录。

**建议共用一套卡片，按客户端能力开放操作。** 用户在四张图里点第二张时，应能单独把它送入当前画布。需要涂抹区域时，沿用工作台里的局部重绘。客户端只接入普通 MCP 时，保留对话改图和本机浏览器工作台。[MCP Apps 协议概览](https://modelcontextprotocol.io/extensions/apps/overview)说明交互页面由客户端隔离承载，插件只能控制自己的卡片，无法借此改写客户端另外展示的附件区。

## 现在能用什么，补到哪一步合适

通用版 0.5.2 的[消息预览](../agent/ui/panel.js)只绘制图片和视频，[工作台](../agent/browser/main.tsx)已经复用 DSH 的素材库和画布。现有图片可以从「素材库」点开，选「重新生成」修改提示词，或选「在画布中编辑」，单选图片后点「局部重绘」。重绘需选用支持图像编辑的渠道。以下难度为根据当前代码所做的工程估计。

| 用户操作 | 难度 | 建议实现 |
| --- | --- | --- |
| 单张放大、切换同组图片 | 低 | 只改预览界面。下载另查客户端是否允许保存文件，例如 [Qoder 的下载能力](https://docs.qoder.com/zh/developers/app-plugins/protocol-and-host)有大小限制。 |
| 点某张图，送进已打开的画布 | 中 | 复用 [add_image_to_canvas](../agent/src/mcp.ts)。已在画布的图应聚焦原节点，未连接时给出打开工作台的操作提示。 |
| 修改提示词后重生，或拿原图当参考改图 | 中 | 分开标记两种操作。复用[请求构造](../src/client/conversation-regenerate.ts)和现有生成服务。明确点击后才提交，保留原图，卡片内显示新结果。 |
| 一键打开指定侧栏并进入局部重绘 | 取决于客户端 | [标准显示模式](https://apps.extensions.modelcontextprotocol.io/api/documents/Overview.html)没有指定宿主右栏的统一命令。优先复用已打开的画布，画笔和蒙版保留在画布里。 |
| 关闭客户端、切换项目后仍能找回每张图的多个版本 | 高 | DSH [对话版本记录](../src/client/conversation-image-revisions.ts)依赖页面本地存储。通用版需以项目和原始素材编号关联各版本，不能只依靠可能失效的预览页。 |

一次接入的范围是共用生成服务、工作台和卡片。保留[现有客户端显示提示](../agent/src/apps.ts)，用实际握手与加载结果决定界面。支持普通 MCP 的客户端未必能展示卡片。只声明支持 MCP Apps 的客户端，还需验证允许加载本机页面及回调工具。不能回调时仍应让用户拿到已生成的文件或素材编号。

## 哪些客户端值得先测

下表将官方能力与[项目已有实测](agent-compatibility.md)分开。新卡片按钮尚未验收。

| 客户端 | 官方依据 | 本项目的结论 |
| --- | --- | --- |
| Qoder 桌面端 | [宿主协议](https://docs.qoder.com/zh/developers/app-plugins/protocol-and-host)允许卡片调用同一服务的工具。页面直接调用时不自动携带聊天会话和目录。 | 0.6.13 已验证侧栏、选区改图、结果回填。要专测从旧卡片点第二张时，能否送达原对话、原项目。 |
| WorkBuddy AI 桌面端 | [连接器](https://open.workbuddy.cn/docs/connector)支持本机 stdio，[Buddy 应用](https://open.workbuddy.cn/docs/buddy-app)介绍了 MCP Apps。 | Windows 5.13.4 开发模式已用模拟渠道验证行内预览和右侧画布联动。办公模式、自动打开未连接的画布仍待验证。 |
| Pi | [官方明确跳过 MCP Apps 页面](https://docs.earendil.com/pi/latest/mcp)，支持 stdio。 | 1.12.0 已测工具发现和项目目录。按基础工具验收，终端内没有这套交互卡片。 |
| Qwen Code | [本地 MCP](https://qwenlm.github.io/qwen-code-docs/en/users/features/mcp/)可用。[官方仓库](https://github.com/QwenLM/qwen-code/blob/main/integrations/generated-ui/README.md)列出 Web Shell、Desktop 的 MCP Apps 渲染能力。 | 0.35.1 只做过连接检查。优先测 Web Shell 和 Desktop 能否加载本机页面、回调工具和保留画布，不能用终端工具列表判定。 |
| 千问个人版、千问办公 | [千问开放平台](https://open.qianwen.com/guide)面向生态接入。[千问办公](https://help.aliyun.com/zh/qwenwork/qw-connectors-1)支持本地 stdio，[企业侧栏](https://help.aliyun.com/zh/qwenwork/embedded-app-jsbridge-1)另有配置和接口。 | 个人版自定义本机服务未核实。办公版可先测基础工具，通用卡片、侧栏均未核实。 |
| 豆包应用插件 | [提审规则](https://open.doubao.com/apps-plugin/docs/release/package-and-submit)只接受远程 HTTP 或 SSE。 | 当前本地 stdio 包不能直接上架。远程服务涉及本机素材、密钥和数据流向，应单独评估。 |
| VS Code / Copilot | [1.148 发行说明](https://code.visualstudio.com/updates/v1_148/)明确支持将 MCP App 移入编辑区或智能体窗口副侧栏。 | 适合用来验证第三种客户端能否直接复用同一张卡片。本插件尚未实测。 |
| Claude Desktop、OpenClaw | [Claude](https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude)的侧栏按账户开放。[OpenClaw Control UI](https://docs.openclaw.ai/cli/mcp/apps)的 Apps 默认关闭，可展开至侧栏。 | 都有展示能力。仍需验证本机服务、卡片回调、授权和工作台联动。 |

## 最先要通过的检查

1. **逐张送入画布。** 现有[外层页面](../agent/ui/app.js)只保存单个顶层素材编号，在预览失效时提供恢复按钮。[结果列表](../agent/src/apps.ts)可能跳过失败项。用四张图中一张失败的例子，检查每张可见图片都绑定了正确素材，不能只靠显示顺序。
2. **先核对目标。** [画布投递](../agent/src/workbench.ts)需要已连接的画布。切换项目、会话或重连后，若无法确定目标，应引导用户在原对话打开画布。不要把卡片直接升级为可读写设置的[工作台页面](../agent/src/settings.ts)。
3. **区分重生与重绘。** [素材库](../src/client/gallery-view.tsx)已有修改提示词后重新生成的逻辑，[画布](../src/client/canvas/canvas-nodes.tsx)已有局部重绘入口。先复用两处交互，验证用户点击后只提交一次，重开旧消息、超时和刷新都不重复计费。

## 下一轮复查起点

本地分支 `feat/universal-agent`，产品代码基线 `a1c8ee7`。在这份构建上重跑了 [通用版测试](../agent/tests/)，26 项通过。DSH 的画布遮罩、擦除、对话素材投递、素材库到画布、图片结果、设置、工作台及输出参数等 10 个相关测试文件共 406 项通过。测试使用隔离数据，没有调用付费渠道。本次没有重新操作两个桌面客户端。

下一轮建议先用现有图片核对 Qoder、WorkBuddy 开发模式和办公模式下的素材库、打开画布、单张定位、禁用画布权限和跨项目切换。用模拟渠道验证重生、重绘、视频、重连和重复点击。保留普通 MCP 路径和原生 DSH 的回归测试。先记录可复现差异，再决定需要补的操作，不要为单个宿主复制整套界面。
