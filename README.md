<div align="center">

<img src="docs/assets/readme/hero-zh.webp" alt="dsh-image-gen：把 DeepSeek Harness 变成全能 AI 视觉创作工作台" width="100%" />

<p><strong>简体中文</strong> · <a href="README.en.md">English</a></p>

# <img src="assets/dsh-image-gen-icon.jpg" alt="" width="52" height="52" align="middle" /> dsh-image-gen

### 把 DeepSeek Harness 变成全能 AI 视觉创作工作台

**订阅免 Key 直接生图 · 11 路图像 + 6 路视频引擎全打通 · 从一句话批量出图、圈选精修，到无限画布 AI 编排短片一键成片。**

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

<table>
  <tr>
    <td width="50%" align="center"><b>🖼️ 对话生图生视频 × 订阅免 Key × 多模型 PK</b><br /><sub>一句话出组图 / 动图 / 视频 · 0 Key 订阅开画 · 同屏比模型</sub></td>
    <td width="50%" align="center"><b>🎬 无限画布 × AI 编排短片全闭环</b><br /><sub>铺分镜分区 → 波次出片 → Agent 审片返工 → 1 秒导出 MP4</sub></td>
  </tr>
  <tr>
    <td><img src="docs/assets/readme/hero-image-studio.webp" alt="对话批量生图、订阅免 Key 与多模型对比" width="100%" /></td>
    <td><img src="docs/assets/readme/hero-canvas-film.webp" alt="无限画布 AI 编排短片全闭环" width="100%" /></td>
  </tr>
</table>

</div>

<!--
  数字口径（改文案前先核对源码）：
  - 图像渠道 11 路：8 路 API/本地（Gemini / OpenAI / OpenAI 兼容 / Seedream / DashScope / Grok / GLM / ComfyUI）+ 3 路免 Key 订阅（ChatGPT / Grok / Google）
  - 视频渠道 6 路：Seedance / Wan / Kling / Gemini Omni / OpenAI 兼容 / ComfyUI（src/shared.ts VIDEO_PROVIDERS）
  - 对话批量：单次 ≤ 10 张；分镜：STORYBOARD_MAX_SHOTS = 12，每镜 1–30s，角色卡 ≤ 8（src/canvas-tools.ts）
  - 画布编排工具（layout_canvas_storyboard / canvas_mutate）仅操作草稿，确认后才执行生成
-->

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

## ⚡ 为什么大家装完就回不去了？

- 🔑 **订阅免 Key，直接开画**：ChatGPT / Grok / Google 订阅登录即用，**0 API Key 成本**；ChatGPT 订阅还能在对话里直接把参考图做成 GIF 动图。
- 🌐 **全渠道大满贯，新中转 AI 自己接**：**11 路图像 + 6 路视频引擎 + 本地 ComfyUI** 全打通（Gemini、GPT Image、Seedream、通义万相、Grok、GLM、Seedance、Kling…）。碰到未收录的中转站？把文档丢给 Agent，**AI 自动写协议并现场实测连通**。
- 🖼️ **对话即画室，图、动图、视频直接出**：一句话批量生成最多 **10 张**风格统一组图（单张失败不拖累整组），也能直接在对话里文生 / 图生视频与分镜规划；内置 **1500+ 灵感配方与角色制作**，还有 **Studio 专业工作台 & 多模型同屏 PK**。
- ✏️ **看得懂草图的无限画布 + GIF 按帧精修**：草图秒变插画、红笔圈哪改哪（局部重绘/擦除，**圈外像素逐字节不变**）；支持循环 GIF 动图倍速播放，甚至点到具体哪一帧的画面上写评论重绘。
- 🎬 **无限画布 AI 编排短片全闭环**：画布上一句话铺出最多 **12 镜**草稿分镜并自动分区 → 波次并发出首帧、串行接首尾帧出视频 → 框选分区让 Agent 审片，只改出问题的那一镜，确认后一键定向重跑 → 拖拽调序 / 静音，**1 秒无损拼接 MP4**。

## 🎨 四大核心场景一览

<table>
  <tr>
    <td width="50%" valign="top">
      <b>🖼️ 对话批量出图 / 生视频 &amp; 1500+ 灵感角色卡</b><br />
      <sub>一条消息拆出最多 10 张风格统一组图，或直接在对话里文生 / 图生视频、点名 1500+ 风格模板与角色配方，单张失败可独立补图。</sub><br /><br />
      <img src="docs/assets/readme/chat-batch.webp" alt="对话批量出图、生视频与 1500+ 灵感角色卡" width="100%" />
    </td>
    <td width="50%" valign="top">
      <b>⚖️ Studio 精细调参 &amp; 多模型同屏 PK</b><br />
      <sub>同一 Prompt 并发跑多个模型（含免 Key 订阅渠道）同屏对比，择优入库，图库按工作区隔离管理。</sub><br /><br />
      <img src="docs/assets/readme/multi-model-compare.webp" alt="Studio 精细调参与多模型同屏对比" width="100%" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>✏️ 无限画布精修 &amp; GIF 逐帧修改</b><br />
      <sub>圈出白台灯换成橙色玻璃灯（圈外像素不变）、草图成图、文字标注（T），外加 GIF 动图倍速播放与按帧写评论重绘。</sub><br /><br />
      <img src="docs/assets/readme/canvas-edit.webp" alt="无限画布圈选精修与 GIF 逐帧修改" width="100%" />
    </td>
    <td width="50%" valign="top">
      <b>🎬 无限画布 AI 编排短片全闭环</b><br />
      <sub>铺分镜自动分区 → 波次出首帧与视频 → 点选分区 Agent 审片、确认后只重跑问题镜 → 1 秒无损成片 MP4。</sub><br /><br />
      <img src="docs/assets/readme/film-review.webp" alt="无限画布 AI 编排短片全闭环" width="100%" />
    </td>
  </tr>
</table>

<details>
<summary><strong>🎬 展开查看 AI 短片工作流 4 步全闭环（铺分镜 → 批量 → 审片返工 → 无损成片）</strong></summary>

<br />

| 步骤 | 做了什么 | 亮点 |
| :-- | :-- | :-- |
| **① 铺分镜** | 角色卡上画布，一句话让 Agent 搭出「角色卡 → 首帧 → 视频」DAG（最多 12 镜） | 自动打包成独立分区，多项目共用一块画布互不干扰 |
| **② 批量出片** | 点「批量生成」，首帧按依赖分波并发，视频按顺序串行并自动接首尾帧 | 开跑前先列清镜头数、总秒数与逐镜 Prompt |
| **③ 审片返工** | 框选分区让 Agent 看片，只改写有问题的镜头提示词并弹出「仅重跑已修改的 N 个节点」确认条 | 只改问题镜提示词，由你确认后再一键重跑，不浪费前面已出好的镜头 |
| **④ 无损成片** | 分区一键「编排成片 MP4」：拖拽调序、剔除废镜、可选静音 | 约 1 秒无损直拼导出 MP4（详见 [画布与短片指南](docs/canvas.md)） |

</details>

<sub>还内置：角色一致性 · Seedream 图层拆分 · OpenAI SVG 矢量输出 · 本地 ComfyUI 多工作流（可在 Studio 与多模型对比中使用）· 中 / 英 / 法 / 俄界面</sub>

## 🚀 30 秒开画

**1. 安装**：在 DeepSeek Harness 项目根目录执行上面的命令，或直接把命令丢给 DSH Agent 让它替你装。<sub>（Node.js `^22.19.0` 或 `>= 24`）</sub>

**2. 接入渠道**：插件面板 → 已安装 → **dsh-image-gen**

- **有 ChatGPT / Grok / Google 订阅** → 点 **「登录」**，0 API Key 直接开画
- **有 API Key** → 填 Key → **测试连接** → **拉取模型**
  - 识别出的生图模型会自动加入 **「可供选择的模型」**；未识别模型可在 **「其他模型」** 中点击加入，再在 **「可供选择的模型」** 中点击设为默认。保存后，这里的模型会出现在工作台和输入栏的模型选择器中；点击 `×` 可移除模型（移除当前默认模型时会自动切换到下一个可选模型），后续「拉取模型」或自动发现不会把它加回来。
- **想接新中转** → 把接口文档丢给 Agent，**AI 自动生成配置并现场实测连通**

<table>
  <tr>
    <td width="50%" valign="top">
      <b>🔑 免 Key 订阅登录 &amp; 内置全渠道</b><br />
      <sub>ChatGPT / Grok / Google 一键登录，或填 Key 拉取模型</sub><br /><br />
      <img src="docs/assets/readme/config.webp" alt="插件设置：订阅登录与内置全渠道" width="100%" />
    </td>
    <td width="50%" valign="top">
      <b>🤖 AI 全渠道接入：丢文档自动配好新中转</b><br />
      <sub>把任意中转 API 文档丢给 Agent → 弹出配置确认卡 → 现场实测连通即用</sub><br /><br />
      <img src="docs/assets/readme/ai-custom-channel.webp" alt="AI 全渠道接入：丢文档自动生成配置确认卡并实测连通" width="100%" />
    </td>
  </tr>
</table>

**3. 试试这 3 句话**

```text
给《周末露营清单》配 5 张图，统一日系手绘风，3:4
把这个角色做成一段挥手的 GIF 动图
打开画布，帮我铺一支 20 秒的橘猫咖啡店开业短片，4 个镜头，吉卜力暖色
```

**在对话里继续创作**

- 支持新版输入框的 DSH 可以点输入框旁的图片图标，选择本次模型、比例、张数或视频时长。选择只写入草稿，不改默认设置。
- 点选组图中的一张，再点 **继续改图** 或 **做成视频**。支持首尾帧的模型可以从同组选择另一张图、交换顺序。只支持参考图的模型会明确标注。
- **补这张** 只把失败项的要求放入对话。以上操作都可在发送前修改。**重新生成** 则在确认后直接调用模型，新版本可与原图滑动对比。批量下载和提示词在 **更多操作与详情** 中。

需要精细控制或分镜编排？点击会话顶部的 **画廊 → 工作台 / 画布**。

## 🔌 全渠道支持

| | |
| :-- | :-- |
| **免 Key 订阅** | ChatGPT（含对话图生 GIF）· Grok · Google |
| **图像引擎** | Google Gemini · OpenAI GPT Image · 字节 Seedream（支持拆图层）· 阿里通义 / Wan 2.7 · xAI Grok Imagine · 智谱 GLM-Image · 任意 OpenAI 兼容 / AI 自定义协议中转 · 本地 ComfyUI |
| **视频引擎** | Seedance · Kling · 通义 Wan · Gemini Omni · 任意 OpenAI 兼容 / AI 自定义协议中转 · 本地 ComfyUI |

各渠道能力矩阵、默认模型、尺寸与中转配置 → [Provider 配置参考](docs/providers.md)

## 💬 交流群

扫码或点击加入 QQ 群 [2152028059](https://qm.qq.com/q/tSdwksCXrW)。

<a href="https://qm.qq.com/q/tSdwksCXrW"><img src="docs/assets/readme/qq-group.webp" alt="dsh-image-gen 交流群 2152028059 二维码" width="200" /></a>

## 📚 更多

[常见问题](docs/faq.md) · [画布与短片指南](docs/canvas.md) · [Provider 配置](docs/providers.md) · [数据与隐私](docs/privacy.md) · [更新日志](https://github.com/shanliuling/dsh-image-gen/releases) · [参与贡献](CONTRIBUTING.md)

<div align="center">

<br />

<a href="https://linux.do/"><img src="https://img.shields.io/badge/LINUX%20DO-社区友链-555?style=for-the-badge" alt="LINUX DO" height="40" /></a>

<sub>[Apache-2.0](LICENSE) · 国内镜像由 [AtomGit](https://atomgit.com/shanliuling/dsh-image-gen) 提供</sub>

**觉得好用？点个 ⭐ Star，让更多创作者看到。**

</div>
