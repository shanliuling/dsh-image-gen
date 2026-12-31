<div align="center">

<img src="docs/assets/readme/hero-zh.webp" alt="dsh-image-gen — DeepSeek Harness 原生 AI 视觉工作台" width="100%" />

<p><strong>简体中文</strong> · <a href="README.en.md">English</a></p>

# <img src="assets/dsh-image-gen-icon.jpg" alt="" width="52" height="52" align="middle" /> dsh-image-gen

### 把 DeepSeek Harness 变成你的原生 AI 视觉创作工作台

**免 API Key 订阅开画 · 任意生图 / 视频模型与 ComfyUI 随接随用（新中转 AI 自动适配）· 对话批量出图、无限画布精修到 AI 编排短片。**

<p>
  <a href="https://www.npmjs.com/package/dsh-image-gen"><img src="https://img.shields.io/npm/v/dsh-image-gen?style=flat-square&color=4f6ef7" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/dsh-image-gen"><img src="https://img.shields.io/npm/dm/dsh-image-gen?style=flat-square&color=10b981" alt="npm downloads" /></a>
  <a href="https://github.com/shanliuling/dsh-image-gen/stargazers"><img src="https://img.shields.io/github/stars/shanliuling/dsh-image-gen?style=flat-square" alt="GitHub stars" /></a>
  <a href="https://dshmarket.com/categories/workflow/"><img src="https://img.shields.io/badge/DSH%20Market-Workflow%20%E4%B8%8B%E8%BD%BD%E6%A6%9C%20%232-A45023?style=flat-square" alt="DSH Market Workflow 下载榜第 2 名" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache%202.0-f5c542?style=flat-square" alt="License: Apache-2.0" /></a>
  <a href="https://qm.qq.com/q/tSdwksCXrW"><img src="https://img.shields.io/badge/QQ%E7%BE%A4-2152028059-12B7F5?style=flat-square" alt="QQ 交流群 2152028059" /></a>
</p>

<p>
  <a href="https://trendshift.io/repositories/167406"><img src="https://trendshift.io/api/badge/repositories/167406" alt="GitHub Trending TypeScript 日榜第 8 名 · Trendshift" width="182" height="40" /></a>
  <a href="https://trendoday.com/github/repo/shanliuling/dsh-image-gen"><img src="https://trendoday.com/badge/github/repo/shanliuling/dsh-image-gen.svg" alt="GitHub Trending TypeScript 日榜第 8 名 · Trendoday" height="40" /></a>
  <a href="https://atomgit.com/shanliuling/dsh-image-gen"><img src="https://atomgit.com/shanliuling/dsh-image-gen/star/new_badge.svg" alt="AtomGit" height="40" /></a>
</p>

```bash
pnpm dsh plugin --profile web add dsh-image-gen@latest
```

</div>

## 💛 赞助商与合作伙伴

<sub>以下链接已明确标注为赞助或合作链接。点击完全自愿，优惠、奖励和服务条款以赞助商当前页面为准，不影响插件功能或 Provider 选择。</sub>

<table>
  <tr>
    <td width="50%" valign="top" align="center">
      <a href="https://go.open-design.ai/?utm_source=affiliate&utm_medium=creator&utm_campaign=affiliate_evergreen&utm_content=aff_093&ref=e8f677cf30674cdeb2cebbde5abfcaef"><img src="docs/assets/readme/opendesign-router-logo.svg" alt="OpenDesign Router" height="30" /></a><br />
      <sub><b>OpenAI 兼容多模态模型网关</b> · 插件设置内置快捷预设，该推广链接可能为项目维护提供支持</sub>
    </td>
    <td width="50%" valign="top" align="center">
      <a href="https://modelgo.ai/?utm_source=dsh-image-gen&utm_medium=sponsorship&utm_content=readme&campaign_id=dsh-image-gen&ad_group_id=readme"><img src="docs/assets/readme/modelgo-logo.svg" alt="ModelGo" width="38" height="27" /> <b>ModelGo</b></a><br />
      <sub><b>一个 API Key 调用 Claude / GPT / Gemini / DeepSeek 及多模态模型</b><br />🎁 注册 5 折 DeepSeek V4.1 Flash 1214 · 首充最高 $25 奖励</sub><br /><br />
      <a href="https://modelgo.ai/?utm_source=dsh-image-gen&utm_medium=sponsorship&utm_content=readme&campaign_id=dsh-image-gen&ad_group_id=readme"><img src="docs/assets/readme/modelgo-sponsor.webp" alt="ModelGo 赞助商宣传图" width="100%" /></a>
    </td>
  </tr>
</table>

## 核心能力

- **零门槛开画**：不用申请 API Key，登录你已有的 ChatGPT / Grok / Google 订阅就能直接生图。
- **全渠道随便接**：开箱内置主流图像、视频引擎和本地 ComfyUI；遇到任意新中转站或第三方接口，贴上公开 API 文档即可由 Agent 自动接好，自带 AI 排查修复与一键配置；改渠道参数前先列清改动让你确认，随时可撤销，密钥不出本机。
- **对话出组图，画布做精修**：一句话出 10 张统一画风组图，可以继续改图或直接转视频；点开无限画布还能多模型同屏 PK、草图成图，红笔圈哪改哪、一键区域消除等功能，圈外像素原样不动。
- **AI 帮你做短片**：助手自动铺最多 12 个分镜，审片时只重做不合格的镜头，你确认后才扣费；不用装 FFmpeg，约 1 秒无损拼成 MP4。
- **12,000+ 素材开箱即用**：970+ 图文案例、5,500+ 封面配方、6,000+ 角色参考，一键发到画布；还支持透明图层拆分、SVG 矢量直出、GIF 生成与逐帧重绘。

## 实机演示

<table>
  <tr>
    <td width="50%" valign="top">
      <b>对话内批量出图与生视频，一键滑出分屏画布</b><br />
      <sub>输入框旁秒切免 Key 订阅或任意图 / 视频模型，一句话多路并发出统一画风组图与视频，点右侧开关随时拉开分屏画布。</sub><br /><br />
      <img src="docs/assets/readme/demo-dock-chat.webp" alt="对话输入栏切免 Key 订阅批量出 4 张鲸鱼娘×奶龙图并拉出右侧视觉创作分栏" width="100%" />
    </td>
    <td width="50%" valign="top">
      <b>灵感首页：970+ 案例一键发画布做同款</b><br />
      <sub>内置图文案例、封面配方与角色参考，支持 4 种起步模式；挑中喜欢的直接发到画布做同款，或设为风格参考问 AI。</sub><br /><br />
      <img src="docs/assets/readme/demo-inspiration-canvas.webp" alt="灵感首页、顶部 5 视图切换与案例一键发到画布做同款" width="100%" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>无限画布精修：多模型同屏 PK · 红笔圈哪改哪</b><br />
      <sub>画布底部随时调参、快选收藏提示词与多模型同屏比图；支持草图成图、箭头 / 文字标注、红笔局部重绘与一键区域消除，圈外原样不动。</sub><br /><br />
      <img src="docs/assets/readme/demo-canvas-capsule.webp" alt="画布底部创作条收藏浮层、多模型对比、箭头文字标注与红笔圈选局部重绘" width="100%" />
    </td>
    <td width="50%" valign="top">
      <b>AI 当分镜导演：铺分镜 · 审片改单镜 · 1 秒拼 MP4</b><br />
      <sub>右侧展开内置 DSH 助手自动铺分镜草稿、看片只改废镜并弹出确认条（确认才扣费）；无需 FFmpeg，约 1 秒无损合成 MP4。</sub><br /><br />
      <img src="docs/assets/readme/demo-canvas-film.webp" alt="多工作区画布、右侧内置 AI 助手铺分镜、审片只改单镜与 1 秒无损拼 MP4" width="100%" />
    </td>
  </tr>
</table>

## 快速开始

1. **安装**（Node.js `^22.19.0` 或 `>= 24.0.0`）：在 DSH 根目录运行顶部命令，或直接发给 DSH Agent 替你装。
2. **连渠道**（左侧 **插件 → 已安装 → dsh-image-gen**）：点订阅「登录」0 Key 开画，或填 API Key 拉取模型；接新中转/调参数直接点 **「让 AI 自动适配新渠道 / AI 帮我配置」**，勾选 Diff 确认卡一键应用。

<p align="center">
  <img src="docs/assets/readme/demo-channel-ai.webp" alt="渠道设置与 AI 自动适配弹出勾选修改确认卡一键回写设置" width="82%" />
</p>

3. **试试这 3 句**：

```text
给《DSH 鲸鱼娘与奶龙的深夜修 Bug 日常》画 4 张连环梗图，统一 2D 日系动画风，16:9
在当前画布铺一支 18 秒的鲸鱼娘×奶龙短片分镜，3 个镜头，自动分区排版
用 Seedream 把这张海报拆成独立透明 PNG 图层
```

## 全渠道接入与引擎支持

内置主流官方渠道、订阅免 Key 与本地 ComfyUI，同时通过 Agent 读文档自动适配任意第三方新中转与自定义协议，不受预置列表限制：

| 接入方式 | 开箱内置与扩展能力 |
| :-- | :-- |
| **免 Key 订阅** | **ChatGPT** · **Grok** · **Google** 登录即用，零 API Key 成本 |
| **官方图像 & 视频引擎** | **Gemini**（Interactions / `generateContent`）· **OpenAI GPT Image**（支持 SVG / GIF / 透明背景）· **Seedream**（支持拆图层）· **通义 Qwen / Wan** · **xAI Grok** · **智谱 GLM-Image** · **火山 Seedance** · **可灵 Kling** · **Gemini Omni** |
| **任意中转 & 本地工作流** | **任意 OpenAI 兼容网关** · **任意第三方协议中转（Agent 读公开文档自动适配并实测连通）** · **本地 ComfyUI 多工作流** |

详细参数、独立代理（HTTP / HTTPS / SOCKS5）与防 SSRF 严格下载 → [Provider 配置参考](docs/providers.md)

<details>
<summary><strong>🛠️ 架构细节与 15 个原生 Agent 工具清单</strong></summary>

<br />

| 分类 | Agent 工具 | 能力与安全边界 |
| :-- | :-- | :-- |
| **图像与资产** | `generate_image` / `generate_images` | 单图或最多 10 张队列生图；支持位图、`gif`、原生 `svg` 与透明背景，单张失败隔离 |
| | `edit_image` | 多参考图编辑、遮罩重绘、GIF 逐帧拼图重绘；支持 `source_path` 供纯文本 LLM 驱动改图 |
| | `decompose_image_layers` | Seedream 5.0/5.5 拆图层，导出 `base.png` + 独立透明 PNG + 含坐标的 `manifest.json` |
| | `find_inspiration` | 检索内置 976 条图文案例快照库 |
| **视频与无损合成** | `plan_video` / `generate_video` / `video_result` | 带 `revision` 锁的分镜确认卡片；文生 / 首尾帧 / 参考图生视频与后台断点续查 |
| | `merge_videos` | 基于 `mediabunny` 的纯 JS 内存级 H.264/AAC 无损重封装（自动重写关键帧 SPS/PPS，零 FFmpeg 依赖） |
| **无限画布导演** | `canvas_state` / `view_canvas` | 读取画布 DAG 与 `stale` 标记，或截取选区 + 最多 4 张原图供 Agent 视觉审片（只读零扣费） |
| | `layout_canvas_storyboard` / `canvas_mutate` | 声明式分镜编译器（≤ 12 镜 / ≤ 8 角色卡）与增量审片批注（`review_note`），**Strictly Draft-Only 零自动扣费** |
| **自适应供应商** | `propose_custom_channel` / `propose_channel_update` | 读公开 API 文档生成自定义图/视频协议并实测，或输出不触碰密钥的可勾选 Diff 确认卡 |

- **底层机制**：SHA-256 内容寻址原图保险库（防宿主附件有损转码）· 服务端流式 ZIP 打包 · 工作区独立画布持久化 · 随包内置 2 个 Skill（`install-dsh-image-gen` / `configure-custom-provider`）· 中 / 英 / 法 / 俄 4 语界面。

</details>

## 💬 社区与交流

<table>
  <tr>
    <td width="38%" align="center" valign="middle">
      <b>QQ 交流群</b><br />
      <sub>扫码或点击加入 <a href="https://qm.qq.com/q/tSdwksCXrW">2152028059</a></sub><br /><br />
      <a href="https://qm.qq.com/q/tSdwksCXrW"><img src="docs/assets/readme/qq-group.webp" alt="dsh-image-gen 交流群 2152028059 二维码" width="160" /></a>
    </td>
    <td width="62%" align="center" valign="middle">
      <sub>感谢每一位推动项目演进的社区开发者 · <a href="https://github.com/shanliuling/dsh-image-gen/graphs/contributors">查看全部贡献者</a></sub><br /><br />
      <p>
        <a href="https://github.com/shanliuling" title="shanliuling"><img src="https://avatars.githubusercontent.com/u/83563400?s=96&v=4" width="46" alt="shanliuling" /></a>&nbsp;
        <a href="https://github.com/thisTom" title="thisTom"><img src="https://avatars.githubusercontent.com/u/19346741?s=96&v=4" width="46" alt="thisTom" /></a>&nbsp;
        <a href="https://github.com/Cross2pro" title="Cross2pro"><img src="https://avatars.githubusercontent.com/u/30151531?s=96&v=4" width="46" alt="Cross2pro" /></a>&nbsp;
        <a href="https://github.com/ymting" title="ymting"><img src="https://avatars.githubusercontent.com/u/108313616?s=96&v=4" width="46" alt="ymting" /></a>&nbsp;
        <a href="https://github.com/lingyun14beta" title="lingyun14beta"><img src="https://avatars.githubusercontent.com/u/223098829?s=96&v=4" width="46" alt="lingyun14beta" /></a>&nbsp;
        <a href="https://github.com/Chsw-CC" title="Chsw-CC"><img src="https://avatars.githubusercontent.com/u/124874801?s=96&v=4" width="46" alt="Chsw-CC" /></a>&nbsp;
        <a href="https://github.com/mufanmu" title="mufanmu"><img src="https://avatars.githubusercontent.com/u/75148434?s=96&v=4" width="46" alt="mufanmu" /></a><br />
        <a href="https://github.com/VanemKrAu" title="VanemKrAu"><img src="https://avatars.githubusercontent.com/u/119379128?s=96&v=4" width="46" alt="VanemKrAu" /></a>&nbsp;
        <a href="https://github.com/cheche2221" title="cheche2221"><img src="https://avatars.githubusercontent.com/u/218031022?s=96&v=4" width="46" alt="cheche2221" /></a>&nbsp;
        <a href="https://github.com/charleswg" title="charleswg"><img src="https://avatars.githubusercontent.com/u/17626873?s=96&v=4" width="46" alt="charleswg" /></a>&nbsp;
        <a href="https://github.com/Nyarlathoteppppp" title="Nyarlathoteppppp"><img src="https://avatars.githubusercontent.com/u/126082256?s=96&v=4" width="46" alt="Nyarlathoteppppp" /></a>&nbsp;
        <a href="https://github.com/NekogamiJam" title="NekogamiJam"><img src="https://avatars.githubusercontent.com/u/347435492?s=96&v=4" width="46" alt="NekogamiJam" /></a>&nbsp;
        <a href="https://github.com/mvanhorn" title="mvanhorn"><img src="https://avatars.githubusercontent.com/u/455140?s=96&v=4" width="46" alt="mvanhorn" /></a>&nbsp;
        <a href="https://github.com/Astral-Yang" title="Astral-Yang"><img src="https://avatars.githubusercontent.com/u/33065020?s=96&v=4" width="46" alt="Astral-Yang" /></a>
      </p>
    </td>
  </tr>
</table>

## 📚 更多

[常见问题](docs/faq.md) · [Provider 配置](docs/providers.md) · [数据与隐私](docs/privacy.md) · [更新日志](https://github.com/shanliuling/dsh-image-gen/releases) · [参与贡献](CONTRIBUTING.md)

<div align="center">

<br />

<a href="https://linux.do/"><img src="https://img.shields.io/badge/LINUX%20DO-社区友链-555?style=for-the-badge" alt="LINUX DO" height="40" /></a>

<sub>[Apache-2.0](LICENSE) · 国内镜像由 [AtomGit](https://atomgit.com/shanliuling/dsh-image-gen) 提供</sub>

**觉得好用？点个 ⭐ Star，让更多创作者和 Agent 看到。**

</div>
