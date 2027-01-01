# 通用智能体版安装指南

把这一句发给你正在使用的智能体即可。智能体需要能读取仓库、执行本机命令或导入 MCP 配置。

```text
帮我安装 https://github.com/shanliuling/dsh-image-gen 的通用智能体版
```

安装后说「打开 dsh-image-gen 工作台」。Qoder 桌面端 0.6.13 可直接点 **「打开侧边栏 → 更多工具 → 图像工作台」**，侧栏已有标签页时可试 **「＋ → 应用 → 图像工作台」**。支持 MCP Apps 并允许加载本机面板的客户端可以在端内使用工作台，普通 MCP 客户端使用本机浏览器。两种方式共用相同的画布和项目存档。在「设置」里切换「图片生成」和「视频生成」分别[配置渠道](agent/README.md#配置渠道)。生图支持订阅登录。也可以直接说「打开 dsh-image-gen 设置」。

先试「从灵感库找三张旅行海报，先不要生成」。打开画布后可以说「在当前画布排两个分镜草稿，不要生成」。[允许 AI 操作画布](agent/README.md#试用工作台)默认开启，手动关闭后按项目记住。生图、改图、批量生图和视频生成会直接提交，可能消耗余额或订阅额度。

## 给执行安装的智能体

1. 只处理用户指定的客户端，未点名时使用当前客户端。仅凭电脑装有某个软件或存在配置文件不能判断安装目标。无法确定时再询问。用户在 DSH 中按原方式安装时，使用 [README 顶部的原有命令](README.md)，不要注册第二套工具或在原插件安装失败后自动改用通用版。
2. 记下用户已授权的创作项目绝对路径。无项目时请用户选一个目录。将运行程序放在项目之外、用户独有的固定目录下。勿把源码目录、整个用户主目录或磁盘根目录当创作项目。
3. 使用 Node.js 22.19+ 的 22.x 或 24+，以及 npm、pnpm 11.7.0 和 Git。从仓库构建时需要根目录的开发依赖。下例在用户选择的长期存放目录中执行，已有检出时先核对来源与本地改动，避免覆盖。

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/shanliuling/dsh-image-gen.git image-gen-runtime
cd image-gen-runtime
git sparse-checkout set agent src
pnpm install --frozen-lockfile --ignore-scripts
npm ci --prefix agent --ignore-scripts
npm run --prefix agent build
```

若已经拿到通用版的 `.tgz`，只需 Node.js 和 npm。在单独的空目录运行 `npm install --ignore-scripts <安装包绝对路径>`，将下文的 `agent/dist/cli.mjs` 改为 `node_modules/dsh-image-gen-agent/dist/cli.mjs`。勿将根包作为 MCP 或 Pi 扩展安装。

## 接入当前项目

从下表选择一个 `HOST`。用之前记下的真实创作目录替换 `PROJECT`。先预览，只在目标正确且已获得相应写入权限时执行带 `--apply` 的命令。

```sh
node agent/dist/cli.mjs setup --host HOST --workspace "PROJECT"
node agent/dist/cli.mjs setup --host HOST --workspace "PROJECT" --apply
```

| 客户端 | HOST | 配置位置和连接检查 |
| --- | --- | --- |
| WorkBuddy AI 桌面端 5.13.4（Windows） | `generic` | 只执行预览命令，按下文导入「自定义连接器」。在「我的 MCP」中检查启用状态。 |
| [支持项目配置的 WorkBuddy 版本](https://www.codebuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/MCP-Guide) | `workbuddy` | 仅当客户端支持项目级 `.workbuddy/mcp.json` 时使用。请在当前项目验证工具可用。 |
| [Qoder CLI](https://docs.qoder.com/zh/cli/mcp-servers) | `qoder` | 项目的 `.qoder/settings.local.json`。用 `qoder mcp list` 核对，已有会话可执行 `/mcp reload`。 |
| [Pi coding agent](https://docs.earendil.com/pi/latest/mcp) | `pi` | 项目的 `.pi/mcp.json`。用户须在 Pi 里信任该项目后，运行 `pi mcp list` 检查。请勿替用户批准项目信任。 |
| [Qoder 桌面端](https://docs.qoder.com/zh/qoder/connectors)、[QoderWork](https://docs.qoder.com/zh/qoderwork/connectors) 及其他支持本地 stdio 的客户端 | `generic` | 只执行第一条命令，使用输出的 JSON 导入，或填入其中的 command 和 args。不要覆盖其他服务。 |

**WorkBuddy AI 桌面端**　打开「专家·技能·连接器 → 连接器 → 自定义连接器 → 添加 MCP」。查看编辑器标出的配置路径，Windows 5.13.4 实测为 `~/.workbuddy-ai/mcp.json`，该文件是用户级配置。把预览结果中的 `dsh-image-gen-agent` 合并到现有 `mcpServers`，保留其他服务。点「保存」，返回「我的 MCP」。如提示首次信任，由用户本人核对本机命令和路径后决定是否信任并启用。新对话调用 `status` 确认当前工作区。仅在编辑器看到 JSON 或看到服务名称，仍可能未启用。

默认保留预览里的项目绝对路径。若用户要按本地项目切换，且 WorkBuddy 在项目目录启动服务，可把 `args` 中 `--workspace` 后的值改成 `.`，在「设置 → 文件存储」选「跟随智能体工作区」。在「开发」模式选好本地项目，新建任务后先用 `status` 核对 `workspace`、`storage.images` 和 `storage.videos`。如果指向应用安装目录或其他项目，先恢复项目绝对路径。没有本地项目时请勿采用这个写法。

项目级安装器只修改选定项目的一个 MCP 条目。原配置加密备份到 `~/.dsh-image-gen-agent/backups/`。需要恢复时对同一项目和宿主加 `--restore "备份文件绝对路径"` 预览，确认后再加 `--apply`。配置含机器绝对路径，请勿提交到版本库。如宿主限制写入、需要用户点击导入或重开会话，明确说明还差哪一步。

## 验证与维护

- 在目标客户端检查 `dsh-image-gen-agent` 是否连接。调用 `status` 和 `find_inspiration` 验证工具可用。报告实际客户端、工作区、版本、图片与视频渠道是否就绪。查看 `workbench.mode` 判断使用内嵌工作台还是浏览器。只有实际打开并看到界面后，才确认客户端展示成功。[查看兼容模式和画布状态](agent/README.md#检查当前客户端)。没有渠道时依然可以用灵感库。安装验证不要发起计费生成。
- 确认工具列表含 `open_settings` 和 `open_workbench`。内嵌页面加载失败时可用 `open_workbench_browser`。由用户在本机设置页中完成登录或填入密钥。不要让用户把密钥或本地设置链接发到聊天里。保存后用 `status` 检查默认渠道。
- CLI 与 MCP 共用工具。无 MCP 时，可在宿主允许执行命令的情况下加载 [通用创作 Skill](agent/skills/image-gen/SKILL.md) 并使用 [CLI](agent/README.md)。不要装根目录下的 DSH 专用 Skill。
- 升级时保留原安装路径。在可信、工作区干净的源码检出中快进到目标版本，重新安装两处依赖并构建，重启 MCP 服务后核对版本。更新前记录旧版本，失败时可在原路径重新构建旧版本。不要移动或清理仍在使用的运行目录。
- 移除时对同一目录和宿主运行 `setup --host HOST --workspace "PROJECT" --remove`，确认预览后再加 `--apply`。手动导入的服务从客户端移除。保留作品、渠道、密钥和任务。遇到同名不同配置时，安装器会停止。
