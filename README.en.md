<div align="center">

<img src="docs/assets/readme/hero-zh.webp" alt="dsh-image-gen: Turn DeepSeek Harness into an All-in-One AI Visual Studio" width="100%" />

<p><a href="README.md">简体中文</a> · <strong>English</strong></p>

# <img src="assets/dsh-image-gen-icon.jpg" alt="" width="52" height="52" align="middle" /> dsh-image-gen

### Turn DeepSeek Harness into an All-in-One AI Visual Studio

**Key-free subscription generation · 11 image + 6 video engines in one place · From a unified composer Dock and Inspiration Home to an infinite canvas with a built-in AI assistant for end-to-end short films.**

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

</div>

<!--
  Fact sheet (verify against source before editing copy):
  - 11 image channels: 8 API/local (Gemini / OpenAI / OpenAI-compatible / Seedream / DashScope / Grok / GLM / ComfyUI) + 3 key-free subscriptions (ChatGPT / Grok / Google) (src/shared.ts IMAGE_PROVIDERS)
  - 6 video channels: Seedance / Wan / Kling / Gemini Omni / OpenAI-compatible / ComfyUI (src/shared.ts VIDEO_PROVIDERS)
  - Chat batch: ≤ 10 images per call (src/index.ts); canvas batch candidates: ×1 / ×2 / ×4 (src/client/canvas/canvas-capsule.tsx)
  - Storyboard: STORYBOARD_MAX_SHOTS = 12, 1–30 s per shot, STORYBOARD_MAX_CHARACTERS = 8 (src/canvas-storyboard.ts)
  - Inspiration & character library: 976 curated visual cases (541 + 435) + 5,544 cover combinations + 6,162 character references (src/inspiration.ts & src/character-reference/data)
  - Canvas orchestration tools (layout_canvas_storyboard / canvas_mutate) are strictly draft-only; billing happens only after confirmation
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

- 🔑 **Zero API keys to start — and AI wires up new relays for you.** Sign in with ChatGPT, Grok, or Google subscriptions and generate right away (ChatGPT subscribers can also turn reference images into animated GIFs in chat). **11 image + 6 video engines + local ComfyUI** under one roof; click **Ask AI to add provider / Set up with AI** to get a **reviewable diff card** you can apply and undo in one click.
- 🎛️ **Streamlined entry points, zero clutter.** The composer hosts a **unified capsule Dock** (image channel · video channel · split Visual Studio toggle) right beside the prompt box, while the left rail consolidates everything under **Visual Studio** with a collapsible top capsule bar (**Library · Canvas · Video Studio · Inspiration · Favorites**).
- ✨ **Seamless flow from Inspiration Home to the Infinite Canvas.** Browse **970+ curated cases · 5,500+ cover recipes · 6,000+ character references** and send any example straight to canvas (**Send to Canvas** or **Use as style ref / Ask AI**). A persistent, **selection-aware creation capsule** at the bottom of the canvas unifies inspiration lookup, a mini favorite prompt picker, auto-growing input, references, side-by-side multi-model PK, task center, arrow (`A`) & text (`T`) annotations, sketch-to-image, and circle-to-edit inpainting (**outside pixels stay byte-identical**).
- 🎬 **Infinite Canvas × Built-in DSH AI Assistant: 4-step short film loop.** Switch workspaces in the header and expand the native DSH AI Assistant on the right — one sentence lays out up to **12 draft storyboard shots** in an isolated section (strictly zero auto-billing) → wave-parallel keyframes & queued video clips → select a section for Agent review that rewrites only the broken shot and waits for your click to rerun → reorder, optionally mute, and export a **lossless MP4 in ~1 second**.

## 🎯 Four core workflows

<table>
  <tr>
    <td width="50%" valign="top">
      <b>🎛️ Unified Composer Dock × Key-Free Chat Batch</b><br />
      <sub>Switch image/video channels (including 0-Key subscriptions) from the composer Dock, batch up to 10 cohesive images in one prompt, and toggle split Visual Studio in one click.</sub><br /><br />
      <img src="docs/assets/readme/demo-dock-chat.webp" alt="Unified composer Dock, key-free subscription batch generation, and split Visual Studio toggle" width="100%" />
    </td>
    <td width="50%" valign="top">
      <b>✨ Inspiration Home → One-Click Send to Canvas</b><br />
      <sub>Collapsible top capsule navigation across 5 views; 4-mode creation hero plus 970+ curated examples with one-click Send to Canvas or Style Reference handoff.</sub><br /><br />
      <img src="docs/assets/readme/demo-inspiration-canvas.webp" alt="Inspiration Home, collapsible capsule navigation, and one-click send to canvas" width="100%" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>🎨 Selection-Aware Capsule · Multi-Model PK · Annotations &amp; Inpainting</b><br />
      <sub>Mini favorite prompt picker, side-by-side multi-model comparison, arrow (A) &amp; text (T) director notes, and red-brush circle-to-edit with byte-identical preservation outside the mask.</sub><br /><br />
      <img src="docs/assets/readme/demo-canvas-capsule.webp" alt="Infinite canvas selection-aware capsule, multi-model PK, annotations, and circle-to-edit" width="100%" />
    </td>
    <td width="50%" valign="top">
      <b>🎬 Infinite Canvas × Built-in AI Assistant: 4-Step Film Loop</b><br />
      <sub>Workspace switcher + embedded DSH AI Assistant: auto-sectioned storyboard DAG → wave batch → targeted Agent review rework with confirmation bar → ~1s lossless MP4 export.</sub><br /><br />
      <img src="docs/assets/readme/demo-canvas-film.webp" alt="Infinite canvas embedded AI assistant storyboard layout, targeted review rework, and lossless MP4 export" width="100%" />
    </td>
  </tr>
</table>

<details>
<summary><strong>🎬 Expand the 4-step AI film loop (Storyboard → Wave Batch → Review &amp; Rework → Lossless MP4)</strong></summary>

<br />

| Step | What happens | Highlight |
| :-- | :-- | :-- |
| **① Storyboard** | Open the embedded AI Assistant on **Visual Studio → Canvas**; one prompt wires a character → keyframe → video DAG (up to 12 shots, 8 character cards) | Auto-grouped into an isolated section with topological layout; **strictly draft-only, zero auto-billing** |
| **② Wave batch** | Click Batch Generate; keyframes render in parallel waves, videos queue with first/last frames | Preview shot count, total seconds (1–30s per shot), and every prompt before running |
| **③ Review &amp; rework** | Select a section for Agent review; `canvas_mutate` rewrites only the broken shot with a review note and pops a "Rerun modified nodes" bar | Good takes stay untouched; paid reruns wait for your explicit confirmation |
| **④ Lossless MP4** | Click Compose MP4 on the section: drag to reorder, drop bad takes, keep original audio or mute | ~1 s lossless remux to MP4 (see [Canvas &amp; film guide](docs/canvas.md)) |

</details>

<sub>Also built in: character consistency · GIF speed playback &amp; frame-level redraw comments · Seedream layer decomposition · OpenAI SVG vector output · multiple local ComfyUI workflows (available in the canvas capsule &amp; multi-model compare) · UI in English / 中文 / Français / Русский</sub>

## 🚀 Up and running in 30 seconds

**1. Install.** Run the command at the top in your DeepSeek Harness project root, or paste it into chat and let the DSH Agent install it for you. <sub>(Requires Node.js `^22.19.0` or `>= 24.0.0`)</sub>

**2. Connect a channel.** Left sidebar → **Plugins → Installed → dsh-image-gen**

- **ChatGPT / Grok / Google subscriber** → click **Sign in** and start with zero API keys
- **Have an API key** → paste it → **Test connection** → **Fetch models** (ordinary options autosave; sensitive credential/endpoint edits require explicit confirmation, and your selectable/removed model choices persist)
- **New relay or tuning** → click **Ask AI to add provider** or **Set up with AI** inside a channel → dispatches safely to a fresh DSH chat (never sends keys or raw errors) → review and tick the **Suggested settings card** to apply back with undo support

<p align="center">
  <img src="docs/assets/readme/demo-channel-ai.webp" alt="Simplified channel settings and reviewable AI configuration card" width="84%" />
</p>

**3. Two effortless ways to create**

- **Right in chat**: Use the **unified capsule Dock** next to the composer to switch image/video channels or open the split Visual Studio pane; click any batch tile to edit, turn into video, or regenerate with a before/after slider.
- **Full Visual Studio**: Click **Visual Studio** in the left rail to start from **Inspiration Home** or dive straight into the **Infinite Canvas** with the bottom creation capsule and embedded AI Assistant.

```text
4 cohesive comic illustrations of "DSH Whale-chan & Nailong debugging at 2 AM", bright 2D anime style, 16:9
Turn this character into a waving animated GIF
Lay out an 18-second 3-shot storyboard on the canvas for Whale-chan & Nailong, warm Ghibli palette
```

## 🔌 All supported channels

| | |
| :-- | :-- |
| **Key-free subscriptions (3)** | ChatGPT (incl. chat image-to-GIF) · Grok · Google |
| **Image engines (8 API/local)** | Google Gemini · OpenAI GPT Image · ByteDance Seedream (layer split) · Alibaba Qwen / Wan 2.7 · xAI Grok Imagine · Zhipu GLM-Image · any OpenAI-compatible or AI-adapted custom relay · local ComfyUI |
| **Video engines (6)** | Seedance · Kling · Wan · Gemini Omni · any OpenAI-compatible or AI-adapted custom relay · local ComfyUI |

Capability matrix, default models, sizes, and relay setup → [Provider reference](docs/providers.en.md)

## 💬 QQ Group

Scan the QR code or click to join [2152028059](https://qm.qq.com/q/tSdwksCXrW).

<a href="https://qm.qq.com/q/tSdwksCXrW"><img src="docs/assets/readme/qq-group.webp" alt="dsh-image-gen QQ Group 2152028059 QR code" width="200" /></a>

## 📚 More

[FAQ](docs/faq.md) · [Canvas &amp; film guide](docs/canvas.md) · [Provider reference](docs/providers.en.md) · [Data &amp; privacy](docs/privacy.md) · [Releases](https://github.com/shanliuling/dsh-image-gen/releases) · [Contributing](CONTRIBUTING.md)

<div align="center">

<br />

<a href="https://linux.do/"><img src="https://img.shields.io/badge/LINUX%20DO-community-555?style=for-the-badge" alt="LINUX DO" height="40" /></a>

<sub>[Apache-2.0](LICENSE) · China mirror by [AtomGit](https://atomgit.com/shanliuling/dsh-image-gen)</sub>

**Like it? Drop a ⭐ Star so more creators find it.**

</div>
