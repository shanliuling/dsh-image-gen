# Provider 配置参考

<p><strong>简体中文</strong> · <a href="providers.en.md">English</a></p>

各 Provider 的默认模型、Endpoint、比例 / 清晰度，以及高级配置字段说明。功能支持概览见 [README](../README.md#全渠道接入与引擎支持)。

## 当前默认模型与 Endpoint（均可修改）

| Provider           | 默认模型                     | 默认 Endpoint / Base URL                                        |
| :----------------- | :--------------------------- | :-------------------------------------------------------------- |
| Google Gemini      | `gemini-3.1-flash-image`     | `https://generativelanguage.googleapis.com/v1beta/interactions` |
| OpenAI Images      | `gpt-image-2.6-flare`        | `https://api.openai.com/v1`                                     |
| OpenAI Compatible  | 自定义                       | 自定义 Base URL                                                 |
| ByteDance Seedream | `doubao-seedream-5-5-261028` | `https://ark.cn-beijing.volces.com/api/v3`                      |
| Aliyun DashScope   | `qwen-image-3.0`             | `https://dashscope.aliyuncs.com/api/v1`                         |
| Qwen Token Plan    | `qwen-image-3.0-pro`         | `https://token-plan.maas.qianwenaiapi.com/api/v1`               |
| xAI Grok Imagine   | `grok-imagine-image-2.0`     | `https://api.x.ai/v1`                                           |
| 智谱 GLM-Image     | `glm-image`                  | `https://open.bigmodel.cn/api/paas/v4`                         |
| Local ComfyUI      | 用户导入的 API Workflow      | `http://127.0.0.1:8188`                                         |
| ChatGPT 订阅       | `gpt-image-2.6-flare`（通道固定） | 账号登录，无需配置                                        |
| Grok 订阅         | `grok-imagine-image-2.0`（通道固定） | 账号登录，无需配置                                    |
| Google 订阅       | `gemini-3.1-flash-image`（通道固定） | 账号登录，无需配置                                        |

> 火山方舟于 2026-11-24 下线 `doubao-seedream-5-0-260128`（插件原默认）、`doubao-seedream-5-0-lite-260128` 与 `doubao-seedream-4-5-251128`；设置里保存的这些型号会自动改用当前默认的 `doubao-seedream-5-5-261028`，清晰度为 1K / 1.5K / 2K。

### Qwen Token Plan（图像）

选择 **Qwen Token Plan** 图像渠道，用现有的 **Qwen Token Plan 订阅**文生图和图生图。它复用 DSH 已保存的 `QWEN_TOKEN_PLAN_API_KEY`（或宿主环境中的同名变量），无需再输入一次密钥。它不同于独立的账号登录订阅按钮，也不是按量计费的 DashScope 或第三方 ChatGPT 订阅。

- 文生图和图生图都请求 `POST {endpoint}/services/aigc/multimodal-generation/generation`，使用原生 `input.messages` 和 `WIDTH*HEIGHT` 格式的 `parameters.size`；图生图最多传入 3 张 data URL 参考图。默认模型为 `qwen-image-3.0-pro`，可在「模型」中切换；「拉取模型」仅保留该套餐支持的图像模型。
- 清单包括 `qwen-image-3.0-pro`、`qwen-image-3.5`、`qwen-image-2.0-pro`、`qwen-image-2.0`、`wan2.7-image` 和 `wan2.7-image-pro`，实际可用模型取决于套餐。分辨率和比例档位沿用 Qwen / Wan 能力表：工作台支持全部十种比例（含 `4:5`、`5:4`、`21:9`）；工具调用通过 `aspect_ratio` 只接受 7 种比例（`1:1`、`3:2`、`2:3`、`4:3`、`3:4`、`16:9`、`9:16`），会映射到 1K 预设。需要精确尺寸或其它比例时请传 `size: "WIDTHxHEIGHT"`（如 `1024x1024`、`1024x1280`、`1568x672`），不要依赖 `aspect_ratio` 推导。默认使用中国区平台地址（`token-plan.maas.qianwenaiapi.com`）；国际版账号请将 `qwenTokenPlanEndpoint` 设为 `https://token-plan.maas.qwencloudapi.com/api/v1`（在宿主 overlay 中配置，或在图像设置行可见时填写）。
- 生成和编辑只请求本渠道的接口，不会自动降级到 DashScope 或其他服务。工具可以显式指定 `provider=qwen-token-plan`，也可将其设为图片默认渠道。该改动未新增视频接口；现有视频工具独立保留。

参见[阿里云 Qwen Token Plan 图像生成指南](https://platform.qianwenai.com/docs/token-plan/best-practices/image-generation)。

## OpenDesign Router（OpenAI 兼容快捷预设）

[OpenDesign Router](https://go.open-design.ai/?utm_source=affiliate&utm_medium=creator&utm_campaign=affiliate_evergreen&utm_content=aff_093&ref=e8f677cf30674cdeb2cebbde5abfcaef) 是 OpenAI 兼容的多模态模型网关，可用一个 API Key 调用多种主流生图与编辑模型（如 `nano-banana-3`、`seedream-5.5`、`gpt-image-2`）。

- **快捷配置**：在插件设置中展开「OpenAI 兼容（中转站）」（或点 `+` 新增兼容渠道），点击快捷预设中的 **OpenDesign Router**，即可一键填充接口地址与推荐模型；再填入 API Key 并保存即可。
- **手动参数**：
  - Base URL：`https://amr-link.open-design.ai/v1`
  - 推荐模型：`nano-banana-3`、`seedream-5.5`、`gpt-image-2`（点击「拉取模型」可获取完整可用列表）
  - 获取 API Key：[OpenDesign Router](https://go.open-design.ai/?utm_source=affiliate&utm_medium=creator&utm_campaign=affiliate_evergreen&utm_content=aff_093&ref=e8f677cf30674cdeb2cebbde5abfcaef)

> 注：以上 OpenDesign Router 链接为项目推广链接，通过该链接订阅可支持本项目持续维护；你也可以在 OpenAI 兼容渠道中自由配置任意其他网关或官方直连。

## 生成视频

需要支持 Jobs 和文件附件的 DSH 0.3。视频模型填在“视频生成”设置页的独立渠道中，每行单独保存视频 API Key 和接口地址。旧版视频字段仍可作为迁移兼容值读取，推荐使用“从图片配置复制凭据”完成迁移。视频生成可能单独计费。

| 来源 | 在哪里填 | 视频模型示例 | 接口 |
| --- | --- | --- | --- |
| OpenAI 兼容渠道 | OpenAI 兼容行或新增渠道 | `muse/muse-video`、`sora-2` | `POST {Base URL}/videos`，Base URL 填到 `/v1` |
| 火山方舟 Seedance | 字节 Seedream 行 | `doubao-seedance-2-0-260128` | `/contents/generations/tasks` |
| 阿里万相 | 阿里 DashScope 行 | `wan3.0-video` | `/services/aigc/video-generation/video-synthesis`，wan2.7 及以后的新版协议 |
| 可灵 Kling | 可灵 Kling（视频）行 | `kling-4.0` | `/text-to-video/{模型}`，使用开放平台 API Key |
| Google Gemini Omni | Google Gemini 行 | `gemini-omni-1.2-flash` | Interactions 接口，同步返回内联 MP4 |
| 本地 ComfyUI | 本地 ComfyUI 行的「视频工作流」 | 工作流名称 | 工作流需保存 H.264 MP4 |

**验证状态（2026-12-17）。** 以 `/content` 交付成片的 OpenAI 兼容中转此前用真实服务跑通过。其余来源和下述兼容方言按各家公开文档实现，只经过本地模拟服务的测试，尚未用真实账号验证。遇到问题请在 Issue 中附上脱敏后的完整报错。

**OpenAI 兼容方言。** 完成状态接受 `completed` 和 `succeeded`。成片优先从 `/videos/{id}/content` 下载，该地址不可用时改用查询结果里的 `url`、`video_url`、`content.video_url`、`metadata.url` 或 `unsigned_urls`。API Key 只发往中转站自身的域名，其他域名的链接不带 Key 下载。请求以 JSON 发送 `prompt`、`model`、`size` 和 `seconds`。中转站需要其他字段时，在该渠道的「视频附加字段（JSON）」中填写，会合并到请求体末尾。

**原生接口的参数。** `size` 传比例（如 `9:16`）或像素（如 `1280x720`，会约分成比例）。`seconds` 为整数秒，省略时使用厂商默认值。分辨率、水印、声音等在该行的「视频附加字段（JSON）」中填写：Seedance 合并到请求体，万相合并到 `parameters`，可灵的 `settings` 与比例、时长合并，Gemini Omni 合并到 `response_format`。可灵暂不支持单独配置代理。

**ComfyUI。** 在 ComfyUI 行导入视频工作流并选为「视频工作流」。可用占位符 `{{prompt}}`、`{{seed}}`、`{{width}}`、`{{height}}` 和 `{{seconds}}`（默认 5）。比例映射到 1280×720、720×1280、960×960、1088×832 和 832×1088，也可传精确像素。输出须为 MP4（SaveVideo 或 Video Combine 节点）。跟踪时长取 10 分钟与 ComfyUI 超时设置中的较大值。

**选择来源。** 在对话输入栏的连体胶囊 Dock 分别切换「图片」与「视频」默认渠道，二者独立保存。视频工作台与无限画布打开时沿用该默认值，画布或工作台里的临时改选不会改动对话默认设置。明确指定的 `provider` 和 `channel` 优先。未保存视频默认渠道时，只有一个匹配的视频来源才会自动选中。有多个来源时请手动选择，切换图片渠道不会影响视频。已选渠道移除后需要重新选择，插件不会自动改用其他付费渠道。

对话里请求单个视频时，AI 调用一次 `generate_video`。在支持 `plan_video` 的宿主上制作短片时，先用 `plan_video(action=save)` 创建并保存方案，展示方案卡片并取得用户确认，再用同一个 `plan_id` 和最新 `revision` 调用 `plan_video(action=generate)`。没有 `plan_video` 的旧宿主才直接用 `generate_video` 的 `shots` 一次传入 2–32 个分镜。插件在后台最多同时生成 3 段，全部完成后按序拼接，保留原声。每段各发起一次生成并单独计费，`seconds` 是每段的期望时长。可选的 `path` 指定成片位置。独立备选视频请分别生成。

AI 调用 `video_result`，用 `task_ids` 传入任务编号。默认最多等待 600 秒，设 `wait_seconds=0` 可查看即时进度。超出等待时间后可用原编号继续等待，重复查询不会重新生成。成片与「查看原片」共用一个播放器。需要手动组合已有视频或替换镜头时，仍可按播放顺序传入原片编号调用 `merge_videos`。拼接要求各段为画面规格一致的 H.264 MP4，音轨均为相同配置的 AAC 或全部无声。

只有连接未建立时才会自动重试提交，最多 3 次。单段生成通常有 10 分钟跟踪时限，下载独立计时，连续 60 秒无数据时重试下载，最多 3 次，总计 10 分钟。分镜失败后停止安排后续镜头，已提交的任务可能继续执行，已完成的片段仍可查看。请保持 DSH 运行，重启后可查询已存储的成片和原片。

首次显示会将视频加入当前浏览器的 **视觉创作 → 素材库（视频筛选）**。移除素材库条目会保留对话附件和工作区副本。可用 `path` 指定工作区内的相对文件名（如 `clips/cat.mp4`），已有文件不会被覆盖。是否自动保存视频由独立的 `saveVideoToWorkspace` 设置控制，工作区文件夹与图片共享。若时长或画幅与请求不符，结果的 `warnings` 会说明差异。

## Seedream PNG 原图与透明背景编辑

选择 PNG 输出时，如果 DSH 附件层因图片较大或携带元数据而把存储附件转码成 JPEG/WebP，插件会保留原始 PNG；画廊、工作台、对话卡片的下载、复制和 ZIP 导出使用该 PNG。此行为需要开启原图保险库（`vaultEnabled`，默认开启）；关闭后，下载、复制和 ZIP 导出使用 DSH 存储的（可能已转码）附件。Seedream 5.0 的透明背景编辑被上游拒绝时，插件会去掉透明背景重试一次；结果因此为不透明背景，对话回复会说明。

## Seedream 图层拆分

在已打开的工作区上传一张 PNG 或 JPEG，或指定工作区内的图片，然后说「用 Seedream 把这张图拆成图层」。插件会返回保存目录，里面有底图 `base.png`、各层 PNG 和记录堆叠顺序与坐标的 `manifest.json`。源图至少需要 262144 像素。支持 Seedream 5.0 pro、5.0 flash 和 5.5，使用 5.5 时还可以要求最多输出多少张图，包含底图。个别图层下载失败时，其余图层照常保存，失败的图层连同原因和 24 小时内有效的下载链接记在 `manifest.json` 的 `missing` 里。

## 无限画布创作胶囊生成 GIF

在支持动图的 OpenAI 兼容渠道设置里勾选「此渠道支持生成 GIF 动图」并保存。在无限画布创作胶囊选择该渠道并展开高级参数，勾选「自定义 GIF 动图」，即可填写帧数和每帧时长。两个输入框都可留空，沿用渠道参数。动图每次生成一段，使用多部分表单编辑接口时可以带一张参考图。

## 各 Provider 可选比例与清晰度

| Provider           | 比例                                                              | 清晰度                                  |
| :----------------- | :---------------------------------------------------------------- | :-------------------------------------- |
| Google Gemini      | 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 4:5 · 5:4 · 16:9 · 9:16 · 21:9      | 1K / 2K / 4K                            |
| OpenAI Images      | gpt-image-2 系列支持 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16 | 分辨率 1K / 2K（宽屏、竖屏另有 4K）；生成质量独立选择 auto / low / medium / high |
| OpenAI Compatible  | 由 `openaiCompatSizes` 配置决定（默认 1:1 · 3:2 · 2:3）           | 分辨率由尺寸表决定；生成质量独立配置，默认不发送 |
| ByteDance Seedream | 自动 · 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16 · 21:9           | 5.5、5.0 pro / flash：1K / 1.5K / 2K；更早的模型：2K / 3K / 4K |
| Aliyun DashScope   | 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16                         | 标准；Wan 2.7：1K / 2K                  |
| Qwen Token Plan    | 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 4:5 · 5:4 · 16:9 · 9:16 · 21:9      | Qwen：512 / 1K / 2K；Wan 2.7：1K / 2K |
| xAI Grok Imagine   | 自动 · 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16 · 21:9           | 1K / 2K                                 |
| 智谱 GLM-Image     | 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16                         | 高清                                    |
| ChatGPT 订阅       | 自动 · 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16                  | 自动 / low / medium / high / xhigh / max |
| Grok 订阅          | 自动 · 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16 · 21:9           | 1K / 2K                                 |
| Google 订阅        | 自动 · 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 4:5 · 5:4 · 16:9 · 9:16 · 21:9 | 标准 / 高清（4K）                     |

> 「自动」比例表示由模型按 Prompt 自行决定构图；上游已移除的档位（如 Seedream 5.0 的 1K）插件不会暴露。
> DashScope 同时支持 `wan2.7-image` 和 `wan2.7-image-pro`；它们与 Qwen Image 使用同一个 multimodal-generation 端点。Wan 2.7 的最小尺寸是 768×768，工作台只提供 1K / 2K，不提供 512 档。
> Google 订阅会使用有效的平台枚举发现账号项目，并提供普通 daily 入口作为兼容回退。项目发现未返回项目且提示 `UNSUPPORTED_CLIENT` 时，会再用 Antigravity 客户端身份重试；该过程不自动开户。仍未返回项目时保留旧兼容项目尝试，但不会把它缓存成账号真实项目；若生图仍失败，错误会保留项目发现、账号资格及各生图入口的脱敏响应，避免只显示最后一个 429。设置中的订阅「测试连接」只检查登录记录，实际生图成功才验证该账号的生图链路；`UNSUPPORTED_CLIENT` 的 Code Assist 提示也不单独判定生图不可用。
> OpenAI 与兼容渠道在无限画布创作胶囊中分别显示「比例 / 分辨率 / 生成质量」，分辨率选项会显示实际像素。多模型对比及再次生成也保留这两类参数。
> OpenAI 官方可通过设置中的 `openaiSizes` 自定义尺寸表，格式为「比例 → 档位 → 像素」，例如 `{ "16:9": { "2K": "2048x1152", "4K": "3840x2160" } }`。gpt-image-2 系列按官方限制校验：边长为 16 的倍数、最大 3840、比例在 1:3 到 3:1、总像素 655360–8294400；超过 3686400 像素的输出属于上游实验支持。[官方说明](https://developers.openai.com/api/reference/resources/images/methods/generate)。旧版 GPT Image 模型仍只使用三种标准尺寸。
> 对话生图与图生图（`generate_image`、`generate_images`、`edit_image`）可请求 GIF：`output_format: gif`，可选 `frame_count`（2–16）与 `frame_duration_ms`（20–2000 ms，服务端按 10 ms 取整），需 OpenAI 或兼容渠道的模型与中转支持。ChatGPT 订阅（`chatgpt-sub`）也可通过 `edit_image` 将参考图做成 GIF，是否可用取决于账号。图生图只按单次调用的参数出 GIF，不读取下面的文生图额外字段。GIF 的 `size` 是单帧尺寸。`chatgpt-sub` 改图时，显式指定的尺寸与比例匹配就保留该尺寸。仅指定 `aspect_ratio` 时，插件会按比例推算尺寸，例如 `1:1` 对应 `1024x1024`。要让服务端决定尺寸，请同时省略 `size` 和 `aspect_ratio`。插件校验单帧边长为 16 的倍数且不超过 3840。所有帧拼成的整张图最长边也不得超过 3840，帧越多单帧应越小。上游仍可能套用静态图的像素下限（实测有中转要求所有帧拼成的 sheet 总像素不低于 655360，而不是单帧），也可能忽略帧数、帧时长与尺寸参数而按默认值出图。
> OpenAI Compatible 的尺寸表为 `openaiCompatSizes`，格式相同；留空时保持原来的标准尺寸。`openaiCompatQuality` 设置默认生成质量（留空不发送），`openaiCompatQualityOptions` 设置 Studio 可选值。选择「渠道默认（不发送）」可在单次请求中省略 quality；对话工具也支持独立的 `size` 和 `quality` 参数。
> 对话**文生图**还可用 `output_format: "svg"` 请求矢量结果（仅 OpenAI 与兼容渠道；图生图接口不支持 SVG）。DSH 附件层只接受 png/jpeg/webp/gif，SVG 因此写入工作区的 `.svg` 文件、把源码放进工具结果，并由对话卡片直接按源码渲染（图库与版本历史仍只收录位图）；矢量图没有像素尺寸，`size` / `aspect_ratio` / `image_size` 不会发送，`frame_count` / `frame_duration_ms` 与 SVG 同时出现会报错。
>
> 兼容渠道的「文生图额外字段」对应 `openaiCompatExtraBody`，例如 `{ "watermark": false }`。它仅用于文生图，在常规字段之后合并，可覆盖同名参数；`false` 和嵌套对象都会保留。单次对话调用（`generate_image` / `generate_images` / `edit_image`）也可用 `output_format` / `frame_count` / `frame_duration_ms` / `background` 参数覆盖对应额外字段里的同名值；`background` 取 `auto` / `opaque` / `transparent`，仅 OpenAI 与兼容渠道支持，透明结果需要上游模型返回带 alpha 的 PNG。OpenAI 和兼容渠道的 GIF 结果在卡片或图库里「重新生成」时仍请求 GIF，并沿用原来的帧数、帧时长与单帧尺寸；工作台里由这里的 `output_format: gif` 出图时，只有配置了 `openaiCompatSizes` 尺寸表才发送所选 `size`，否则不发送尺寸、由服务端决定。图生图继续使用 `openaiCompatEditExtra`；JSON 图片 URL 数组格式的 `openaiCompatEditSizeMode` 默认 `auto`，改为 `selected` 才发送所选尺寸，EditExtra 仍可覆盖该尺寸。按帧编辑发出的图生图请求把所有帧拼成一张参考拼图作唯一参考图：单帧尺寸作为 `size` 发送，`output_format: gif`、帧数与帧时长在常规字段之后合并；渠道的图生图接口需接受这些 GIF 输出参数（默认的多部分表单即 `images/edits`）。
> 兼容渠道可设置独立的「图生图模型」`openaiCompatEditModel`，留空沿用文生图模型；对话中的显式 `model` 仍可覆盖单次编辑。硅基流动官方 `/v1` 地址自动使用 `siliconflowJson` 编辑格式，其他采用同一协议的中转可手动选择：通过 `/images/generations` 发送 `image` 字符串。`Qwen/Qwen-Image-Edit` 支持一张参考图，`Qwen/Qwen-Image-Edit-2509` 最多三张，依次使用 `image`、`image2`、`image3`。编辑不发送通用尺寸和质量字段；图生图额外字段中的 `size`、`image_size`、`quality` 会给出明确错误，图片字段由插件填入。协议以[硅基流动官方文档](https://docs.siliconflow.cn/docs/api/images-generations-post)为准。
> 接口地址填魔搭 [ModelScope API-Inference](https://modelscope.ai/docs/model-service/API-Inference/intro) 官方地址 `https://api-inference.modelscope.cn/v1`（如模型 `MiniMax/MiniMax-H3-Image`）时自动识别，无需额外设置。魔搭只以异步任务出图：插件带 `X-ModelScope-Async-Mode: true` 提交 `POST /images/generations`，再每 5 秒轮询 `GET /v1/tasks/{task_id}`（带 `X-ModelScope-Task-Type: image_generation`），最长 300 秒，任务 `SUCCEED` 后下载 `output_images` 第一张。「云端超时」保持默认时，魔搭渠道自动放宽到 300 秒；手动设置的超时照常生效。图生图把参考图转成 data URL 放进 `image_url` 数组提交到同一端点；文生图发送 `size`、不发送 `quality`，图生图两者都不发送，图生图额外字段中的 `size`、`image_size`、`quality` 会给出明确错误。其他地址的同步生成或 JSON 图生图若直接收到 `{task_id, task_status}` 任务信封，也会自动转入同一轮询流程；该回退只作用于本会报「未返回图片」错误的响应。
> 普通对话生图无需指定 provider 或 model，会使用已保存的默认渠道；模型可读取随配置更新的默认渠道及参数提示。无关可选字段应省略，空白尺寸会按未提供处理；两个有效的 `size` / `aspect_ratio` 仍互斥。ChatGPT 订阅不支持 `image_size`，请使用 `size` 或 `aspect_ratio`，不要填入 `1K` 等档位。
> 无限画布创作胶囊在高级参数中提供「可见水印：渠道默认 / 关闭 / 开启」，分别判断文生图和图生图支持情况。Seedream、通义原生 Qwen Image，以及已确认的商汤和通义官方兼容接口自动启用；官方兼容接口同时自动使用对应的 JSON 编辑格式。商汤匹配 `https://token.sensenova.cn/v1` 与 `sensenova-u1.5-lite`；通义匹配官方工作空间域名的 `/compatible-mode/v1` 与 Qwen Image 3.0/3.0 Pro、2.1 Pro/Turbo。其他兼容渠道可通过对应操作的额外字段绑定布尔值 `watermark`、`watermark_enabled` 或 `parameters.watermark`；图生图绑定仅用于 JSON 编辑格式。未知渠道和智谱显示禁用的「支持未确认」，无已确认开关的接口也显示说明。不会仅凭模型名识别未知中转。渠道默认保留原配置或省略参数，单次选择只覆盖水印字段；批量生成、支持该操作的对比模型及再次生成会保留选择。
