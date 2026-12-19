# DSH 视频生成插件交互调研

2026-12-19 · 面向 dsh-image-gen 的对话、素材库和视频工作台

**最值得做的是让用户选中一镜，带着素材和修改范围去对话，确认后只生成这一镜。** 对从图片开始的人，在图片预览里提供「让这张图动起来」。从成片开始的人，可以在两镜交界处比较画面、选帧续拍。这两条路径可以共用同一个首帧选择器。

## 样本怎么选

[DSH 的插件索引指南](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/plugin-market.zh.md)说明，用户自行添加索引源。本次没找到覆盖这些索引的统一安装榜。按 GitHub 的 `topic:dsh-plugin video`、`dsh 视频`、`dsh-video-gen` 等交叉查找公开仓库，核对是否能在 DSH 发起视频生成。仅做视频理解、转码或剪辑的项目未纳入。选择与当前交互有关的六个样本，星标为采样时的整仓关注度，无法推算视频功能的安装量。

依据为作者公开文档、界面示例链接和部分源码。未安装第三方插件，未实测生成质量、成功率或费用。下表最后一列是对本项目的建议。

| 类别 | 仓库与星标 | 项目已有做法 | 我们可以怎么用 |
| --- | --- | --- | --- |
| 综合创作 | [DeepSeek Design](https://github.com/Devin-AXIS/deepseek-design) · 2,205 | Design 和 Video 共用模板入口。使用模板时新建会话，保留原项目。 | 复用成片或图片时开独立草稿，保留当前作品。先用现有素材库和灵感页。 |
| 故事与短剧 | [Oh Story](https://github.com/zenstory-ai/oh-story-dsh) · 916 | [短剧画布](https://github.com/zenstory-ai/oh-story-dsh/blob/e578824e175cd84eb5606b6c39ca570ea8df709e/docs/images/drama-canvas-workbench.png)中选镜头交给对话，能指定采用版本，付费调用前确认。[输入适配](https://github.com/zenstory-ai/oh-story-dsh/blob/e578824e175cd84eb5606b6c39ca570ea8df709e/packages/dsh-plugin/src/client/chat-context.ts#L7-L14)保留用户已经写下的文字。 | 点击「在对话里改」附上可移除的镜头引用。已有草稿保留，没法自动带入引用时在工作台保留可见的引用入口。 |
| 图像与视频 | [团团 TV](https://github.com/q253595422/dsh-imagegen-video) · 149 | [分镜板](https://github.com/q253595422/dsh-imagegen-video/blob/851dc2fafeda5d04ad0ba1f48fc2e521685df494/src/client/canvas/storyboard-board.tsx#L184-L193)能选独立生成或逐镜接尾帧。[执行按钮](https://github.com/q253595422/dsh-imagegen-video/blob/851dc2fafeda5d04ad0ba1f48fc2e521685df494/src/client/canvas/storyboard-board.tsx#L403)随之切换。对[不能同时传首帧和角色参考的情形](https://github.com/q253595422/dsh-imagegen-video/blob/851dc2fafeda5d04ad0ba1f48fc2e521685df494/src/client/canvas/storyboard-board.tsx#L119-L127)提示影响。 | 提供「接上一镜」，默认取最后一帧，可以往前挑。模型不兼容时说明受影响的引用，让用户决定。 |
| 多镜短剧 | [Infinite Canvas](https://github.com/NINKCH/dsh-infinite_canvas) · 134 | 对话批量拆分镜，局部修改在节点内完成。[参考条](https://github.com/NINKCH/dsh-infinite_canvas/blob/e357527a15ee4f15c6e826cce7eb9c99049cc016/docs/images/video-node-refs.png)列出有序参考，区分角色、场景与道具。 | 在提示词附近标明每张图的用途。保留简单的横向分镜条，短片无需先学习连线。 |
| 视频生产 | [Video Director](https://github.com/chiphoton/DeepSeek-Harness-Video-Director) · 75 | [工作台](https://github.com/chiphoton/DeepSeek-Harness-Video-Director/blob/92b1dd6813d7843ef939bdc2b0d95d3d5c7174e2/docs/ui-preview.png)提交时保留快照，多个标签页共用队列，任务记录能找回当时配置。 | 正在运行的任务沿用提交时的方案。失败原因、重试和原片留在作品内，素材库和最近列表都只展示一张作品卡。 |
| 本地视频 | [Short Video Studio](https://github.com/fengyungithub/dsh-short-video-studio) · 55 | 点图片或视频才在[原生输入卡](https://github.com/fengyungithub/dsh-short-video-studio/blob/fcfb6071d5b0bb2ed6762828ec88e6c9feeceed3/examples/ui/ui-video.png)展开参数，档位取自工作流能力清单。 | 对话默认只露出素材用途、比例、时长。切换模型后重新校验能力，不能静默丢弃已有图片。 |

## 用一条 12 秒街舞片走查

本地成片为 9∶16，24 帧/秒。第 1 镜末帧约 6.96 秒，人物正面站定。第 2 镜在 7.00 秒切到侧身转动。即使提示词写了衔接，两个独立请求也可能得到不同姿势。这是评估交互的具体例子，不能据此推算模型的普遍表现。

1. **看清哪里断了。** 在现有作品上点第 2 镜，默认并排看上一镜末帧与本镜当前首帧。切回原片能播放实际切点。对比区始终标明哪张来自原片。
2. **决定怎么接。** 点「接上一镜」，先放入末帧，也可回退到转身中段。选中的一帧仅作为新请求的首帧。保留原第 1 镜的全部 7 秒时，提前取帧可能重复动作，不能承诺无缝。需要修剪上一镜时应另行确认。
3. **说一句就能改。** 点「在对话里改」，输入框带上「天台街舞 · 第 2 镜 · 7–12 秒」。例如「起身时镜头缓缓抬高，最后的笑容多停一拍」。先预览修改，沿用同一份草稿和时长，移除引用后停止按单镜操作。
4. **看清会花几次钱。** 提交前列出「沿用第 1 镜 · 仅重做第 2 镜 5 秒 · 预计 1 次视频请求」。没有可靠价格时只展示次数。如果多镜待改，明确列出本次范围，并保留其余草稿。提交后保留旧成片至新镜头成功并被采用。
5. **只回到一件作品。** 对话卡和工作台同步这件作品的进度，最近和素材库各显示一次。新镜头失败时，保留可播原片和已选首帧。提供「查看原因」和「只重试本镜」。查询既有任务不应再次提交。

## 落地顺序

现状见[视频创作设计评审](./video-interaction-design.md)。已有分镜方案、片段重做、缺失补齐、按作品分组和复用设置。以下为提案。

- **先做镜头引用和提交确认。** 从[分镜板](../src/client/video-board.tsx)和[对话卡](../src/client/video-plan-card.tsx)引用同一方案与镜头。携带方案 ID、版本和稳定的镜头标识，显示序号与时间范围。提交时复核版本，避免排序或并发编辑后改错镜头。保留现有已完成片段，提交范围可核对。
- **再打通图片与视频。** [素材库](../src/client/gallery-view.tsx)、图片结果卡、画布选图和成片取帧共用一个动作。初始化[视频工作台](../src/client/video-studio.tsx)草稿，默认首帧并沿用支持的画幅。人物参考、首帧、尾帧分别校验渠道能力。只有文生视频能力时，提示换渠道或由用户明确移除图片。
- **再做连续拍摄与恢复。** 把来源片段、版本和取帧时间记录在镜头上。上游重做后提示「下一镜还在用旧画面」，由用户选保留或重新选帧。独立镜头仍可并发，有依赖的镜头按顺序执行。重启后优先根据已有任务编号查询进度，查不到时显示待核实，避免自动重复扣费。

验收时重点测三条路径。图片启动后取消，原图片和已有视频草稿都在。对话只改第 2 镜，首镜文件保持原样且仅新增一次视频请求。十几段含失败和重试的作品，在素材库与最近各占一格，打开后能定位到失败的那一镜。

## 无限画布与开源代码复用

建议把当前无限画布作为图片与视频的共同入口。用户点选图片后用「做成视频」，系统在旁边建一张作品卡、自动标出首帧来源。已有作品也可以从对话或工作台「放到画布」，再次打开时定位到原卡。普通用户不必手工连线。

### 哪些能直接用

| 来源 | 复用范围 | 接入边界 |
| --- | --- | --- |
| 当前项目内的 tldraw 5.3.0 | [内置视频与箭头](https://github.com/tldraw/tldraw/blob/v5.3.0/packages/tldraw/src/lib/defaultShapeUtils.ts)和[箭头绑定](https://github.com/tldraw/tldraw/blob/v5.3.0/packages/tldraw/src/lib/defaultBindingUtils.ts)足够验证素材关系。 | 内置视频图形能表达媒体，生成中、分镜、失败与重试操作由我们补。保留[现有画布](../src/client/tl/studio-tl-canvas.tsx)的文档和授权入口。 |
| [tldraw Workflow 模板](https://github.com/tldraw/tldraw/tree/v5.3.0/templates/workflow) | 需要拖线创建、改接输入端时，移植[连接绑定](https://github.com/tldraw/tldraw/blob/v5.3.0/templates/workflow/src/connection/ConnectionBindingUtil.tsx)和[拖动端口](https://github.com/tldraw/tldraw/blob/v5.3.0/templates/workflow/src/ports/PointingPort.tsx)相关代码。 | 这些文件依赖示例里的节点类型和端口定义，须替换成自己的素材类型。跳过示例的执行引擎，拖动、连线和撤销均只改草稿。[模板 MIT](https://github.com/tldraw/tldraw/blob/v5.3.0/templates/workflow/LICENSE.md)，[SDK 生产授权](https://tldraw.dev/community/license)单独适用。 |
| [团团 TV 分镜逻辑](https://github.com/q253595422/dsh-imagegen-video/blob/851dc2fafeda5d04ad0ba1f48fc2e521685df494/src/client/storyboard.ts#L270-L381) | 独立生成和顺接的等待条件、可合成片段顺序、后续镜头依赖检查。 | 将对方的节点与 URL 映射到我们的视频任务和素材 ID。它把旧引用归为失败，并在顺接模式下将全部后续成片标旧。我们只提示实际引用了变动素材的镜头，默认保留已采用片段，不触发重拍。移植需遵循 [Apache-2.0 第 4 条](https://www.apache.org/licenses/LICENSE-2.0#redistribution)，核对[原项目 NOTICE](https://github.com/q253595422/dsh-imagegen-video/blob/851dc2fafeda5d04ad0ba1f48fc2e521685df494/NOTICE)。 |
| 项目已依赖的 [Mediabunny](https://mediabunny.dev/api/CanvasSink) | 浏览器里按时间定位画面，做「取当前帧」和首帧候选条。 | 先核对浏览器解码能力及媒体读取路径。只在用户明确保存或送入新镜头时生成持久图片。 |

**整套应用适合借鉴交互。** [Toonflow](https://github.com/HBAI-Ltd/Toonflow-app) 的素材连线、提示词点名引用和镜头预演适合多镜短片。其[视频生成组件](https://github.com/HBAI-Ltd/Toonflow-app/blob/be469d4e928888ae1d707438b28f6fa5ac0d4868/packages/nodes/videoGenerationNode/src/index.vue)使用 Vue。[连镜](https://github.com/zaylora/video-canvas) 的[视频节点](https://github.com/zaylora/video-canvas/blob/14e688ab03f42f67934fdf9d2e4133ad187de029/web/src/components/canvas-editor/video-node.tsx#L1-L21)依赖 React Flow 和自身的服务。直接嵌进本项目会引入另一套画布和任务状态。

### 同一作品在三个入口的行为

**已落地的拖拽交互**沿用项目里的 tldraw 视频、图片、箭头与绑定。交互参考 [Workflow starter kit 的节点端口](https://tldraw.dev/starter-kits/workflow)和 [FlowBoard 的分镜连线](https://github.com/austinjiann/FlowBoard)。本次没有导入整套应用、示例执行引擎或新依赖。选中视频后，图片圆点可直接拖到分镜缩略图。参考关系以画布的两端绑定及目标镜头序号为准，按成片分别保留。替换或断开引用只改画布。工作台在用户明确选择单镜编辑时读取图片，生成仍需另行确认。操作和限制见[无限画布与视频](video-interaction-design.md#无限画布与视频)。

以下是后续设计目标。其中跨版本稳定镜头标识、对话图片附件、单镜重做后回填成片仍需接入。

1. **画布管素材。** 平时一部作品一张卡，只显示封面、时长和镜头数。选中才展开分镜条和当前镜头的来源。十几镜时用横向分镜条定位，手动「取帧到画布」才新增图片。移除画布卡只移除引用，保留素材库作品。
2. **工作台管细节。** 双击镜头定位同一个视频方案。以 `cardId` 标记作品，`planId` 和 `revision` 标记当前方案，补充可跨编辑保留的镜头 ID。绑定记录图片用途、目标镜头和来源版本，取帧时另记片段 ID 与片内时间。画布只存引用，重开时通过现有素材服务解析，避免把整段 MP4 或临时地址持久化在画布里。
3. **对话管指令。** 选中第 2 镜时，把作品和镜头作为可移除引用送入输入框。复用[方案版本与重做机制](../src/video-plans.ts)，提交前重读版本，明确说明保留什么、重做什么。选区要在[客户端](../src/client/tl/canvas-sync.ts)和[服务端](../src/canvas-state.ts)都能识别，不能只传一张选区截图。
4. **模型能力决定能连什么。** [VideoStudioInput](../src/shared.ts) 已支持一张参考图，当前接入 Google 原生 Gemini Omni 1.2 Flash。首尾帧用途仍需另行验证。角色参考与首帧若互斥，提示二选一。普通绘图箭头不触发视频操作，只有指定用途的引用才进入方案。

### 调研原型的验证边界

后续插件实现见[无限画布与视频](video-interaction-design.md#无限画布与视频)。

在本机 tldraw 5.3.0 的空白内存文档里创建图片、视频占位、箭头及两端绑定，序列化后载入新文档，验证图片 ID、作品 ID、首帧用途、目标镜头与绑定端点均保留。另从上述团团 TV 版本取五个纯函数，以模拟的 7 秒和 5 秒两镜数据做了八项断言，覆盖等待、独立推进、顺序、旧引用和原方案保留。未导入第三方插件，未改生产逻辑，未验证真实渠道的图片输入或视频生成。
