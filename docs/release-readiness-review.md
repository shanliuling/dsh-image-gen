# dsh-image-gen 发版准备状态审查与交接

这份文档是本次大版本发版的当前状态记录和后续交接，取代 [`docs/agent-handoff-issue-fixes.md`](./agent-handoff-issue-fixes.md)。它区分：已解决并验证、已解决但缺少真实环境验证、部分解决、尚未实现。所有结论以代码、测试、CI 和可复现证据为准。

最后更新：2026-12-21，分支 `codex/fix-209-211`，PR [#222](https://github.com/shanliuling/dsh-image-gen/pull/222)（目标分支 `feat/video-generation`）。本轮新增提交保留在本地，待用户检查后再推送。

## 一、结论速览

| Issue | 状态 | 说明 |
|---|---|---|
| #209 原图保存 | 已解决，隔离真实宿主实测通过 | 订阅渠道也已补上；vault 无容量上限是遗留尾巴 |
| #211 语言回退 | 已解决，俄语宿主实测通过 | Studio 服务端报错文案仍是硬编码中文（小） |
| #213/#217 DSH_HOME | 已解决，实测通过 | 5 份路径解析已合并为一处，规则与宿主一致 |
| #216 Seedream output_format | 已解决，仅有模拟测试 | 没有真实方舟 Key，发版说明需标注未实测 |
| #221 模型发现 | 已解决，实测通过 | 官方渠道类似的窄过滤未动（issue 范围外） |
| #220 视频安全 / 远端任务恢复 / 重复付费 | **已解决，真实付费渠道实测通过** | 见第三、四节，含重启恢复演练 |
| #214 灵感库代理 | 已解决，模拟代理路由测试通过 | 刷新与图片请求复用 OpenAI Compatible 行的 Provider 代理，并在失败时返回上游主机 |
| #212 侧边栏工作台状态 | 已解决，类型检查与会话测试通过 | 侧边栏页签、画布表面、缩放和偏移随工作台会话恢复 |
| #218 图库记录只存在浏览器 | 已解决，真实宿主 ego-browser 验证通过 | 进程镜像记录在 `~/.dsh/image-gen/gallery/`，删除墓碑在对应目录 |
| #208 灯箱缩放 / #207 / #189 / #128 / #69 | 本次不做 | 用户已确认 |

## 二、已完成的修复（本轮新增提交已提交，待用户检查后推送）

### `6043251` 视频渠道冲突与严格下载回归

- 两个视频渠道共用一个凭据槽时，过去每轮对话都会在组装系统提示词时崩溃，且 Studio 渠道列表返回 500。现在只拦截冲突的渠道并写明原因。
- 严格下载扩展到同源后误伤 ComfyUI 和局域网中转站（已付费结果拿不到）。现在不带凭据的 ComfyUI 不受限；严格下载与代理、端点不兼容时在付费提交之前就拒绝。
- 连接测试和保存时写明具体失败原因（需要 HTTPS / 凭据槽冲突）。
- 顺带：方案任务显示下载量、图库错误提示自动消失、Gemini Omni 只能选 16:9 / 9:16。

### `e58cdf0` Seedream 重试与模型分类（#216、#221）

- `output_format` 只发送给 Seedream 5.x。`ep-` 推理接入点被方舟以 400 拒绝时去掉该字段自动重试一次（400 表示没有生成，不会重复扣费）。
- 拉取模型分"已识别 / 未识别"两组，未识别可手动选用，不再污染工作台下拉框和保存的设置。

### `7a18eaf` 订阅渠道原图与 DSH_HOME 统一（#209、#213）

- Studio 订阅渠道（Grok）也保存原图；5 份 DSH_HOME 解析合并为一处；测试全部在临时 DSH_HOME 下运行。

### `809f82d` 工作区原图与图库文件名

- Studio "保存到工作区"过去写入宿主归一化后的压缩图，现在优先写 vault 原图（实测 4096×4096 字节一致）。
- 图库下载文件名从 150+ 字符缩短为 `dsh-<渠道>-<id 前缀>-<sha 前缀>.png`。

### `d8e12aa` 视频凭据槽清理

- 被替换的旧密钥和孤儿槽位会被释放（尽力而为）；状态未知时替换写入全新槽位，绝不原地覆盖正在使用的密钥。

### `930798c` 远端视频任务恢复——核心修复，见第四节

### `5367451` 本文档

### `bb8b93c`、`b988d79`、`3261e16` 图库元数据进程镜像（#218）

- DSH 进程在 `~/.dsh/image-gen/gallery/` 保存图库元数据副本，浏览器端 IndexedDB 仍保留快速访问路径。
- 删除记录写入墓碑，避免旧浏览器或旧会话重新导入已删除记录。
- 新增同步路由和服务端覆盖，图片二进制继续使用附件与原图保险库。

### `ecb6d58` CodeRabbit #220 遗留项

- MP4 时长读取视频轨，拼接最后一段音频允许画面切点落在下一 AAC 帧之前。
- ComfyUI Preview 节点不再掩盖未知视频保存节点，重新生成卡片保持挂载。
- ZIP 进度增加心跳、成功/跳过计数，图片模型列表读合并写入串行化。

### `5af6239`、`7a2c914` 候选 issue 收尾

- #214 灵感库刷新和图片代理复用 OpenAI Compatible Provider 代理，错误包含失败主机。
- #212 侧边栏页签和 Studio 视图状态在离开再返回后恢复。

### `04a61dd`、`0ece3aa` PR #219 文档同步

- README 中补充 DSH 0.3 会话交付、当前 Studio 保存行为、Wan 2.7 和高级设置说明。

### `778c5b4` 回归修复

- 隐藏的图库重新生成卡片继续挂载，避免混合素材列表在重新生成后重复渲染。

## 三、验证证据

### 自动化

- `pnpm test`：**1723 通过，4 跳过**（115 个文件），含新增 `tests/video-resume.spec.ts` 9 个恢复路径测试。
- `pnpm run typecheck` 干净，`pnpm run build` 通过，`pnpm run test:package` 通过，`git diff --check` 干净。
- `test:package` 的独立安装检查覆盖 Provider 代理、编辑模型和 SiliconFlow 格式、独立视频中转、原生 Google 协议以及宿主重启后的设置持久化。
- 用 ego-browser 在本地隔离宿主端口 2297 做了 #212 无生成回归：图片工作台 → 素材库 → 图片工作台往返后，活动页签仍为 `studio`，画布缩放从 `125%` 保持不变。整页刷新后重新打开视觉创作仍回到工作台，缩放按当前会话边界回到默认 `AUTO`。
- 关键安全性质有对照测试：恢复路径全程不提交新请求、endpoint 变更后拒绝恢复、上游 404/410/失败后清除记录。

### 真实付费渠道实测（Gemini Omni，2026-12-21，用户授权）

在真实宿主（端口 2296，junction 加载工作目录新代码，真实 Google Key）用 ego-browser 实测：

**1. Omni 后台模式端到端（视频 #1，红球）**

- 提交 3 秒 9:16 视频 → 上游立即返回 interaction ID（`v1_...` 格式，证明 `background: true` 被真实 Gemini API 接受，而非同步回退）。
- 落盘记录内容完整：remoteId、endpoint、keyRef（GEMINI_API_KEY）、尺寸、时长、planId。
- 26 秒后完成：720×1280、3.029 秒、1,400,955 字节入库，sha256 记录，pending 记录按设计清除。

**2. 重启恢复演练（视频 #2，蓝色立方体）——核心证据**

- 提交后数秒、确认 pending 记录落盘后立即杀掉宿主进程（PID 强杀，模拟崩溃）。
- 宿主停机约 90 秒，期间上游在 Google 服务器上继续生成直至完成。
- 重启宿主、打开视频工作台 → 自动恢复机制拾起任务，**只轮询和下载已受理的 interaction，没有发出任何新的生成请求**。
- 结果：视频完整入库（720×1280、3.029 秒、1,533,751 字节，`elapsed: 135` 秒含停机时间），plan 记录 `status: completed / progress: 100`，pending 目录清空，工作台预览可播放，下载链接正常。
- 字节数与视频记录一致的工作区文件存在于 `E:\A_github\OpenRoutine\dsh-image-gen\videos\`。
- **费用：两段 3 秒视频，无重复扣费**（恢复路径结构上不可能重复提交，行为上也只产生了一条视频记录）。

### 隔离真实宿主实测（本机模拟渠道，零费用，2026-12-20）

在独立 DSH 实例（临时 DSH_HOME、本机模拟 4K 渠道）用真实浏览器实测：

| 项目 | 结果 |
|---|---|
| #221 拉取模型 | "找到 2 个生图模型，另有 2 个未识别模型"；未识别可选用并成功出图 |
| #209 原图 | 图库下载字节与渠道返回的 4096×4096 PNG 完全一致（sha256 相同） |
| 工作区保存 | 修复后写入的也是 4096×4096 原图 |
| #213 删除清理 | 勾选"同时清理工作区文件"后工作区文件和 vault 原图都被删除 |
| #211 语言 | DSH 切俄语后插件界面显示英文，无中文残留 |
| 视频 HTTPS 校验 | `http://` 视频接口保存被拒并提示，凭据未写入 |

### 没有真实环境验证的部分

- **#216**：需要火山方舟 Key。发版说明标注"未经真实方舟验证"。
- **Grok 订阅图片链路**：未测。注意 Grok 最大出 2K，在宿主 2048 归一化上限以内，不会触发 vault 原图路径，测了也只能算冒烟。
- **多镜头影片的分镜级恢复**（部分分镜完成时重启）：测试覆盖，真实渠道未演练（成本高，机制与单段相同）。

## 四、重复付费防护的设计（已实测）

1. **提交即落盘**：上游任务 ID 一返回就写入 `~/.dsh/image-gen/video-pending/`（原子写入、0600、7 天过期）。记录含 endpoint、keyRef、prompt、尺寸、分镜归属、目标位置。
2. **恢复只跟踪、不提交**：`resumeVideo` 用记录的 ID 轮询和下载，多镜头在分镜齐全时只拼接。从未提交过的分镜不会被补交，明确报告"请只生成缺失的分镜"。
3. **endpoint 钉死**：渠道当前 endpoint 必须与提交时一致，密钥不会因配置变化被发往别处；同 endpoint 换 key 不影响恢复。
4. **入口**：`video_result` 自动重新跟踪；方案卡片和工作台有"继续完成（不重新生成）"按钮；工作台首次加载自动拾起所有已受理工作；方案读取时自动恢复。
5. **记录清理**：入库后删除；上游明确失败或 404/410 时删除。
6. **Omni 后台模式**：`background: true` 提交立即拿 interaction ID；endpoint 拒绝时回退同步模式并标记 `ephemeral`（不写恢复记录，不做虚假承诺）。

### 已知边界

- 提交请求本身超时（上游可能已受理但 ID 没拿到）无法恢复——不知道 ID 无从跟踪。固有边界。
- 免费层 Google Key 的 background interaction 只保留 1 天（付费层 55 天）。过期后上游 404，记录按不存在清理，行为正确。

## 五、后续收尾状态

1. **#218 最小版**：已完成并用 ego-browser 验证跨浏览器恢复和删除同步。真实 vault 中的十个历史测试垃圾文件仍按用户决定保留。
2. **CodeRabbit #220 遗留项**：七项已逐条复核并修复有效项，定向测试和类型检查通过。
3. **#214**：已完成。灵感刷新与图片请求可复用 OpenAI Compatible Provider 代理，失败响应包含上游主机信息。
4. **#212**：已完成。侧边栏页签和 Studio 画布视图状态保存在本地工作台会话中。
5. **发版收尾**：README、英文 README、providers 文档和版本号已更新，发布说明已写入 `docs/releases/v0.13.1.md`。`test:package` 仍需最终执行。按用户要求，本次不发布、不合并、不关闭被取代的 PR。

## 六、需要用户决定的事项

1. ~~重启 2296~~ / ~~真实 Omni 验证~~ —— 已完成（验证时 2296 本来就没在跑，无中断成本）。
2. **是否删除真实 vault 里的 10 个测试垃圾文件**（`C:\Users\13629\.dsh\image-gen\vault`，3–68 字节，测试隔离修正前写入；`.refs.json` 未受影响）。
3. **发布、合并和关闭 PR** —— 用户要求留到明天检查，本次不执行。

## 七、交接给下一个智能体

### 环境状态

- **宿主正在运行**：端口 2296，从 `E:\A_github\deepseek-harness` 以 `pnpm run start:web --port 2296 --no-open` 启动，加载 junction 到 `E:\A_github\dsh-image-gen` 的新代码。启动 shell 属于上个会话，如需重启直接杀监听 2296 的 node 进程再用同一命令拉起。每次启动打印新 token URL（输出在 `C:\Users\13629\AppData\Local\Temp\dsh-e2e\host-2296.log`）。
- **用户的真实配置**（`C:\Users\13629\.dsh\profiles\web\cordis.patch.yml`）：图片 provider grok-sub；视频 videoSource google / gemini-omni-1.2-flash；另有 openai-compat 中转 `https://142.86.2.135.sslip.io/v1`（muse 模型）。`saveToWorkspace: false`。
- **验证残留物**（用户可查可删）：两段 3 秒测试视频在素材库、视频历史、`E:\A_github\OpenRoutine\dsh-image-gen\videos\`（红球 `43fd204a…`、蓝立方体 `eaa821f3…`）。
- **测试基建**：`C:\Users\13629\AppData\Local\Temp\dsh-e2e\` 有 ego-browser 脚本（`v-01..v-10.mjs`）和 fake-relay.mjs；`Temp\dsh-review\` 有审查期间的复现测试。ego-browser 已把验证页 `p1` 留给用户。
- 未跟踪文件 `docs/muse-subscription-research.md` 非本次产物，不要误提交。

### 工作方式约束

- 不使用真实 API Key、不触发真实付费生成——除非用户明确授权（本次 Omni 验证即用户授权后进行的，花费为两段 3 秒视频）。
- 真实验证用 ego-browser（技能在 `C:\Users\13629\.agents\skills\ego-browser`）；PowerShell 下用 UTF-8 `.mjs` 文件方式跑脚本。
- 测试必须全部在临时 DSH_HOME 下跑；仓库已有 `tests/` 级别的隔离基建。
- 提交拆分：每个提交独立可编译；`git diff --check` 必须干净；提交信息写"为什么"。
- CI 在 Ubuntu + Windows 双平台跑 typecheck/test/build/pack:check/test:package。

### 关键代码索引（恢复机制）

- `src/video-pending.ts`：落盘记录的读写、TTL、`pendingWork` 判定。
- `src/video-tools.ts`：`generate`（提交+落盘）、`track`（只跟踪）、`resumeVideo`（恢复入口）、`videoRunner`（新鲜提交与恢复共用）。
- `src/video-plans.ts`：方案的 resume action 和读取时自动恢复。
- `src/video-studio-route.ts`：工作台 `?resume=` 端点和首次加载自动 `recover()`。
- `src/video-omni.ts`：Gemini Omni 后台模式 + 同步回退。
- `src/client/video-plan-card.tsx` / `video-studio.tsx`：UI 恢复按钮。
- `tests/video-resume.spec.ts`：恢复路径的 9 个测试，是理解机制最好的入口。

## 八、环境注意事项

- 隔离测试实例（2297）和本机模拟渠道已停止；如需重建，`Temp\dsh-e2e\` 里有完整脚本。
- 测试基础设施已修正为只写临时 DSH_HOME；真实 vault 的 10 个垃圾文件待用户确认删除（第六节第 2 条）。
- 宿主 Node 版本 v22.21.0 低于 harness 声明的引擎要求（^24.22.3），目前仅有警告、运行正常；升级 Node 可消除。
