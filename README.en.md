<div align="center">

<img src="docs/assets/readme/hero-zh.webp" alt="dsh-image-gen — Native AI Visual Studio for DeepSeek Harness" width="100%" />

<p><a href="README.md">简体中文</a> · <strong>English</strong></p>

# <img src="assets/dsh-image-gen-icon.jpg" alt="" width="52" height="52" align="middle" /> dsh-image-gen

### Turn DeepSeek Harness into a Native AI Visual Studio

**Zero-key subscriptions · Connect any image/video model, relay, or local ComfyUI (AI auto-adapts new APIs) · Batch chat generation, infinite-canvas refinement, and AI-directed short films.**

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

## What makes it different

- **Zero-key start**: No API key required—sign in with your existing ChatGPT, Grok, or Google subscription and start generating right away.
- **Connect any provider or relay**: Major image/video engines and local ComfyUI are built in, and any new relay or custom API can be wired automatically by handing its public docs to the Agent—complete with AI diagnostics, one-click setup, reviewable diff cards, instant undo, and keys kept strictly local.
- **Batch in chat, refine on canvas**: Generate up to 10 cohesive images in one prompt, keep editing or turn any shot straight into video; open the infinite canvas for side-by-side multi-model PK, sketch-to-image, red-brush circle-to-edit, and one-click object removal with outside pixels untouched.
- **AI-directed short films**: The canvas assistant lays out up to 12 storyboard shots and reworks only the broken takes after visual review—nothing bills until you confirm; pure-JS lossless MP4 assembly in ~1s with no FFmpeg required.
- **12,000+ assets out of the box**: 970+ curated visual cases, 5,500+ cover recipes, and 6,000+ character references ready to send to canvas, plus transparent layer decomposition, native SVG vector output, and animated GIF generation & per-frame redraw.

## Live demos

<table>
  <tr>
    <td width="50%" valign="top">
      <b>Batch Images &amp; Video in Chat, Split Canvas in One Click</b><br />
      <sub>Switch between key-free subscriptions or any image/video model beside the composer, run concurrent batch prompts, and slide out the canvas anytime.</sub><br /><br />
      <img src="docs/assets/readme/demo-dock-chat.webp" alt="Unified composer Dock, key-free subscription batch generation, and split Visual Studio toggle" width="100%" />
    </td>
    <td width="50%" valign="top">
      <b>Inspiration Home: 970+ Cases Sent Straight to Canvas</b><br />
      <sub>4 creation starter modes plus curated cases, cover recipes, and character references—send any style straight to canvas or ask AI to remix it.</sub><br /><br />
      <img src="docs/assets/readme/demo-inspiration-canvas.webp" alt="Inspiration Home, collapsible capsule navigation, and one-click send to canvas" width="100%" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>Infinite Canvas Refinement: Multi-Model PK &amp; Circle-to-Edit</b><br />
      <sub>Quick-pick saved prompts, compare models side by side, sketch-to-image, add arrow/text notes, and inpaint or erase in place with outside pixels untouched.</sub><br /><br />
      <img src="docs/assets/readme/demo-canvas-capsule.webp" alt="Infinite canvas selection-aware capsule, multi-model PK, annotations, and circle-to-edit" width="100%" />
    </td>
    <td width="50%" valign="top">
      <b>AI Storyboard Director: Layout · Review · ~1s Lossless MP4</b><br />
      <sub>Expand the embedded DSH assistant to draft a storyboard DAG, rewrite only broken shots with a confirmation bar, and remux MP4 in ~1s without FFmpeg.</sub><br /><br />
      <img src="docs/assets/readme/demo-canvas-film.webp" alt="Infinite canvas embedded AI assistant storyboard layout, targeted review rework, and lossless MP4 export" width="100%" />
    </td>
  </tr>
</table>

## Quick start

1. **Install** (Node.js `^22.19.0` or `>= 24.0.0`): run the command at the top in your DSH root, or paste it into chat for the Agent to install.
2. **Connect a channel** (**Plugins → Installed → dsh-image-gen**): click **Sign in** for 0-Key subscriptions, paste an API key to fetch models, or click **Ask AI to add provider / Set up with AI** to review and apply a diff card with undo support.

<p align="center">
  <img src="docs/assets/readme/demo-channel-ai.webp" alt="Simplified channel settings and reviewable AI configuration diff card" width="82%" />
</p>

3. **Try these prompts**:

```text
4 cohesive comic panels of "DSH Whale-chan & Nailong debugging at 2 AM", bright 2D anime style, 16:9
Lay out an 18-second 3-shot storyboard on this canvas with auto-sectioned layout
Use Seedream to decompose this poster into separate transparent PNG layers
```

## Universal provider & engine support

Major official providers, key-free subscriptions, and local ComfyUI work out of the box—and the Agent can parse public API docs to adapt any new relay or custom protocol on the fly:

| Integration | Built-in & extensible support |
| :-- | :-- |
| **Key-free subscriptions** | **ChatGPT** · **Grok** · **Google** — sign in directly with zero API key cost |
| **Official image & video engines** | **Google Gemini** (Interactions / `generateContent`) · **OpenAI GPT Image** (`svg` / `gif` / transparent alpha) · **ByteDance Seedream** (layer decomposition) · **Alibaba Qwen / Wan** · **xAI Grok** · **Zhipu GLM-Image** · **Seedance** · **Kling** · **Gemini Omni** |
| **Any relay & local workflows** | **Any OpenAI-compatible gateway** · **Any custom third-party API (Agent reads public docs, wires protocol & live-tests)** · **Local ComfyUI multi-workflow** |

Per-provider parameters, isolated proxies (HTTP / HTTPS / SOCKS5), and strict SSRF-safe downloads → [Provider reference](docs/providers.en.md)

<details>
<summary><strong>🛠️ Architecture &amp; 15 native Agent tools</strong></summary>

<br />

| Area | Agent tools | Capabilities &amp; safety guarantees |
| :-- | :-- | :-- |
| **Image &amp; assets** | `generate_image` / `generate_images` | Single or up to 10 queued images; bitmaps, animated `gif`, native `svg`, alpha transparency, per-item failure isolation |
| | `edit_image` | Multi-reference edits, mask inpainting, per-frame GIF redraw; accepts `source_path` so text-only LLMs can drive edits |
| | `decompose_image_layers` | Seedream 5.0/5.5 layer split exporting `base.png`, transparent layer PNGs, and coordinate `manifest.json` |
| | `find_inspiration` | Searches the bundled 976-case prompt snapshot library |
| **Video &amp; lossless remux** | `plan_video` / `generate_video` / `video_result` | Revision-locked film plans with user confirmation; text/first-last-frame/reference video &amp; resumable background polling |
| | `merge_videos` | Pure-JS in-memory H.264/AAC remuxer powered by `mediabunny` (rewrites keyframe SPS/PPS, optional mute, zero FFmpeg dependency) |
| **Canvas director** | `canvas_state` / `view_canvas` | Reads DAG state &amp; `stale` flags or renders selection screenshots + up to 4 originals for visual review (read-only, zero billing) |
| | `layout_canvas_storyboard` / `canvas_mutate` | Declarative storyboard compiler (≤ 12 shots / ≤ 8 character cards) &amp; targeted `review_note` rewrites (**strictly draft-only, zero auto-billing**) |
| **Self-adapting channels** | `propose_custom_channel` / `propose_channel_update` | Parses public API docs into live-tested custom protocols, or emits key-free reviewable parameter diff cards |

- **Under the hood**: SHA-256 content-addressed original vault (preserves lossless PNG/GIF bytes) · streaming server-side ZIP export · workspace-scoped canvas persistence · 2 bundled skills (`install-dsh-image-gen`, `configure-custom-provider`) · UI in English / 中文 / Français / Русский.

</details>

## 💬 Community

<table>
  <tr>
    <td width="38%" align="center" valign="middle">
      <b>QQ Group</b><br />
      <sub>Scan or join <a href="https://qm.qq.com/q/tSdwksCXrW">2152028059</a></sub><br /><br />
      <a href="https://qm.qq.com/q/tSdwksCXrW"><img src="docs/assets/readme/qq-group.webp" alt="dsh-image-gen QQ Group 2152028059 QR code" width="160" /></a>
    </td>
    <td width="62%" align="center" valign="middle">
      <sub>Thanks to every developer helping build this project · <a href="https://github.com/shanliuling/dsh-image-gen/graphs/contributors">View all contributors</a></sub><br /><br />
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

## 📚 More

[FAQ](docs/faq.md) · [Provider reference](docs/providers.en.md) · [Data &amp; privacy](docs/privacy.md) · [Releases](https://github.com/shanliuling/dsh-image-gen/releases) · [Contributing](CONTRIBUTING.md)

<div align="center">

<br />

<a href="https://linux.do/"><img src="https://img.shields.io/badge/LINUX%20DO-community-555?style=for-the-badge" alt="LINUX DO" height="40" /></a>

<sub>[Apache-2.0](LICENSE) · China mirror by [AtomGit](https://atomgit.com/shanliuling/dsh-image-gen)</sub>

**Useful? Drop a ⭐ Star so more creators and Agents discover it.**

</div>
