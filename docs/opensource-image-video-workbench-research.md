# 开源图像与视频工作台的设置拆分研究

> 2026-12-19 · 面向 `dsh-image-gen` 视频分支。本文只记录公开的一手仓库、发布说明和官方文档，不评价模型质量或价格。

## 结论摘要

1. 成熟项目普遍共享项目、素材库、队列和后端运行时，同时把视频的提示词、参考素材和时长等参数放进独立的视频工作区。
2. “完全拆成两个插件”不是主流做法。更常见的是一个工作台、两个创作入口，图片和视频任务各自保存自己的参数和状态。
3. ComfyUI 适合借鉴底层复用方式。图片和视频共用节点图、队列、工作流和 API，但由不同节点和工作流表达不同模态。
4. 对本项目最轻的方案是把设置页拆成“图片生成 / 视频生成”两个 Tab。图片和视频各自维护模型、端点、凭据引用和表单保存逻辑，代理与工作区开关继续复用。视频模型、视频扩展参数和默认视频源属于视频 Tab。

## 项目观察

### InvokeAI

- [InvokeAI 7.0 发布说明](https://github.com/invoke-ai/InvokeAI/releases/tag/v7.0.0)将 Generate、Canvas、Gallery、Preview、Workflows、Video 等功能放在同一个 Workbench 中。Video 作为独立面板和独立布局存在，而不是把视频参数塞进图片表单。
- 发布说明明确写到 Video panel 有自己的 prompt，并会根据所选模型改变面板内容。视频生成参数因此可以随模型能力变化。
- Gallery 同时管理图片和视频，并允许按媒体类型过滤。项目、画廊和工作流可以共享，具体生成界面按模态分开。
- 视频结果把生成元数据写入 MP4，方便重新导入后恢复设置。这说明媒体资产可以共用，但任务参数应独立保存。

**可借鉴**：一个插件和一个素材库，图片与视频各自有明确的面板、草稿和参数快照。

### ComfyUI

- [ComfyUI README](https://github.com/comfy-org/ComfyUI)把产品定位为图形节点界面和 API。它明确支持 image、video、audio、3D、text 工作流。
- README 同时列出图片生成、图片编辑和视频生成模型，并强调工作流可以保存和加载为 JSON。生成的图片或视频拖回画布可以恢复生成工作流。
- 该项目没有把所有模型参数拼在一个“图片设置行”里，而是让不同模态通过节点和工作流组合。队列、模型管理、缓存和 API 是共享的，输入输出节点按模态变化。

**可借鉴**：共享执行基础设施，模态专属参数由独立 schema 或 workflow 承载。对本项目来说，传输层和代理可以复用，视频请求体不要继续塞入图片 provider row 的渲染逻辑。

### SwarmUI / StableSwarmUI

- [SwarmUI README](https://github.com/mcmonkeyprojects/SwarmUI)说明它同时支持 AI image models 和 AI video models，并保留一个面向初学者的 Generate tab，以及面向高级用户的 Comfy Workflow tab。
- [Video 功能文档](https://github.com/Stability-AI/StableSwarmUI/blob/master/docs/Features/Video.md)把视频能力设计成一个可启用的 Video parameter group。常用参数默认展示，高级选项折叠，视频预览和最终视频格式也在这组参数中处理。

**可借鉴**：如果要保持轻量，可以先在同一个设置页中提供一个独立的视频参数组，不需要复制整套账号配置。视频高级字段可以折叠，避免首屏变重。

### OpenField

- [OpenField README](https://github.com/wexloops/openfield)是建立在 ComfyUI 之上的开源工作室。它把 Video、Image、Seamless Loop、Object 等能力做成不同的应用入口，但每个应用都由 ComfyUI workflow 驱动。
- Video 入口处理 text/image-to-video、首尾帧和批量 take，Image 入口处理静态图和参考图。结果仍然可以打开为原始 ComfyUI workflow。

**可借鉴**：创作入口可以分开，底层运行时和工作流继续共用。对 DSH 来说，视频工作台和图片工作台可以保持不同交互，但素材引用和任务服务共用。

## 对当前分支的映射

当前分支已经有独立的视频任务和 `video-studio`，混合主要发生在设置 UI 和配置表单：

- `ProviderRowState` 同时持有图片字段和 `videoModel` / `videoExtraText`。
- `VIDEO_ROWS` 把 Google、Seedream、DashScope 的视频模型放进图片 provider 行。
- Kling 是独立视频行，ComfyUI 也有独立视频 workflow 字段。
- 视频源选择、视频 API 和视频保存开关已经独立，说明底层分离基础已经存在。

## 轻量落地建议

### 这一版做

1. 设置页增加两个 Tab：`图片生成`、`视频生成`。
2. 图片 Tab 只渲染图片 provider、图片模型、图片编辑和图片输出选项。
3. 视频 Tab 渲染当前 `VIDEO_PROVIDERS`：OpenAI-compatible、Google Gemini Omni、Seedance、Wan、Kling、ComfyUI。
4. 视频 Tab 中把视频模型、视频 extra body、视频默认源和视频能力说明放在一起。
5. 视频行拥有独立 Key 和 Endpoint。首次配置使用 `DSH_VIDEO_GEN_*` 凭据引用，旧配置仍按旧字段读取。为迁移已有凭据提供显式的“从图片配置复制凭据”操作，浏览器端不接触明文 Key。
6. 兼容旧配置读取。旧的 `googleVideoModel`、`seedreamVideoModel`、`dashscopeVideoModel`、`klingVideoModel`、`openaiCompatVideoModel` 等字段只作为迁移来源，不在新表单中继续写入，避免新旧图片表单再次耦合。
7. 图片保存和视频保存继续作为两个开关，放在共享的“工作区”区域，避免在两个 Tab 各存一份。

### 这一版不做

- 不拆成两个插件。
- 不马上引入完整的 `ProviderAccount` / `ImageChannel` / `VideoChannel` 新配置树。
- 不把所有厂商强行归到 OpenAI-compatible。兼容协议只保留一个通用适配器，原生 Google、Seedance、Wan、Kling、ComfyUI 仍走各自适配器。
- 不在视频 Tab 复制图片的编辑、尺寸、质量和输出控制。

## 判断标准

以后新增视频厂商时，只需回答三个问题：

1. 它是否复用已有协议或代理？协议和传输层可以复用，视频 Key 与 Endpoint 仍保持独立。
2. 它是否遵循 OpenAI 风格视频任务协议？如果是，放进 OpenAI-compatible 适配器，否则增加原生适配器。
3. 它的参数是否只对视频有效？如果是，只进入视频配置和视频任务快照，不污染图片表单。

这个拆法保留了一个插件和一个素材库，又避免图片设置行继续膨胀。未来如果厂商数量明显增加，再考虑抽出独立的凭据管理层即可。
