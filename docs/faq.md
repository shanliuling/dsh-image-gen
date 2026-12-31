# 常见问题与进阶配置（FAQ）

返回 [README](../README.md) · [画布与短片指南](canvas.md) · [Provider 配置参考](providers.md) · [数据与隐私](privacy.md)

---

## 常见问题

### 安装后找不到「图像生成」设置怎么办？

设置入口随 DSH 版本不同：

- **DSH 0.1.6 及以上**：点击左侧边栏「插件」图标，在「已安装」分区点击 **dsh-image-gen** 进入插件详情页。
- **DSH 0.1.5 及更早**：前往「设置 → 插件 → 插件配置 → 图像生成」。

插件已同时兼容两种入口。若两处都没有，先完全重启当前 DSH Profile，再检查插件配置：

```bash
dsh --profile web --dump-config
```

如果输出中没有 `dsh-image-gen`，请重新执行安装命令。提交 Issue 时请附 DSH 版本、插件版本和错误日志，不要上传 API Key。

### 其他安装方式（全局 / GitHub 直装 / 本地调试）

```bash
# 若已将 dsh 安装为系统全局命令：
dsh plugin --profile web add dsh-image-gen@latest

# 从 GitHub 仓库直接安装最新代码：
pnpm dsh plugin --profile web add git+https://github.com/shanliuling/dsh-image-gen.git

# 本地克隆源码开发安装：
git clone https://github.com/shanliuling/dsh-image-gen.git
pnpm dsh plugin --profile web add ./dsh-image-gen
```

### 为什么画布上的 Agent 不直接帮我生成图片或视频？

这是刻意为之的防误扣费设计。无限画布的两个编排工具 `layout_canvas_storyboard`（铺分镜）和 `canvas_mutate`（审片定向改提示词）**严格只操作草稿（draft-only）**，绝不会自动发起任何付费的图像或视频生成请求。

- 你在画布上点击「批量生成」或「重跑 N 个已修改节点」确认条后，才会真正调用接口扣费——在视频按秒计费的场景下，能彻底避免 Agent 循环改图/重跑烧干额度。
- 如果你在**聊天框里明确要求**「现在直接帮我画一张图」或「生成一段视频」，Agent 仍会按你的指令调用 `generate_image` / `generate_images` / `generate_video`。

### 一次最多能批量生成多少张？

对话批量单次调用最多 **10 张**，超过时插件会提示 Agent 拆成多次调用。图片是逐张生成的，单张失败不会中断其余图片，失败的会在结果里单独列出原因。

> **对话批量和画布批量有什么区别？** 对话批量是 Agent 帮你规划**一组不同的画面**（例如 4 张不同场景的连环插图）；无限画布底部创作胶囊的 `×2 / ×4` 批量是**同一个 Prompt 出多张候选**，方便你挑出最满意的继续精修。

### 生成图片和视频保存在哪里？

在「文件存储」中可分别设置图片和视频是否保存到工作区。新文件默认写入 `dsh-image-gen/images/` 和 `dsh-image-gen/videos/`。修改父目录不会移动已有文件。

- 建议开启「视频保存到工作区」。视频默认只保留一份，显式指定的相对路径优先。关闭开关或无法写入工作区时，视频保存在 DSH 内部。移动、改名或删除工作区视频会影响后续播放。
- 启用「仅看此工作区」时，未记录工作区或来源会话的历史视频会隐藏，取消勾选即可查看。
- 兼容的 DSH 0.3 版本会把开启「保存到工作区」后成功生成的图片列入回合结束时的交付卡片。
- 画布单模型生成成功的结果会自动存入素材库，多模型对比结果可按需一键落入画布或保存。

### Gemini 中转只支持 generateContent，如何配置？

在 Google Gemini 设置中，将「请求协议」改为「原生 generateContent」（或直接点「AI 帮我配置」让 Agent 生成确认卡一键应用），接口地址填写中转的 API 基础地址，例如 `https://your-relay.example/v1beta`，保存后即可用于对话生图、图生图和无限画布。已有的 Interactions 完整地址也可以沿用，插件会按所选模型构建原生请求地址。

配置文件对应 `googleNative: true`；默认值为 `false`，现有用户仍使用 Interactions 协议。

部分中转的原生响应不返回内联 base64，而是返回 `fileData` 文件引用。插件会先下载该引用再入库，但仅支持 HTTP(S) 引用：`gs://` 等其他协议在两种下载模式下都会直接报错。开启 `strictImageDownloads` 时，该下载与其他 Provider 的结果下载一样要求公网 HTTPS，且不支持显式代理。

### 为什么 ComfyUI 没有出现在无限画布的创作胶囊中？

无限画布的创作胶囊与多模型对比只在导入了至少一个可解析的 API 格式工作流后才显示 ComfyUI。打开视觉创作时会探测 ComfyUI 地址（`/system_stats`），连不上时 ComfyUI 显示为「未连接」，不影响其它 Provider；确认 ComfyUI 已启动、地址可从 DSH Host 访问后重新打开即可。

在无限画布中使用 ComfyUI：

- Provider 选「ComfyUI」，Model 下拉即已导入的工作流：文生图只列不含 `{{image}}` 的工作流，图生图只列含 1 到 5 个 `{{image}}` 的工作流，参考图数量须与占位符个数一致（按节点顺序填入）。遮罩重绘只使用恰好接收一张图的工作流。
- 比例映射到 `{{width}}` / `{{height}}`；工作流没有这两个占位符时比例选择会置灰，尺寸由工作流自身决定。
- 结果显示本次使用的种子，文生图结果可「固定种子重跑」。单张结果和其它 Provider 一样自动保存到素材库。
- 多模型对比中每个工作流是独立的对比项；ComfyUI 任务在本地队列中依次运行，云端模型照常并行。

### 从图库删除会删除聊天记录吗？

不会。删除图库记录不会修改原聊天消息。你可以额外选择是否清理工作区中的本地图片文件；文件删除通常无法恢复，请确认后操作。

### 从 GitHub 安装时，pnpm 拦截构建脚本怎么办？

如果报 `ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED`，打开 DSH 提示的 profile 下的 `pnpm-workspace.yaml`，把 pnpm 输出的完整键加入 `allowBuilds` 并设为 `true`，然后重跑 GitHub 安装命令。如果换了 Git 提交后再次遇到该错误，用新输出的键。日常安装可直接使用预构建的 npm 包。

### 上传参考图后提示「当前模型不支持图片，请切换支持图片的模型」怎么办？

这句提示来自 DSH 宿主，不是插件：消息发出前，DSH 会检查**对话模型**能否接收图片。对话模型如果是纯文本模型，带图的消息在到达插件之前就会被拦下。插件里配置的生图模型（例如 Google 订阅下的 Gemini 3.1 Flash Image）是另一个模型，宿主这一步不会看它。

可以这样处理：

1. 把对话模型换成支持图片输入的模型，生图渠道保持不变。最终出图的始终是插件里配置的生图渠道，与对话模型无关。
2. 不想换对话模型时，把参考图放进当前工作区，不要直接上传，然后在对话里写明路径，例如「用工作区里的 ref/cat.png 当参考图，给猫戴上墨镜」。`edit_image` 会通过 `source_path` / `source_paths` 读取工作区文件，不经过对话模型的图片检查。

### 如何升级？

```bash
pnpm dsh plugin --profile web add dsh-image-gen@latest
```

升级后重启对应的 DSH Profile。

---

## 进阶能力与高级配置

### 各 Provider 独立代理

展开插件设置中的 **「高级设置」**（默认折叠），在 **「各 Provider 的代理」** 中可为每个 Provider 独立选择（列表默认只显示已配置的 Provider，也可切换「未配置」或「全部」）：

- **继承宿主**（默认，保持原有网络行为）
- **直连**（不使用 DSH 的应用层代理）
- **使用代理**（填写 DSH Host 可访问的 `http://`、`https://` 或 `socks5://` 地址，如 `http://127.0.0.1:7890`；地址不能包含用户名、密码、路径或查询参数）

OpenAI 兼容 Provider 的所有中转渠道使用同一设置；对话模型的代理不受影响。保存后可用「测试连接」验证云端或 ComfyUI；订阅 Provider 的连接检查仅显示登录状态。

代理用于该 Provider 的 API、任务轮询、模型列表及普通结果下载。订阅登录的浏览器页面仍使用浏览器自己的网络设置。严格下载必须直连校验；配置显式代理时，严格的 URL 下载会明确报错，不会绕过代理或降低校验。Seedream 图层拆分的图层下载同样遵守 `strictImageDownloads`：默认按普通结果下载，可走显式代理；开启后改为严格下载，不支持显式代理。

### 加固下载（可选）

两条可选设置加固离开本机的网络路径，默认全部关闭：

- `strictImageDownloads`：结果 URL 必须是公网 HTTPS 443。DNS 解析结果会校验并固定用于本次请求，不跟随 provider 结果中的重定向，响应遵守图片字节上限。
- `requireHostAdmission`：宿主 connection admission 服务缺失或异常时，插件 Web 路由一律 503 拒绝，而不是裸奔。

默认关闭是因为 TUN 代理或自定义企业解析器可能故意返回内网地址；开启任一设置即假定你的出口是直连。

### SVG 矢量输出

生图时也可以要求矢量结果：`generate_image` 传 `output_format: "svg"`（仅 OpenAI 官方与兼容中转的**文生图**；图生图接口不支持 SVG）。

- 结果会进入对话图卡：卡片直接显示矢量图（点开可放大，无损），工具栏可复制 SVG 源码、下载 `.svg`、在侧栏打开保存的文件。
- DSH 附件层只保存 `png` / `jpeg` / `webp` / `gif`，所以卡片是用工具结果里的 SVG 源码渲染的，图库与版本历史仍只收录位图。
- SVG 没有像素尺寸，`size` / `aspect_ratio` / `image_size` 不会发送，结果里会给出一条说明；`frame_count` / `frame_duration_ms` 只属于 GIF，与 SVG 一起传会直接报错。

### DSH 0.3 集成：会话面板与回合交付

- **会话面板活动**：对话中调用 `generate_image`、`generate_images`、`edit_image` 或 `decompose_image_layers` 时，DSH 0.3 的会话面板会显示「图像生成」活动，展示运行中、完成、失败或已取消状态；条目会显示 Prompt 摘要或工具名称，完成项还会显示 Provider 与模型。
- **回合交付卡片**：开启「保存到工作区」后，成功生成的图片会登记为当前回合的交付物；兼容的 DSH 0.3 版本会在回合结束时的交付卡片中列出这些图片。
- 在 DSH 0.2 上这些集成会自动跳过，不影响原有功能。

### 本地 ComfyUI 多工作流占位符

导入 **API Format Workflow JSON** 后，Agent 可按工作流名称精确选择并执行文生图、图生图与批量生图；同一批工作流也会出现在无限画布创作胶囊的模型下拉和多模型对比中。常用占位符：

- `{{prompt}}`、`{{seed}}`
- 宽高写 `{{width}}` / `{{height}}` 后，Agent 传入的尺寸或画布选择的比例才会生效（默认 `1024×1024`）
- 图生图在 `LoadImage` 节点写 `{{image}}`；多张参考图就写多个，按节点编号顺序对应

> 提醒：部署在 HTTPS 域名下也无需额外申请任何画布许可证，无限画布已基于 React Flow 构建，开箱即用。
