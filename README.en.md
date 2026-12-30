<div align="center">

<!-- TODO: swap to localized hero-en.webp once generated -->
<img src="docs/assets/readme/hero-zh.webp" alt="dsh-image-gen: Turn DeepSeek Harness into an All-in-One AI Visual Studio" width="100%" />

<p><a href="README.md">简体中文</a> · <strong>English</strong></p>

# <img src="assets/dsh-image-gen-icon.jpg" alt="" width="52" height="52" align="middle" /> dsh-image-gen

### Turn DeepSeek Harness into an All-in-One AI Visual Studio

**Key-free subscription generation · 11 image + 6 video engines in one place · From batch images and circle-to-edit to AI-directed short films on an infinite canvas.**

<p>
  <a href="https://www.npmjs.com/package/dsh-image-gen"><img src="https://img.shields.io/npm/v/dsh-image-gen?style=flat-square&color=4f6ef7" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/dsh-image-gen"><img src="https://img.shields.io/npm/dm/dsh-image-gen?style=flat-square&color=10b981" alt="npm downloads" /></a>
  <a href="https://github.com/shanliuling/dsh-image-gen/stargazers"><img src="https://img.shields.io/github/stars/shanliuling/dsh-image-gen?style=flat-square" alt="GitHub stars" /></a>
  <a href="https://dshmarket.com/categories/workflow/"><img src="https://img.shields.io/badge/DSH%20Market-Workflow%20%232-A45023?style=flat-square" alt="DSH Market Workflow downloads #2" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache%202.0-f5c542?style=flat-square" alt="License: Apache-2.0" /></a>
  <a href="https://qm.qq.com/q/tSdwksCXrW"><img src="https://img.shields.io/badge/QQ%20Group-2152028059-12B7F5?style=flat-square" alt="QQ Group 2152028059" /></a>
</p>

<p>
  <a href="https://trendshift.io/repositories/167406"><img src="https://trendshift.io/api/badge/repositories/167406" alt="GitHub Trending TypeScript #8 · Trendshift" width="182" height="40" /></a>
  <a href="https://trendoday.com/github/repo/shanliuling/dsh-image-gen"><img src="https://trendoday.com/badge/github/repo/shanliuling/dsh-image-gen.svg" alt="GitHub Trending TypeScript #8 · Trendoday" height="40" /></a>
  <a href="https://atomgit.com/shanliuling/dsh-image-gen"><img src="https://atomgit.com/shanliuling/dsh-image-gen/star/new_badge.svg" alt="AtomGit" height="40" /></a>
</p>

```bash
pnpm dsh plugin --profile web add dsh-image-gen@latest
```

<table>
  <tr>
    <td width="50%" align="center"><b>🖼️ Chat Images &amp; Videos × Key-Free Subs × Model PK</b><br /><sub>Batch images, GIFs &amp; videos · 0-Key sign-in · side-by-side compare</sub></td>
    <td width="50%" align="center"><b>🎬 Infinite Canvas × AI Film Loop</b><br /><sub>Auto-sectioned storyboard → wave batch → Agent review &amp; rework → 1s MP4</sub></td>
  </tr>
  <tr>
    <td><img src="docs/assets/readme/hero-image-studio.webp" alt="Chat batch generation, key-free subscriptions, and multi-model comparison" width="100%" /></td>
    <td><img src="docs/assets/readme/hero-canvas-film.webp" alt="Infinite canvas AI short film loop" width="100%" /></td>
  </tr>
</table>

</div>

<!--
  Fact sheet (verify against source before editing copy):
  - 11 image channels: 8 API/local (Gemini / OpenAI / OpenAI-compatible / Seedream / DashScope / Grok / GLM / ComfyUI) + 3 key-free subscriptions (ChatGPT / Grok / Google)
  - 6 video channels: Seedance / Wan / Kling / Gemini Omni / OpenAI-compatible / ComfyUI (src/shared.ts VIDEO_PROVIDERS)
  - Chat batch: ≤ 10 images per call; storyboard: STORYBOARD_MAX_SHOTS = 12, 1–30 s per shot, ≤ 8 character cards (src/canvas-tools.ts)
  - Canvas orchestration tools (layout_canvas_storyboard / canvas_mutate) are draft-only; generation runs only after you click confirm
-->

## 💛 Sponsors & partners

<sub>Clearly disclosed sponsor or affiliate links. Clicking is optional; offers, bonuses, and terms are governed by each sponsor's page and never affect plugin features or provider choice.</sub>

<table>
  <tr>
    <td width="50%" valign="top" align="center">
      <a href="https://go.open-design.ai/?utm_source=affiliate&utm_medium=creator&utm_campaign=affiliate_evergreen&utm_content=aff_093&ref=e8f677cf30674cdeb2cebbde5abfcaef"><img src="docs/assets/readme/opendesign-router-logo.svg" alt="OpenDesign Router" height="30" /></a><br />
      <sub><b>OpenAI-compatible multimodal gateway</b> · built-in preset in settings; this referral link may help support maintenance</sub>
    </td>
    <td width="50%" valign="top" align="center">
      <a href="https://modelgo.ai/?utm_source=dsh-image-gen&utm_medium=sponsorship&utm_content=readme&campaign_id=dsh-image-gen&ad_group_id=readme"><img src="docs/assets/readme/modelgo-logo.svg" alt="ModelGo" width="38" height="27" /> <b>ModelGo</b></a><br />
      <sub><b>One API key for Claude / GPT / Gemini / DeepSeek and multimodal models</b><br />🎁 50% off DeepSeek V4.1 Flash 1214 on sign-up · up to $25 bonus on first top-up</sub><br /><br />
      <a href="https://modelgo.ai/?utm_source=dsh-image-gen&utm_medium=sponsorship&utm_content=readme&campaign_id=dsh-image-gen&ad_group_id=readme"><img src="docs/assets/readme/modelgo-sponsor.webp" alt="ModelGo sponsor banner" width="100%" /></a>
    </td>
  </tr>
</table>

## ⚡ Why you won't go back after installing

- 🔑 **Zero API keys to start.** Sign in with ChatGPT, Grok, or Google subscriptions and start generating right away. ChatGPT subscribers can even turn reference images into animated GIFs right in chat.
- 🌐 **Every major channel — and AI wires up new relays for you.** **11 image + 6 video engines + local ComfyUI** under one roof (Gemini, GPT Image, Seedream, Qwen / Wan, Grok, GLM, Seedance, Kling…). New relay not listed? Hand its API docs to the Agent — **it writes the protocol config and live-tests it**.
- 🖼️ **Chat becomes a full studio for images, GIFs, and video.** Plan and render up to **10 consistent images** from one message (one failure never sinks the batch), generate text/image-to-video clips and storyboards right in chat, pull from **1500+ prompt recipes & a character builder**, and compare models side by side in **Studio**.
- ✏️ **A sketch-aware infinite canvas + frame-level GIF editing.** Turn rough doodles into illustrations, circle anything with a brush to edit or erase in place (**pixels outside the mask stay byte-identical**), play GIFs at custom speed, and pin redraw comments to exact frames.
- 🎬 **End-to-end AI short films on an infinite canvas.** One prompt lays out up to **12 draft storyboard shots** in an isolated section → keyframes render in parallel waves, videos queue with first/last frames → select a section for Agent review, rewrite only the broken shot, and confirm to rerun just that node → drag to reorder, mute, and export a **lossless MP4 in ~1 second**.

## 🎨 Four core workflows at a glance

<table>
  <tr>
    <td width="50%" valign="top">
      <b>🖼️ Chat batch images &amp; video + 1500+ prompt recipes</b><br />
      <sub>Turn one message into up to 10 cohesive images or direct text/image-to-video clips, or invoke 1500+ built-in styles and character recipes. Retry individual failed images from their tiles.</sub><br /><br />
      <img src="docs/assets/readme/chat-batch.webp" alt="Chat batch images, video generation, and 1500+ inspiration recipes" width="100%" />
    </td>
    <td width="50%" valign="top">
      <b>⚖️ Studio workbench &amp; multi-model PK</b><br />
      <sub>Fire one prompt across multiple models (including key-free subscriptions) side by side, pick winners, and keep galleries isolated per workspace.</sub><br /><br />
      <img src="docs/assets/readme/multi-model-compare.webp" alt="Studio workbench and side-by-side multi-model comparison" width="100%" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>✏️ Infinite canvas edits &amp; GIF frame comments</b><br />
      <sub>Circle a white desk lamp and swap it for an orange glass lamp (outside pixels untouched), sketch-to-image, text labels (T), plus GIF speed control and per-frame redraws.</sub><br /><br />
      <img src="docs/assets/readme/canvas-edit.webp" alt="Infinite canvas circle-to-edit and GIF frame editing" width="100%" />
    </td>
    <td width="50%" valign="top">
      <b>🎬 AI-directed short film loop</b><br />
      <sub>Auto-sectioned storyboard → wave keyframes &amp; queued video shots → Agent review &amp; confirm-to-rerun rework → ~1s lossless MP4.</sub><br /><br />
      <img src="docs/assets/readme/film-review.webp" alt="Infinite canvas AI short film loop" width="100%" />
    </td>
  </tr>
</table>

<details>
<summary><strong>🎬 Expand the 4-step AI film loop (Storyboard → Batch → Review &amp; Rework → Lossless MP4)</strong></summary>

<br />

| Step | What happens | Highlight |
| :-- | :-- | :-- |
| **① Storyboard** | Drop character cards on canvas; one sentence wires a character → keyframe → video DAG (up to 12 shots) | Auto-grouped into an isolated section so multiple films share one canvas |
| **② Wave batch** | Click Batch Generate; keyframes render in parallel waves, videos queue with first/last frames | Shows shot count, total seconds, and per-shot prompts before running |
| **③ Review &amp; rework** | Select a section for Agent review; it rewrites only broken shots and pops a "Rerun N modified nodes" bar | Rewrites only broken shots and waits for your click to rerun, keeping good takes intact |
| **④ Lossless MP4** | One-click Compose MP4: drag to reorder, drop bad takes, optional mute | ~1 s lossless remux to MP4 (see [Canvas & film guide](docs/canvas.md)) |

</details>

<sub>Also built in: character consistency · Seedream layer decomposition · OpenAI SVG vector output · multiple local ComfyUI workflows (also in Studio and multi-model compare) · UI in English / 中文 / Français / Русский</sub>

## 🚀 Up and running in 30 seconds

**1. Install.** Run the command above in your DeepSeek Harness project root, or paste it into chat and let the DSH Agent install it for you. <sub>(Node.js `^22.19.0` or `>= 24`)</sub>

**2. Connect a channel.** Plugins panel → Installed → **dsh-image-gen**

- **ChatGPT / Grok / Google subscriber** → click **Sign in** and start with zero API keys
- **Have an API key** → paste it → **Test connection** → **Fetch models**
  - Recognized image models are added to **Selectable models** automatically. Click a model in **Other models** to add it, then click it again in **Selectable models** to make it the default. After saving, these models appear in the Studio and composer model pickers. Use `×` to remove a model (removing the current default advances the default to the next selectable model); later fetches or automatic discovery will not add it back.
- **New relay** → drop its API docs into chat and **let AI write the config and live-test it**

<table>
  <tr>
    <td width="50%" valign="top">
      <b>🔑 Key-free sign-in &amp; built-in channels</b><br />
      <sub>One-click subscription sign-in or paste an API key to fetch models</sub><br /><br />
      <img src="docs/assets/readme/config.webp" alt="Plugin settings: subscription sign-in and built-in channels" width="100%" />
    </td>
    <td width="50%" valign="top">
      <b>🤖 AI channel setup: drop API docs, auto-wire any relay</b><br />
      <sub>Paste any relay's API docs → Agent builds the confirmation card → live-test &amp; go</sub><br /><br />
      <img src="docs/assets/readme/ai-custom-channel.webp" alt="AI channel setup: drop API docs, generate confirmation card, and live-test" width="100%" />
    </td>
  </tr>
</table>

**3. Try these 3 prompts**

```text
5 images for my "Weekend Camping Checklist" post, Japanese hand-drawn style, 3:4
Turn this character into a waving animated GIF
Open the canvas and lay out a 20-second ginger cat café opening film, 4 shots, warm Ghibli palette
```

**Keep creating in chat**

- On DSH versions with composer support, use the image icon to pick a model, aspect ratio, image count or video duration. These choices apply to the draft and leave saved defaults alone.
- Select a tile and choose **Edit image** or **Make video**. When the model accepts both frames, pick another image from the set and swap their order. Reference-only models label the image as a visual reference.
- **Retry** adds just the failed item to the draft. Review these drafts before sending. **Regenerate** calls the model directly after confirmation and lets you compare versions with a slider. Open **Actions and details** for the prompt and batch download.

Want hands-on sliders or storyboards? Open **Gallery → Studio / Canvas** at the top of the chat.

## 🔌 All supported channels

| | |
| :-- | :-- |
| **Key-free subscriptions** | ChatGPT (incl. chat image-to-GIF) · Grok · Google |
| **Image engines** | Google Gemini · OpenAI GPT Image · ByteDance Seedream (layer split) · Alibaba Qwen / Wan 2.7 · xAI Grok Imagine · Zhipu GLM-Image · any OpenAI-compatible or AI-configured custom relay · local ComfyUI |
| **Video engines** | Seedance · Kling · Wan · Gemini Omni · any OpenAI-compatible or AI-configured custom relay · local ComfyUI |

Capability matrix, default models, sizes, and relay setup → [Provider reference](docs/providers.en.md)

## 💬 QQ Group

Scan the QR code or click to join [2152028059](https://qm.qq.com/q/tSdwksCXrW).

<a href="https://qm.qq.com/q/tSdwksCXrW"><img src="docs/assets/readme/qq-group.webp" alt="dsh-image-gen QQ Group 2152028059 QR code" width="200" /></a>

## 📚 More

[FAQ](docs/faq.md) · [Canvas & film guide](docs/canvas.md) · [Provider reference](docs/providers.en.md) · [Data & privacy](docs/privacy.md) · [Releases](https://github.com/shanliuling/dsh-image-gen/releases) · [Contributing](CONTRIBUTING.md)

<div align="center">

<br />

<a href="https://linux.do/"><img src="https://img.shields.io/badge/LINUX%20DO-community-555?style=for-the-badge" alt="LINUX DO" height="40" /></a>

<sub>[Apache-2.0](LICENSE) · China mirror by [AtomGit](https://atomgit.com/shanliuling/dsh-image-gen)</sub>

**Like it? Drop a ⭐ Star so more creators find it.**

</div>
