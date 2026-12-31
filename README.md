<div align="center">

<img src="docs/assets/readme/hero-zh.webp" alt="dsh-image-gen：把 DeepSeek Harness 变成全能 AI 视觉创作工作台" width="100%" />

<p><strong>简体中文</strong> · <a href="README.en.md">English</a></p>

# <img src="assets/dsh-image-gen-icon.jpg" alt="" width="52" height="52" align="middle" /> dsh-image-gen

### 把 DeepSeek Harness 变成全能 AI 视觉创作空间

**订阅免 Key 直接生图 · 11 路图像 + 6 路视频引擎全打通 · 从对话连体胶囊 Dock、灵感创作首页，到无限画布 × 内置 AI 助手一键编排短片成片。**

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

<!--
  数字口径（改文案前先核对源码）：
  - 图像渠道 11 路：8 路 API/本地（Gemini / OpenAI / OpenAI 兼容 / Seedream / DashScope / Grok / GLM / ComfyUI）+ 3 路免 Key 订阅（ChatGPT / Grok / Google）（src/shared.ts IMAGE_PROVIDERS）
  - 视频渠道 6 路：Seedance / Wan / Kling / Gemini Omni / OpenAI 兼容 / ComfyUI（src/shared.ts VIDEO_PROVIDERS）
  - 对话批量：单次 ≤ 10 张（src/index.ts）；画布单次多张：×1 / ×2 / ×4（src/client/canvas/canvas-capsule.tsx）
  - 分镜：STORYBOARD_MAX_SHOTS = 12，每镜 1–30s，角色卡 STORYBOARD_MAX_CHARACTERS = 8（src/canvas-storyboard.ts）
  - 灵感与角色库：976 条公开图文案例（541 + 435）+ 5,544 种宝玉维度封面组合 + 6,162 条角色参考词条（src/inspiration.ts & src/character-reference/data）
  - 画布编排工具（layout_canvas_storyboard / canvas_mutate）严格仅操作草稿，确认后才执行付费生成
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

## ⚡ 为什么装完就回不去了？

- 🔑 **订阅免 Key 直出，新供应商 AI 自动适配**：ChatGPT / Grok / Google 订阅登录即画，**0 API Key 成本**（ChatGPT 订阅还支持对话图生 GIF）；**11 路图像 + 6 路视频引擎 + 本地 ComfyUI** 全打通，遇到新中转或参数调整，点「AI 帮我配置 / 让 AI 自动适配新渠道」生成**可勾选确认卡**，一键回写并支持撤销。
- 🎛️ **入口极致收敛，随手开画不切页**：对话输入栏内置**连体胶囊 Dock**（图片渠道 · 视频渠道 · 视觉创作分栏开关），一键切渠道、一键拉出右侧分栏；左侧主导航统一收口为 **「视觉创作」**，顶部折叠胶囊导航串联 **素材库 · 无限画布 · 视频工作台 · 灵感 · 收藏** 五大视图。
- ✨ **从灵感创作首页到无限画布无缝流转**：内置 **970+ 精选图文案例 · 5,500+ 封面配方 · 6,000+ 角色参考**，看中案例一键 **「发到画布做同款」** 或 **「设为风格参考 · 搭配主体 / 问 AI」**；画布底部常驻**选择感知创作胶囊**（找灵感、迷你收藏提示词浮层、自动撑高输入、参考图、多模型同屏 PK、任务中心），并支持箭头 (`A`) / 文字 (`T`) 标注、草图成图与红笔圈选局部重绘（**圈外像素逐字节不变**）。
- 🎬 **无限画布 × 右侧内置 DSH AI 助手，短片 4 步闭环**：支持顶部工作区快速切换、右侧按需展开原生 DSH AI 助手——一句话铺出最多 **12 镜**草稿分镜并自动分区（严格零自动扣费）→ 波次并发出首帧与视频 → 框选分区让 Agent 审片并只改写问题镜提示词、确认后定向重跑 → 调序 / 静音，**1 秒无损直拼导出 MP4**。

## 🎯 四大核心工作流

<table>
  <tr>
    <td width="50%" valign="top">
      <b>🎛️ 连体胶囊 Dock × 订阅免 Key 对话批量出图</b><br />
      <sub>输入栏连体胶囊一键切图/视频渠道（含 0 Key 订阅），单次批量规划最多 10 张风格统一组图，点右侧开关即时呼出视觉创作分栏。</sub><br /><br />
      <img src="docs/assets/readme/demo-dock-chat.webp" alt="对话输入栏连体胶囊 Dock、订阅免 Key 批量生图与一键视觉创作分栏" width="100%" />
    </td>
    <td width="50%" valign="top">
      <b>✨ 灵感创作首页 → 一键发到画布做同款</b><br />
      <sub>顶部折叠胶囊导航收口 5 大视图；大输入框支持 4 种模式，970+ 精选案例一键「发到画布做同款」或「设为风格参考 · 问 AI」。</sub><br /><br />
      <img src="docs/assets/readme/demo-inspiration-canvas.webp" alt="灵感创作首页、顶部折叠胶囊导航与一键发到画布做同款" width="100%" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>🎨 选择感知创作胶囊 · 多模型 PK · 标注与圈选精修</b><br />
      <sub>画布底部胶囊内置迷你收藏提示词浮层、多模型同屏 PK 与参数微调；配合箭头 (A)、文字 (T) 标注与红笔圈选局部重绘，圈外像素不变。</sub><br /><br />
      <img src="docs/assets/readme/demo-canvas-capsule.webp" alt="无限画布选择感知创作胶囊、多模型对比、箭头文字标注与红笔圈选局部重绘" width="100%" />
    </td>
    <td width="50%" valign="top">
      <b>🎬 无限画布 × 内置 AI 助手：AI 短片 4 步闭环</b><br />
      <sub>多工作区切换 + 右侧展开内置 DSH AI 助手：Agent 自动铺分镜 DAG → 波次出片 → 审片只改问题镜并弹确认条 → 1 秒无损合成 MP4。</sub><br /><br />
      <img src="docs/assets/readme/demo-canvas-film.webp" alt="无限画布内置 AI 助手自动编排分镜、审片定向修改与 1 秒无损导出 MP4" width="100%" />
    </td>
  </tr>
</table>

<details>
<summary><strong>🎬 展开查看 AI 短片 4 步闭环明细（铺分镜 → 波次出片 → 审片返工 → 无损成片）</strong></summary>

<br />

| 步骤 | 做了什么 | 亮点 |
| :-- | :-- | :-- |
| **① 铺分镜** | 在独立「视觉创作 → 无限画布」展开右侧内置 AI 助手，一句话搭出「角色卡 → 首帧 → 视频」DAG（最多 12 镜、8 张角色卡） | 自动打包成独立分区与拓扑排版，**严格草稿态、零自动扣费** |
| **② 波次出片** | 点击「批量生成」，首帧按依赖分波并发，视频按序串行衔接首尾帧 | 开跑前先核对镜头数、总秒数（单镜 1–30s）与逐镜 Prompt |
| **③ 审片返工** | 框选分区让 AI 助手审片，Agent 调用 `canvas_mutate` 只改问题镜并附审片备注，弹出「重跑已修改节点」确认条 | 绝不重跑已满意镜头，经你确认才触发付费生成 |
| **④ 无损成片** | 点击分区「本区成片」：拖拽调序、剔除废镜、支持保留原声或一键静音 | 约 **1 秒无损直拼导出 MP4**（详见 [画布与短片指南](docs/canvas.md)） |

</details>

<sub>还内置：角色一致性 · GIF 动图倍速播放与按帧写评论重绘 · Seedream 图层拆分 · OpenAI SVG 矢量输出 · 本地 ComfyUI 多工作流（画布胶囊与多模型对比均可用）· 中 / 英 / 法 / 俄界面</sub>

## 🚀 30 秒开画

**1. 安装**：在 DeepSeek Harness 项目根目录执行顶部安装命令，或把命令直接发给 DSH Agent 替你安装。<sub>（需要 Node.js `^22.19.0` 或 `>= 24.0.0`）</sub>

**2. 接入渠道**：左侧边栏 **插件 → 已安装 → dsh-image-gen**

- **有 ChatGPT / Grok / Google 订阅** → 点 **「登录」**，0 API Key 直接开画
- **有 API Key** → 填 Key → **测试连接** → **拉取模型**（常规参数自动保存，敏感密钥与地址变更需显式确认；可选模型列表与删除黑名单持久化保存）
- **接新中转或调参数** → 点 **「让 AI 自动适配新渠道」** 或渠道内的 **「AI 帮我配置」** → 自动发到新 DSH 会话（不发送密钥与报错原文）→ 勾选 **「建议修改」确认卡**，一键回写设置并支持撤销

<p align="center">
  <img src="docs/assets/readme/demo-channel-ai.webp" alt="简化渠道配置与可审阅 AI 自动适配确认卡" width="84%" />
</p>

**3. 两种随手开画方式**

- **对话里直接画**：点输入栏右侧 **连体胶囊 Dock** 切换图片 / 视频渠道，或直接点最右侧开关呼出视觉创作分栏；点选组图中的单张即可继续改图、做成视频或滑动对比重新生成。
- **独立大空间创作**：点左侧主导航 **「视觉创作」**，从 **灵感创作首页** 找案例一键发到画布，或在 **无限画布** 中使用底部选择感知创作胶囊与右侧内置 AI 助手完成精修和短片编排。

```text
给《DSH 鲸鱼娘与奶龙的深夜修 Bug 日常》批量画 4 张可爱梗图，统一 2D 日系动画风，16:9
把这个角色做成一段挥手的 GIF 动图
帮我在画布铺一支 18 秒的鲸鱼娘×奶龙短片分镜，3 个镜头，吉卜力暖色
```

## 🔌 全渠道支持

| | |
| :-- | :-- |
| **免 Key 订阅（3 路）** | ChatGPT（含对话图生 GIF）· Grok · Google |
| **图像引擎（8 路 API/本地）** | Google Gemini · OpenAI GPT Image · 字节 Seedream（支持拆图层）· 阿里通义 / Wan 2.7 · xAI Grok Imagine · 智谱 GLM-Image · 任意 OpenAI 兼容 / AI 自适应协议中转 · 本地 ComfyUI |
| **视频引擎（6 路）** | Seedance · Kling · 通义 Wan · Gemini Omni · 任意 OpenAI 兼容 / AI 自适应协议中转 · 本地 ComfyUI |

各渠道能力矩阵、默认模型、尺寸与中转参数 → [Provider 配置参考](docs/providers.md)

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
