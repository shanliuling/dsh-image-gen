# dsh-image-gen 的代码结构

这个仓库构建两个安装包。DSH 用户装根目录的 `dsh-image-gen`。Qoder、WorkBuddy 等本机 MCP 客户端共用 `agent/` 的 `dsh-image-gen-agent`。后者在构建时引入根目录源码，运行时不需要启动 DSH。两个包分别保存配置、登录状态和素材。

## 用户点一次生成，代码怎么走

```mermaid
flowchart TD
    D[DSH 宿主] --> P[src/index.ts 注册工具和路由]
    D --> C[src/client/index.tsx 注册界面]
    Q[Qoder / WorkBuddy / 普通 MCP] --> M[agent/src/mcp.ts]
    M --> T[tools.ts 选择渠道]
    T --> N[native-tools.ts 转换参数]
    N --> H[workbench.ts 提供宿主服务]
    H --> P
    T --> L[旧 CLI 渠道 images.ts / videos.ts]
    L --> E[engine.ts 导入服务商适配器]
    P --> G[图片 / 视频 / 订阅生成逻辑]
    E --> G
    M --> A[apps.ts 检测客户端能力]
    A --> I[内嵌工作台]
    A --> B[浏览器工作台]
    I --> W[agent/browser/main.tsx]
    B --> W
    W --> UI[共享设置、素材库、画布和视频工作台]
    C --> UI
    UI --> R[Studio 和素材路由]
    R --> G
```

**以「生成一张图，再把它放回画布」为例**，智能体通过 MCP 调用 `generate_image`。通用版先确定项目和渠道，给原生工具提供当前项目的配置、凭据服务、附件和任务管理。图片成功后，附件和素材记录保存在本机，自动保存开关决定是否另写导出文件。当前画布仍获授权时会收到一份投递。切换画布后，可以用原 `assetId` 调用 `add_image_to_canvas`，无需再次请求模型。

**在素材库点「重新生成」**走共享界面的 Studio 请求。通用版核对用户确认的渠道、模型和尺寸配置，再向 Studio 提交。桌面客户端能内嵌时显示面板，普通 MCP 通过浏览器打开同一个工作台。

## 改一个功能该看哪些文件

| 职责 | 关键文件 | 维护边界 |
| --- | --- | --- |
| 原生安装与加载 | `package.json`、`cordis.patch.yml`、`tsdown.config.ts` | 根包输出 `lib/index.js`、`lib/client.js`，由 DSH 加载 |
| DSH 工具和服务 | `src/index.ts`、`src/shared.ts`、`src/config.ts` | 工具注册、路由、公共类型、选项与模型选择 |
| 模型接口 | `src/google.ts`、`src/openai-compatible.ts`、`src/seedream.ts`、`src/dashscope.ts`、`src/comfyui.ts` | 各端共用生成、编辑和服务商协议 |
| 订阅和凭据 | `src/subscription/`、`src/credentials.ts`、`agent/src/accounts.ts`、`agent/src/vault.ts` | 共享订阅流程。原生凭据由 DSH 提供，通用版有独立加密存储 |
| 视频 | `src/video-sources.ts`、`src/video-tools.ts`、`src/video-studio-route.ts`、`src/video-store.ts` | 渠道、提交、查询、历史及媒体读取 |
| 共享界面 | `src/client/index.tsx`、`gallery-view.tsx`、`studio-view.tsx`、`video-studio.tsx` | 设置卡、素材、图像和视频工作台。后几个文件也在 `src/client/` 下 |
| 画布 | `src/client/canvas/`、`src/client/tl/`、`src/canvas-*.ts` | 编辑器、选区上报、投递、草稿及 AI 操作 |
| 素材和文件 | `src/gallery-store.ts`、`src/gallery-route.ts`、`src/client/gallery-store.ts`、`src/workspace-save.ts` | 服务端记录、浏览器缓存、收藏与工作区文件分开处理 |
| 通用版安装与协议 | `agent/src/cli.ts`、`setup.ts`、`mcp.ts`、`apps.ts`、`panels.ts` | 连接器安装、工具发现、客户端能力判断、面板配对与降级 |
| 通用版宿主 | `agent/src/workbench.ts`、`settings.ts`、`project.ts`、`workspaces.ts`、`storage.ts` | 提供原生插件需要的服务，管理本机 HTTP、项目、导出路径与会话 |
| 通用版前端 | `agent/browser/`、`agent/ui/`、`agent/build.mjs` | 外壳、启动页、浏览器和 MCP Apps 的连接。构建结果在 `agent/dist/` |
| 旧版兼容 | `agent/src/channels.ts`、`images.ts`、`videos.ts`、`engine.ts` | 老配置和参数转换仍有单独路径，底层服务商适配器来自 `src/` |
| 验证 | `tests/`、`agent/tests/` | 原生包、通用包、安装后运行及可选浏览器场景分别验证 |

## 数据和授权边界

- 通用版的本机目录为 `~/.dsh-image-gen-agent/`。`workbench.json` 保存工作台选项，`config.json` 兼容旧 CLI，`storage.json` 保存目录选择。请勿把配置目录放进安装包或反馈附件。
- 画布、素材和收藏按项目路径分开。自定义导出目录仅决定文件保存位置，不能借此读取该目录中的其他文件。更换项目不会切换系统用户的服务商账号。
- 画布授权开关按项目保存。客户端提供会话标识时，画布读写按会话校验。同一 MCP 连接没有可用会话标识时，`status.workbench.scope` 为 `connection`，不能保证对话之间隔离。
- `gallery:…` 标识一条素材记录，导出路径可能由多个版本共用。`view.id` 仅用于临时显示。`taskId` 用于查询已有视频任务。

## Standards

按 `CONTRIBUTING.md` 和 `SECURITY.md` 检查，未发现原生插件明确违反已记载的规范。原生图片读取沿用其路由。通用版已配对的结果页另有受限的媒体 GET 入口，只返回该结果的附件。此次处理的六类实现问题包括兼容渠道空模型、单项凭据失败、异常退出残留锁、同文件多版本、删除导出文件的范围和视频列表刷新。

仍有两处维护成本。旧 CLI 与工作台分别选择视频渠道，新增协议时需检查两条路径。原生设置、画布和素材库的入口文件较大，后续可按设置表单、画布同步和素材操作逐步拆分。本轮保留现有入口。

## Spec

对照安装指南、通用版 README 和交测清单，重点修正了重新授权后继续读取旧选区、查询旧视频时投递到新页面、同名渠道自动选择、多档尺寸重生降档、异常退出后写锁未释放五项偏差。另补充了菜单延迟传入会话信息时的项目绑定，以及同项目多个会话的草稿隔离。

规范审查涉及六类运行问题，优先避免凭据或写锁异常拖累其他操作。规格审查涉及五项主要偏差，优先避免选错素材或向错误渠道发起付费请求。两组有重叠。实际客户端效果尚待按[交测清单](agent-test-handoff.md)验证。
