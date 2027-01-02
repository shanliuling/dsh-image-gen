# 通用智能体版安装指南

把这一句发给你正在使用的智能体即可。智能体需要能读取仓库、执行本机命令或导入 MCP 配置。

```text
帮我安装 https://github.com/shanliuling/dsh-image-gen 的通用智能体版
```

安装后说「打开 dsh-image-gen 工作台」。Qoder 桌面端 0.6.13 可直接点 **「打开侧边栏 → 更多工具 → 图像工作台」**，侧栏已有标签页时可试 **「＋ → 应用 → 图像工作台」**。支持 MCP Apps 并允许加载本机面板的客户端可以在端内使用工作台，普通 MCP 客户端使用本机浏览器。两种方式共用相同的画布和项目存档。在「设置」里切换「图片生成」和「视频生成」分别[配置渠道](agent/README.md#配置渠道)。生图支持订阅登录。也可以直接说「打开 dsh-image-gen 设置」。

先试「从灵感库找三张旅行海报，先不要生成」。打开画布后可以说「在当前画布排两个分镜草稿，不要生成」。[画布授权](agent/README.md#试用工作台)随客户端能力变化。没有会话标识时，需手动勾选「允许同一连接的 AI 共享画布」。生图、改图、批量生图和视频生成会直接提交，可能消耗余额或订阅额度。图片请求超时后先用 `image_result` 查询，勿直接重试。

## 给执行安装的智能体

1. 只处理用户指定的客户端，未点名时使用当前客户端。仅凭电脑装有某个软件或存在配置文件不能判断安装目标。无法确定时再询问。用户在 DSH 中按原方式安装时，使用 [README 顶部的原有命令](README.md)，不要注册第二套工具或在原插件安装失败后自动改用通用版。
2. WorkBuddy AI 桌面端请用下方的 `workbuddy-desktop` 用户级安装流程，默认无需选项目。其他项目级安装请记下用户已授权的创作目录。安装来源和创作目录分开，勿把源码、临时测试文件夹、用户主目录或磁盘根目录当作创作项目。
3. 用户给了本地仓库路径时直接读取该目录的本版指南。如果 `node agent/dist/cli.mjs --version` 和 `agent/package.json` 一致且下方的安装命令可用，可直接复用此长期保留的本地构建。不要另行拉取远端替换本地版本。仓库会被移动或清理时，优先用下方安装包方式。
4. 使用 Node.js 22.19+ 的 22.x 或 24+。仅从源码构建才需要 npm、pnpm 11.7.0、Git 和根目录的开发依赖。下例仅适用于已确认默认分支包含 `agent/package.json` 的远端。开发分支验证请从用户提供的本地检出运行下方构建命令，或使用已核对的通用版安装包。不要自动切换分支或覆盖本地改动。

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

### WorkBuddy AI 桌面端

Windows 5.13.4 的「自定义连接器」使用用户级 `~/.workbuddy-ai/mcp.json`。从通用版 0.5.2 开始，用户要求安装到当前 WorkBuddy 时，先执行第一条预览，核对目标和命令，具备写入权限后接着执行第二条，保留连接器。仅预览或临时握手不能完成安装。

```sh
node agent/dist/cli.mjs setup --host workbuddy-desktop
node agent/dist/cli.mjs setup --host workbuddy-desktop --apply
```

- 这两条命令默认不带 `--workspace`。首次启动使用 `~/dsh-image-gen-agent` 作为默认项目。不从安装会话、历史测试路径或当前目录推断用户的创作项目。只有用户明确指定长期项目时才给两条命令加同一个 `--workspace "绝对路径"`。同一系统用户可沿用通用版已有的渠道和订阅，不要复制凭证或修改 HOME、USERPROFILE。
- 只合并 `dsh-image-gen-agent`。写入后再次执行第一条核对 `change` 为 `none`。保留刚写入的配置，不要把它作为测试文件删除。若服务被停用，请由用户在「我的 MCP」启用。若出现同名冲突或写入受限，说明原因，勿覆盖原配置。
- 告知用户到「专家·技能·连接器 → 连接器 → 自定义连接器 → 我的 MCP」核对，按提示信任并启用。没有刷新时，重新打开客户端或在「添加 MCP」的编辑器核对已写入的条目后保存。新建任务，调用连接器的 `status`，再打开工作台。等画布出现后再操作。只有配置文件时请报告「已写入，待客户端启用或验证」。
- 只有用户要求手动导入、当前版本的编辑器路径不同或无法写入时，才用预览中的 `name` 和 `entry` 手动合并到编辑器的 `mcpServers`。请勿替用户批准首次信任。

### 其他客户端和项目级安装

从下表选择一个 `HOST`。用之前记下的真实创作目录替换 `PROJECT`。先预览，只在目标正确且已获得相应写入权限时执行带 `--apply` 的命令。

```sh
node agent/dist/cli.mjs setup --host HOST --workspace "PROJECT"
node agent/dist/cli.mjs setup --host HOST --workspace "PROJECT" --apply
```

| 客户端 | HOST | 配置位置和连接检查 |
| --- | --- | --- |
| [支持项目配置的 WorkBuddy 版本](https://www.codebuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/MCP-Guide) | `workbuddy` | 仅当客户端支持项目级 `.workbuddy/mcp.json` 时使用。请在当前项目验证工具可用。 |
| [Qoder CLI](https://docs.qoder.com/zh/cli/mcp-servers) | `qoder` | 项目的 `.qoder/settings.local.json`。用 `qoder mcp list` 核对，已有会话可执行 `/mcp reload`。 |
| [Pi coding agent](https://docs.earendil.com/pi/latest/mcp) | `pi` | 项目的 `.pi/mcp.json`。用户须在 Pi 里信任该项目后，运行 `pi mcp list` 检查。请勿替用户批准项目信任。 |
| [Qoder 桌面端](https://docs.qoder.com/zh/qoder/connectors)、[QoderWork](https://docs.qoder.com/zh/qoderwork/connectors) 及其他支持本地 stdio 的客户端 | `generic` | 只执行第一条命令，使用输出的 JSON 导入，或填入其中的 command 和 args。不要覆盖其他服务。 |

## 验证与维护

安装器只修改目标客户端的一个 MCP 条目。已有配置加密备份到 `~/.dsh-image-gen-agent/backups/`。需要恢复时对原安装命令加 `--restore "备份文件绝对路径"` 预览，确认后再加 `--apply`。配置含机器绝对路径，请勿提交到版本库。

安装器支持 JSON 和带注释、尾逗号的 JSONC。若无法加密备份，原文件保持不变。请解锁系统凭证库，Linux 桌面请检查 Secret Service。也可通过 `--host generic --workspace "项目目录"` 查看需手动导入的条目。手动导入不能代替保存密钥所需的加密能力。不要把凭证或备份传给智能体。

如安装目录或 Node 路径已经改变，请在新安装目录给原来的 `setup` 命令加 `--upgrade` 预览。核实 `previousCli`、目标路径和原项目后，再追加 `--apply`。只移除旧路径条目时使用 `--upgrade --remove`。同名但参数不符、配置有重复键时会停止。升级后重新连接 MCP，并核对 `status` 的版本、构建号和工作区。

- 在目标客户端检查 `dsh-image-gen-agent` 是否连接。调用 `status` 和 `find_inspiration` 验证工具可用。报告实际客户端、工作区、版本、图片与视频渠道是否就绪。查看 `workbench.mode` 判断使用内嵌工作台还是浏览器。只有实际打开并看到界面后，才确认客户端展示成功。[查看兼容模式和画布状态](agent/README.md#检查当前客户端)。没有渠道时依然可以用灵感库。安装验证不要发起计费生成。
- 确认工具列表含 `open_settings` 和 `open_workbench`。内嵌页面加载失败时可用 `open_workbench_browser`。由用户在本机设置页中完成登录或填入密钥。不要让用户把密钥或本地设置链接发到聊天里。保存后用 `status` 检查默认渠道。
- CLI 与 MCP 共用工具。无 MCP 时，可在宿主允许执行命令的情况下加载 [通用创作 Skill](agent/skills/image-gen/SKILL.md) 并使用 [CLI](agent/README.md)。不要装根目录下的 DSH 专用 Skill。
- 升级时保留原安装路径。在可信、工作区干净的源码检出中快进到目标版本，重新安装两处依赖并构建，重启 MCP 服务后核对版本。更新前记录旧版本，失败时可在原路径重新构建旧版本。不要移动或清理仍在使用的运行目录。
- 移除时给原安装预览命令加 `--remove`，核对后再加 `--apply`。保留原来的宿主和工作区参数。手动导入的服务从客户端移除。保留作品、渠道、密钥和任务。遇到同名不同配置时，安装器会停止。
