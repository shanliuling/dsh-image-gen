<div align="center">

<img src="docs/assets/readme/hero-zh.webp" alt="dsh-image-gen 将鲸鱼草图变成短片。在 DeepSeek Harness 原生对话中用订阅免 Key 生图，在无限画布上圈选重绘，再由 AI 编排镜头，导出 MP4。插件内置上万份灵感素材，支持 AI 自动适配全渠道。" width="100%" />

<p><strong>简体中文</strong> · <a href="README.en.md">English</a></p>

# <img src="assets/dsh-image-gen-icon.jpg" alt="" width="52" height="52" align="middle" /> dsh-image-gen

### 把你的 AI 智能体变成一间视觉工作室

**一句话出图，圈一下重绘，让分镜动起来。**

DeepSeek Harness 原生集成 · 同时支持接入 Codex、Claude Code、WorkBuddy、Qoder、Pi 等

订阅免 Key · 全渠道接入 · 本地 ComfyUI · 无限画布 · AI 编排短片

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

**使用 DeepSeek Harness（DSH）** · 在 DSH 根目录运行下方命令，安装或更新原生插件

```bash
pnpm dsh plugin --profile web add dsh-image-gen@latest
```

**使用其他智能体（非 DSH）** · 把下方这句话发给 Codex、Claude Code 等智能体，安装[通用版](https://github.com/shanliuling/dsh-image-gen/blob/main/INSTALL.md)

```text
帮我安装 https://github.com/shanliuling/dsh-image-gen 的通用智能体版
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
- **对话出组图，画布涂鸦精修**：一句话出 10 张统一画风组图，可以继续改图或直接转视频；点开无限画布，随手画几笔草图涂鸦就能按你的构图直接成图，还支持多模型同屏 PK、红笔圈哪改哪和一键区域消除，圈外像素原样不动。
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
      <b>无限画布：草图秒变大片 · 多模型 PK · 红笔圈哪改哪</b><br />
      <sub>在画布上随手画几笔涂鸦即可严格按你的构图直接成图；同时支持多模型同屏比图、箭头 / 文字标注、红笔局部重绘与一键区域消除，圈外原样不动。</sub><br /><br />
      <img src="docs/assets/readme/demo-canvas-capsule.webp" alt="无限画布手绘草图直接成图、多模型同屏对比与红笔圈选局部重绘" width="100%" />
    </td>
    <td width="50%" valign="top">
      <b>AI 当分镜导演：铺分镜 · 审片改单镜 · 1 秒拼 MP4</b><br />
      <sub>右侧展开内置 DSH 助手自动铺分镜草稿、看片只改废镜并弹出确认条（确认才扣费）；无需 FFmpeg，约 1 秒无损合成 MP4。</sub><br /><br />
      <img src="docs/assets/readme/demo-canvas-film.webp" alt="多工作区画布、右侧内置 AI 助手铺分镜、审片只改单镜与 1 秒无损拼 MP4" width="100%" />
    </td>
  </tr>
</table>

## 快速开始

以下步骤适用于 **DeepSeek Harness（DSH）**。其他智能体请看[通用版安装指南](https://github.com/shanliuling/dsh-image-gen/blob/main/INSTALL.md)。

1. **安装**（Node.js `^22.19.0` 或 `>= 24.0.0`）：在 DSH 根目录运行页首的 `pnpm` 命令，或把命令发给 DSH Agent 替你安装。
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
