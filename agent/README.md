# dsh-image-gen-agent

在 Qoder、WorkBuddy、Pi 等支持本机 MCP 的智能体中使用图像工作台。通用版从同一仓库的 `src/` 构建，运行时无需安装 DSH。DSH 用户继续用原来的 npm 插件。详见[安装指南](../INSTALL.md)。

## 试用工作台

连接 MCP 后对智能体说 **「打开 dsh-image-gen 工作台」**。Qoder 桌面端 0.6.13 可直接点 **「打开侧边栏 → 更多工具 → 图像工作台」**。若侧栏已有标签页，点 **「＋ → 应用 → 图像工作台」**。同一套界面包含无限画布、灵感库、角色参考、素材库、收藏和视频工作台。进入「设置」可切换图片和视频配置。试用灵感库、画布和分镜草稿无需密钥。

工作台会根据客户端声明的 MCP Apps 能力选择打开方式。普通 MCP 客户端使用本机浏览器。如果内嵌页面加载失败，可以点页面里的浏览器按钮，或请智能体调用 `open_workbench_browser`。打开位置和结果卡片能否显示由客户端决定。客户端和 MCP 服务需在同一台机器上。

1. 打开工作台并保留画布标签页。「允许 AI 操作画布」默认开启。AI 可以查看当前画布和相关图片、修改草稿、连接节点。取消勾选即可关闭，当前项目会记住你的选择。
2. 试说「在画布上给我排两个春日山谷的分镜，先不生成」。检查首帧、镜头提示词和连线，必要时在画布里撤销。
3. 选择将创作需求交给对话后，检查输入框里的草稿提示。若未自动填入，回到**打开这个页面的对话**说「读取工作台草稿」。参考图会复制到工作区的 `image-gen/references/`。草稿只在本次本地服务中保留，不会自动发送消息。
4. 生图、改图、批量生图和视频生成都会直接向已配置的渠道提交提示词及参考素材，可能消耗余额或订阅额度。插件不再弹出二次确认。客户端自身的工具审批仍由客户端控制。只想先做草稿时，请明确说「先不要生成」。
5. 保持画布打开并授权，生成结果会送到画布。支持内嵌卡片的客户端可预览图片、点「查看视频进度」查询原任务并播放成片。重复查询同一任务不会重新提交。卡片加载失败时，可在素材库或已保存的文件中查看结果。

### 检查当前客户端

让智能体调用 `status`，查看 `workbench`。同一个安装包会根据连接能力选择界面。

| 返回值 | 用法 |
| --- | --- |
| `mode: browser` | 对话中可直接生图、改图、提交或查询视频、搜索灵感。打开工作台时使用本机浏览器。 |
| `mode: mcp-apps` | 客户端声明支持工作台，可以尝试在对话内打开。是否显示侧栏、卡片或播放器由客户端决定。 |
| `canvas: connected` | 画布已连接。`scope: conversation` 只允许当前会话，`connection` 则是整个 MCP 连接。 |
| `canvas: not_open / disabled / other_session` | 分别表示尚未打开、已手动关闭联动、另一会话正在使用。不要重复开窗或替用户开启权限。 |

普通 MCP 模式会随生图结果返回图片预览，单张最长边 1024 像素，批量最多返回 4 张缩略图。预览标为供用户查看，客户端仍可能将图片传给模型。缺少可选的图片处理组件或预览超限时仍返回文字结果。关闭「保存到工作区」后，使用返回的 `gallery:` 素材编号在同一项目继续改图。

遇到客户端兼容问题时，可在 MCP 的 `args` 末尾加上 `"--ui", "browser"` 强制使用浏览器工作台。再加 `"--no-preview"` 可关闭普通模式的生图预览。两项设置均需重新连接。主动调用 `view_canvas` 仍会向智能体提供授权画布的图片。

**授权范围**　工作台绑定安装时指定的 `--workspace`，切换聊天不会自动切换项目。画布加载完成后才会建立联动，单独打开设置或结果预览不会开启画布权限。关闭画布会结束这次联动，下次打开按该项目的开关设置恢复。同一 MCP 服务一次只允许一个面板操作画布。客户端提供会话标识时按会话校验，未提供时同一连接上的其他对话也可能访问授权画布。支持上下文更新的客户端可接收选中节点的 ID。关闭画布开关不会禁止独立的生图和视频请求。

Windows 可双击 `打开工作台.cmd`，或将创作文件夹拖到它上面。其他系统可运行 `node agent/dist/cli.mjs workbench --workspace "项目目录"`。省略目录时使用 `~/dsh-image-gen-agent`。单独启动的网页可以编辑同项目的存档，AI 联动请从智能体打开。避免多个窗口同时编辑同一张画布。发现存档冲突时会停止覆盖，请保留当前编辑并检查另一窗口。

## 配置渠道

也可说 **「打开 dsh-image-gen 设置」**，或在 Windows 双击 `打开设置.cmd`。终端可运行 `node agent/dist/cli.mjs settings`。未自动打开时，在自己的终端加 `--no-open` 取得一次性地址。不要把地址发到聊天里。使用期间保持服务运行，空闲 30 分钟后会关闭。

- **图片生成**　选择服务商，填写模型、服务地址和 API Key，再点「保存连接」。也可以展开 ChatGPT、Grok 或 Google 订阅并按页面提示登录。订阅权限由服务商决定。
- **视频生成**　使用独立的渠道、模型和密钥。只有明确点击复制时才会将支持的图片密钥复制到视频渠道。图片与视频都可以连接 ComfyUI。
- **验证**　分别在页面选择默认渠道。回到智能体说「检查生图和视频的默认渠道，先不要生成」。`status` 只核对本地配置，不会发起实际生成。未选默认且只有一个已就绪的渠道时，智能体可使用该渠道。

## 工具与文件

| 操作 | MCP 工具 |
| --- | --- |
| 打开设置、查看版本与工作区 | `open_settings`、`status` |
| 打开页面、读取用户交出的草稿 | `open_workbench` 可选 `tab` 为 `canvas`、`inspiration`、`gallery`、`favorites`、`video-studio`，另有 `workbench_draft` |
| 查看与修改画布 | `canvas_state`、`view_canvas`、`layout_canvas_storyboard`、`canvas_mutate`。已生成的素材请手动删除 |
| 灵感和封面 | `find_inspiration` 按关键词搜索，使用 `sourceId` 和 `caseId` 查看完整提示词。`compose_cover` 组合封面提示词 |
| 图片 | `generate_image`、`generate_images`、`edit_image`。改图使用有序的 `references` 或 `source: "canvas_selection"` |
| 视频 | `generate_video` 提交一次，保留 `taskId` 供 `video_result` 查询。结果未知时勿重复提交 |
| 自定义渠道 | `propose_custom_channel` 只预览旧版 CLI 渠道模板。原生会话内的配置卡片和自动发送消息依赖 DSH，在其他客户端需复制说明并自行确认 |

配置、密钥和订阅按本机系统用户共用，画布、收藏和素材记录按工作区绝对路径隔离。默认导出到项目的 `image-gen/images/` 与 `image-gen/videos/`，可在设置中修改。更改项目路径会切换存档。通用版不读取 DSH 的账号、设置和历史作品。

通用数据位于 `~/.dsh-image-gen-agent/`。API Key、订阅和安装器新建的备份由系统凭证库保护的随机密钥加密。凭证库不可用时会拒绝读写需要密钥的内容。无桌面环境可由用户自行管理环境变量 `IMGGEN_VAULT_KEY`，使用固定的 32 字节随机值的 Base64 编码。丢失或更换它将无法读取原有加密内容。请勿把它发给智能体。普通设置、作品、提示词与草稿是本地文件，避免共享数据目录。对拥有同一用户系统权限的程序，工作区隔离无法替代操作系统权限控制。

0.2 的 `configure` 配置仍可供旧脚本和 MCP 使用。旧版密钥及订阅文件成功读取时加密升级。旧版渠道不会自动写进新版工作台，可在新设置页重新配置。旧环境变量 `IMGGEN_<ID>_KEY` 仍优先于旧密钥文件。不要将密钥写入项目、渠道 JSON 或命令行参数。

## 开发验证

在仓库根目录执行，Node 版本使用 22.19+ 的 22.x 或 24+。

```sh
pnpm install --frozen-lockfile --ignore-scripts
npm ci --prefix agent --ignore-scripts
npm run --prefix agent typecheck
npm run --prefix agent test:package
```

测试会在临时目录安装真实 tarball，使用隔离项目和本机模拟服务验证 MCP、CLI、浏览器授权、内嵌面板握手、结果访问范围和文件存储，无需真实账号。通用版入口在 `agent/src/workbench.ts`，浏览器和内嵌面板共用 `agent/browser/main.tsx` 载入原版页面。`agent/src/apps.ts` 负责 MCP Apps 能力判断和资源声明。新增渠道或工作台功能应优先修改共享的 `src/`，仅在通用版补充宿主接口及工具参数映射。

灵感素材来源包括 [awesome-gpt-image-2](https://github.com/freestylefly/awesome-gpt-image-2)、[handraw-style](https://github.com/yang0/handraw-style) 和 [baoyu-cover-image](https://github.com/JimLiu/baoyu-skills)。
