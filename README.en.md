<div align="center">

<img src="docs/assets/readme/hero-en.webp" alt="dsh-image-gen feature overview" width="100%" />

<br />

<p><a href="README.md">简体中文</a> · <strong>English</strong></p>

# <img src="assets/dsh-image-gen-icon.jpg" alt="dsh-image-gen" width="58" height="58" align="middle" /> dsh-image-gen

### Draw by talking, right inside DeepSeek Harness

<p><b>Batch generation from one message · Animated GIFs · A canvas the AI can actually read · Agent-picked prompts from 500+ examples · Subscription sign-in, no API key</b></p>

<p>
  <a href="https://www.npmjs.com/package/dsh-image-gen"><img src="https://img.shields.io/npm/v/dsh-image-gen?style=flat-square&color=4f6ef7" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/dsh-image-gen"><img src="https://img.shields.io/npm/dm/dsh-image-gen?style=flat-square&color=10b981" alt="npm downloads" /></a>
  <a href="https://trendoday.com/github/repo/shanliuling/dsh-image-gen"><img src="https://trendoday.com/badge/github/repo/shanliuling/dsh-image-gen.svg?style=flat" alt="Trendoday · GitHub Trending TypeScript daily rank #8" /></a>
  <a href="https://dshmarket.com/categories/workflow/"><img src="https://img.shields.io/badge/DSH%20Market-Workflow%20downloads%20%232-A45023?style=flat-square" alt="DSH Market Workflow category download rank #2" /></a>
  <a href="https://github.com/shanliuling/dsh-image-gen/stargazers"><img src="https://img.shields.io/github/stars/shanliuling/dsh-image-gen?style=flat-square" alt="GitHub stars" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache%202.0-f5c542?style=flat-square" alt="License: Apache-2.0" /></a>
  <a href="https://linux.do/"><img src="https://img.shields.io/badge/LINUX%20DO-Community-555?style=flat-square" alt="LINUX DO" /></a>
</p>

<p>
  <a href="https://trendshift.io/repositories/167406"><img src="https://trendshift.io/api/badge/repositories/167406" alt="GitHub Trending TypeScript daily rank #8 · Trendshift" width="182" height="40" /></a>
  <a href="https://trendoday.com/github/repo/shanliuling/dsh-image-gen"><img src="https://trendoday.com/badge/github/repo/shanliuling/dsh-image-gen.svg" alt="GitHub Trending TypeScript daily rank #8 · Trendoday" height="40" /></a>
  <a href="https://atomgit.com/shanliuling/dsh-image-gen"><img src="https://atomgit.com/shanliuling/dsh-image-gen/star/new_badge.svg" alt="AtomGit" height="40" /></a>
</p>

<p>
  <a href="#just-say-it">Just say it</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#core-capabilities">Core Capabilities</a> ·
  <a href="#provider-support">Provider Support</a> ·
  <a href="#sponsors-and-partners">Sponsors and partners</a> ·
  <a href="#faq">FAQ</a>
</p>

<br />

<table>
  <tr>
    <td width="50%" align="center"><b>🔁 One message, a whole set</b><br /><sub>5 scenes in one message, generated one by one</sub></td>
    <td width="50%" align="center"><b>✏️ Sketch it, circle it, done</b><br /><sub>Circle the sword → an axe · stick figure → finished art</sub></td>
  </tr>
  <tr>
    <td><a href="#chat-batch"><img src="docs/assets/readme/hero-batch.webp" alt="One message with 5 scenes; the Agent generates each and collects them in the Gallery" width="100%" /></a></td>
    <td><a href="#ai-canvas"><img src="docs/assets/readme/hero-canvas.webp" alt="Circling a sword on the canvas to turn it into an axe, then turning a stick figure into an anime swordswoman" width="100%" /></a></td>
  </tr>
</table>

</div>

<br />

`dsh-image-gen` is a native image creation plugin for DeepSeek Harness. Instead of bolting an image button onto the chat, it **teaches the Agent itself to make images**: it can plan and generate a whole set in one go, read your sketches and selections on the canvas, and pull the right style template from the inspiration library on its own. When you want fine-grained control, Studio, multi-model comparison, and the Gallery are one click away.

> **Already paying for ChatGPT, Grok, or Google? Just sign in and start generating—no separate API key purchase needed.**

Supports: Gemini · OpenAI / Compatible · Seedream · DashScope · Grok Imagine · GLM-Image · Local ComfyUI

```bash
pnpm dsh plugin --profile web add dsh-image-gen@latest
```

> See [Releases](https://github.com/shanliuling/dsh-image-gen/releases) for what changed in each version.

## Sponsors and partners

<p align="center"><sub>These links are clearly disclosed as sponsored or partner links. Clicking is optional, and current offers, rewards, and terms are set by each sponsor.</sub></p>

<table>
  <tr>
    <td width="50%" valign="top" align="center">
      <h3><a href="https://go.open-design.ai/?utm_source=affiliate&utm_medium=creator&utm_campaign=affiliate_evergreen&utm_content=aff_093&ref=e8f677cf30674cdeb2cebbde5abfcaef"><img src="docs/assets/readme/opendesign-router-logo.svg" alt="OpenDesign Router" height="32" /></a></h3>
      <p><strong>OpenAI-compatible multimodal gateway</strong></p>
      <p align="left">The plugin includes a quick preset for its endpoint and recommended models. This referral link may support project maintenance.</p>
    </td>
    <td width="50%" valign="top" align="center">
      <h3><a href="https://modelgo.ai/?utm_source=dsh-image-gen&utm_medium=sponsorship&utm_content=readme&campaign_id=dsh-image-gen&ad_group_id=readme"><img src="docs/assets/readme/modelgo-logo.svg" alt="ModelGo" width="38" height="27" /> ModelGo</a></h3>
      <p><strong>All-in-one AI model platform</strong></p>
      <p align="left">One API key can access Claude, GPT, Gemini, DeepSeek, and current image, audio, and video models.</p>
      <p><strong>🎁 50% off DeepSeek V4.1 Flash 1214 · Up to US$25 first-recharge reward</strong></p>
    </td>
  </tr>
</table>

<div align="center">
  <a href="https://modelgo.ai/?utm_source=dsh-image-gen&utm_medium=sponsorship&utm_content=readme&campaign_id=dsh-image-gen&ad_group_id=readme">
    <img src="docs/assets/readme/modelgo-sponsor.webp" alt="ModelGo sponsor banner" width="100%" />
  </a>
  <br />
  <sub>ModelGo sponsor banner · Click the image for current offer details</sub>
</div>

---

## Just say it

No parameters to learn, no pages to switch. Just say it in a DSH chat:

| You say | What the plugin does |
| :-- | :-- |
| "Make 4 illustrations for my *Coffee Shop Grand Opening* post, consistent flat style, 16:9" | 🔁 **Batch generation in chat**: the Agent splits the request into 4 prompts and generates them one by one, all delivered in a single reply |
| "Draw a coffee shop menu in hand-drawn style #123" | ✨ **Inspiration on autopilot**: the Agent searches the 500+ example library for that style, then applies the template |
| "Turn the sketch I drew on the canvas into a finished illustration" | ✏️ **Reads the canvas**: the Agent looks at your canvas selection and turns the draft into an image |
| "Turn the sword I circled into an axe, keep everything else" | 🎯 **Edit what you circle**: the Agent edits the area you marked |
| "Keep this character exactly the same, but put them in a snowy scene" | 🎭 **Identity consistency**: edits keep the same person or object instead of a lookalike |
| "Same prompt, one from GPT and one from Gemini, side by side" | ⚖️ **Multi-model comparison**: runs several models concurrently and lays the results out on one canvas |
| "Turn this character into a looping GIF of them waving" | 🎞️ **Animated GIFs**: generates a looping animation that plays in the card, with speed control and per-frame edit notes |

<img src="docs/assets/readme/workflow-overview-en.webp" alt="dsh-image-gen complete AI image creation workflow" width="100%" />

---

## Quick Start

### Hardened downloads (opt-in)

Two optional settings harden the paths that leave this machine, both off by default:

- `strictImageDownloads`: result URLs must be public HTTPS on port 443. DNS answers are validated and pinned for the request, redirects from provider results are never followed, and responses respect the image byte limit.
- `requireHostAdmission`: the plugin's web routes refuse requests with 503 whenever the host's connection admission service is absent or fails, instead of serving them unguarded.

They stay off by default because a TUN proxy or a custom corporate resolver can intentionally answer with private-range addresses; enabling either setting assumes your egress is direct.

### 1. Install the plugin

Requirements: DeepSeek Harness stable version, Node.js `^22.19.0` or `>= 24.0.0`.

Run this command from your DeepSeek Harness project root:

```bash
pnpm dsh plugin --profile web add dsh-image-gen@latest
```

> 💬 **Power-user tip:** You can also send this directly to the Agent in a DSH chat:<br />
> `Install the image generation plugin by running this command in the terminal: pnpm dsh plugin --profile web add dsh-image-gen@latest`

<details>
<summary><strong>Alternative installation methods (global / GitHub / local development)</strong></summary>

```bash
# If dsh is installed globally:
dsh plugin --profile web add dsh-image-gen@latest

# Install the latest source directly from GitHub:
pnpm dsh plugin --profile web add git+https://github.com/shanliuling/dsh-image-gen.git

# Clone the repository and install it for local development:
git clone https://github.com/shanliuling/dsh-image-gen.git
pnpm dsh plugin --profile web add ./dsh-image-gen
```

</details>

### 2. Configure a Provider

Expand **Advanced** in the plugin settings (collapsed by default); it contains **Per-provider proxy settings** and the **Infinite canvas** tldraw license key. The proxy list shows only configured providers by default; switch to **Unconfigured** or **All** to see others. For each provider choose **Inherit host** (default; unchanged network behavior), **Direct** (bypass the DSH application-level proxy), or **Use proxy** for each provider. Enter an `http://`, `https://`, or `socks5://` address reachable from the DSH host, such as `http://127.0.0.1:7890`. Do not include a username, password, path, or query. All OpenAI-compatible relay channels share that provider's setting. Chat model routing is unchanged. After saving, use **Test connection** for cloud providers or ComfyUI; for subscriptions this button only checks sign-in status.

The provider setting applies to API calls, task polling, model lists, and ordinary result downloads. Browser pages used for subscription sign-in still use the browser's network settings. Strict URL downloads require a validated direct connection and fail explicitly with a provider proxy rather than bypass it or relax validation. Seedream layer decomposition follows `strictImageDownloads` for its layer downloads too: by default they are ordinary result downloads and can use an explicit proxy; with strict downloads on they are strict and do not support one.

After restarting DSH, click the **Plugins** icon in the left sidebar, then click **dsh-image-gen** under **Installed** — the Image Generation settings form lives on the plugin's detail page:

**Plugins panel → Installed → dsh-image-gen**

> DSH 0.1.5 and earlier have no Plugins panel; the entry there is **Settings → Plugins → Plugin Configuration → Image Generation**. The same plugin build supports both.

Choose a Provider, enter your API key, and adjust the model, Endpoint / Base URL, and workspace-save options as needed. Once the key is stored, click **Test connection** to verify it, or **Fetch models** to pull every image-capable model the provider offers—no manual lookups needed. For ComfyUI, enter an address reachable by the DSH Host and import an **API Format Workflow JSON** file. With several workflows imported, switch between them from the image button next to the chat input.

Recognized image models are added to **Selectable models** automatically. Click a model in **Other models** to add it, then click it again in **Selectable models** to make it the default. After saving, these models appear in the Studio, composer, and multi-model comparison pickers. Use `×` to remove a model (removing the current default advances the default to the next selectable model); later fetches or automatic discovery will not add it back.

Already paying for ChatGPT, Grok, or Google? No API key needed: expand the matching subscription Provider row, click **Sign in** and complete the authorization in your browser, then start generating (and editing) right away.

<div align="center">
  <img src="docs/assets/readme/config.webp" alt="Choosing the default Provider on the plugin detail page, checking channel status, and switching channels from the chat input" width="100%" />
  <br />
  <sub>Pick a default Provider → check each channel's key / sign-in status → switch channels right from the chat input.</sub>
</div>

### 3. Start creating

Describe the image you want directly in chat:

```text
Create a cinematic cyberpunk cat on a neon street at night, 16:9.
```

Want a whole set? Just say how many and what should stay consistent:

```text
Make 5 images for my "Weekend Camping Checklist" post: tent, stove, sleeping bag, lights, snacks. Consistent Japanese hand-drawn style, 3:4.
```

You can also upload a reference image directly for style transfer or editing:

```text
Keep the character and composition unchanged, then add black sunglasses to the cat.
```

<br />

<div align="center">
  <img src="docs/assets/readme/chat-example.webp" alt="Chat generation and editing example" width="60%" />
  <br />
  <sub>In-chat generation, editing, and continuous refinement.</sub>
</div>

<br />

For more precise parameter control, open **Gallery** from the conversation header, then switch between **Gallery / Studio / Inspiration / Favorites**. On DSH versions with the global left sidebar, the **Images** entry there opens the same gallery.

---

## Core Capabilities

<a id="chat-batch"></a>

### 🔁 Batch generation in chat: one message, a whole set

Post illustrations, storyboards, series art, or several variations on a theme—without asking for them one at a time.

- Describe how many images you want and what they share. The Agent plans the set of prompts itself, **up to 10 images per call**, attached in order to a single reply.
- Aspect ratio, resolution, model, and Provider can be set once for the whole set to keep it consistent.
- Images generate one after another, and **one failure never stops the rest**: the reply reports "X of Y generated" and lists what failed and why.
- Works with local ComfyUI and subscription channels too.

<div align="center">
  <img src="docs/assets/readme/chat-batch.webp" alt="One message asks the Agent for 5 anime illustrations; a failed one is retried and the set lands in the Gallery" width="100%" />
  <br />
  <sub>One message with 5 scenes → the Agent plans two batches → images arrive one by one, the failed one is retried on its own → the whole set lands in the Gallery. (Waiting sped up.)</sub>
</div>

> **How is this different from Studio batches?** Chat batches are a **set of different images** the Agent plans for you (say, 4 illustrations of different scenes). Studio batches are **several candidates for the same prompt**, and you keep the ones you like.

<br />

<a id="ai-canvas"></a>

### ✏️ A canvas the AI can actually read

Sketch on an infinite canvas, lay out references, circle what should change, then just tell the AI what you want. **The Agent sees what is on the canvas and what you have selected**, so there is no need to screenshot, upload, or describe positions.

- **Sketch → image**: draw a rough outline, select it, and say "make this a cartoon character".
- **Edit what you circle**: mark an area on an existing image and say "turn this into an axe"; the Agent edits the circled area. The model regenerates the whole image, so the rest usually stays the same but is not guaranteed to.
- **Erase / Local redraw**: select an image on the canvas, click **Erase** or **Local redraw**, and paint over the area with the red brush (a closed loop fills its interior). Erase runs right away; Local redraw also takes one line describing the change. **Every pixel outside the painted area stays byte-identical to the original**; the result replaces the image in place, one Ctrl+Z restores the original, and the result is saved to the Gallery. Requires a workbench channel that supports image editing.
- **Combine references**: drag images from Recent generations or the Gallery onto the canvas, or click Send to canvas on a thumbnail, then select several together as references. Repeated imports of the same history item are deduplicated.
- Every result stays on the canvas, so you can keep iterating from any version.

> **HTTPS deployment note**: tldraw 5 treats HTTPS on a non-localhost host as production and requires a valid tldraw license key before it will render the infinite canvas. Enter your key in **Advanced → Infinite canvas** in the plugin settings (the configuration field is `tldrawLicenseKey`). Without one, the canvas stops rendering after about five seconds and the console reports `No tldraw license key provided!`; all other image features keep working. You can request a license at [tldraw.dev](https://tldraw.dev/get-a-license/trial) (a 100-day trial is available).

<div align="center">
  <img src="docs/assets/readme/canvas-edit.webp" alt="Circle the sword on the canvas, say one sentence, and the Agent swaps only the sword for an axe" width="100%" />
  <br />
  <sub><b>Edit what you circle</b>: circle the swordswoman's blade, ask for an axe, and the Agent confirms what you marked, then edits that area.</sub>
  <br /><br />
  <img src="docs/assets/readme/canvas-sketch.webp" alt="Draw a stick-figure sketch on the canvas and the Agent turns it into an anime swordswoman with the same pose" width="100%" />
  <br />
  <sub><b>Sketch → image</b>: doodle a stick figure holding a sword, select it, ask for "the previous style", and the pose and framing follow your sketch. (Waiting sped up.)</sub>
</div>

<br />

### 💬 In-chat generation, editing, and revision switching

- Use natural language for text-to-image, image-to-image, multi-image reference, and style transfer.
- **Identity consistency**: when you ask to keep a person, character, or object the same, the plugin tells the model to reuse the subject from the references and change only the scene, clothing, pose, or style, rather than drawing a similar-looking replacement.
- Edit the original prompt to regenerate, then switch between revisions on the same image card.

<br />

<div align="center">
  <img src="docs/assets/readme/regenerating.webp" alt="Image regeneration in progress" width="46%" />
  <img src="docs/assets/readme/revision-switcher.webp" alt="Switching between generated revisions on the same image card" width="46%" />
  <br />
  <sub>Regenerate in place after editing the prompt, then switch between previous results on the same image card.</sub>
</div>

<br />

### 🧭 DSH 0.3 integration: session panel and turn deliverables

- **Session panel activity**: when a chat calls `generate_image`, `generate_images`, `edit_image`, or `decompose_image_layers`, the DSH 0.3 session panel shows an **Image generation** activity with running, done, failed, or canceled status. Entries show a prompt summary or the tool name, and finished items also show the Provider and model.
- **Turn deliverables**: with **Save to workspace** enabled, successfully generated images are registered as deliverables for the current turn; compatible DSH 0.3 versions list them in the turn-end deliverables card.
- On DSH 0.2 these integrations are skipped automatically and existing behavior is unchanged.

<br />

### 🎞️ Animated GIFs: generate, play, edit by frame

With a GIF-capable model such as GPT Image 2.6, just ask for a "GIF" or "animation" in chat to get a looping animation, including animating the character from a reference image. Frame count and timing can be set with `frame_count` (2–16) and `frame_duration_ms` (20–2000 ms).

- When a result is a GIF, the chat card plays it: set the speed (0.2×–2×) from its corner, and the toolbar's download menu saves the GIF at the current or the original speed, or the frame on screen as PNG. The enlarged view adds a play button and a frame timeline (hover to preview a frame, click to stop on it) next to the speed. In the Gallery, GIF tiles carry a badge and play on hover, and the enlarged view plays and downloads them the same way. Drag out the GIF file or copy a single frame to the clipboard. OpenAI and compatible channels can regenerate GIFs. For subscription GIFs, the card and Gallery hide the Regenerate action.
- A GIF card's **Edit** chip (or **Edit frames** in the enlarged view) takes notes on frames: click a spot on the picture to leave a note, which shows only on its own frame, or switch to **All frames** to see them together; send once to redraw the whole animation from your notes, kept as a new version that plays (OpenAI and compatible channels only, and the relay must support image editing; otherwise one click turns the notes into a plain regeneration).
- Supported channels: official OpenAI and OpenAI-compatible relays (the model and relay must support GIF). ChatGPT subscriptions can also animate reference images with `edit_image` in chat where the account supports it.

#### 🖼️ SVG vector output

Generation can also return a vector document: pass `output_format: "svg"` to `generate_image` (official OpenAI and compatible relays, **text-to-image only** — the edits endpoint does not produce SVG).

- The result does appear as a chat card: the card draws the vector image itself (open it to zoom without loss), and its toolbar copies the markup, downloads the `.svg`, or opens the saved file in the sidebar. DSH attachments store png/jpeg/webp/gif only, so the card renders the markup from the tool result; the Gallery and version history still keep bitmaps only.
- A vector document has no pixel grid, so `size` / `aspect_ratio` / `image_size` are not sent and the result says so; `frame_count` / `frame_duration_ms` belong to GIF and are rejected alongside SVG.

<br />

### ✨ 500+ prompt inspirations, and the Agent finds them for you

Ships with a hand-drawn style cookbook (styles / layouts / theme colors) and the awesome-gpt-image-2 example set: 500+ ready-to-reuse prompts.

- **Name it in chat**: say "use style #123", "make it an infographic layout", or "Morandi palette", and the Agent searches the library first, then applies the template to your topic. Styles, layouts, and theme colors can be combined.
- **Browse in the UI**: filter, favorite, copy, or send a prompt straight to Studio (see the Studio demo below).
- Images are cached locally, so browsing and learning consume no tokens or generation quota.
- **Character maker**: the Inspiration entry includes a native character recipe panel for searching portraits, costumes, and poses. Bring the selected references and a structured prompt into Studio in one step. Images load on demand and stay out of the plugin bundle.

<br />

<div align="center">
  <img src="docs/assets/readme/inspiration-library.webp" alt="Prompt inspiration library" width="100%" />
  <br />
  <sub>Find inspiration first, then send a prompt to Studio. Browsing and copying from the local cache consume no generation quota.</sub>
</div>

<br />

### 🎛️ Studio: hands-on control, no chat needed

When you want precise control, open **Gallery → Studio** from the conversation header or the sidebar's **Images** entry, and every parameter is right there.

- **Start from inspiration**: click "Send to Studio" in the inspiration library and the prompt is filled in.
- **Every parameter in view**: pick the Provider, model, aspect ratio, quality, and watermark separately; generate 1–4 candidates. A single-model, single-image success is saved to the Gallery automatically; multi-image candidates and comparisons still wait for you to pick and save.
- The provider picker shows configured providers by default; check "Show all providers" to see the rest.
- Each provider remembers its aspect ratio, resolution, generation quality, and watermark choices.
- **Keep editing past results**: drag an image in from Recent generations and click "Continue editing" to make it the image-to-image reference (up to 5).
- Switch between single model and multi-model comparison in one click.

<br />

<div align="center">
  <img src="docs/assets/readme/studio.webp" alt="Picking a prompt from the inspiration library, sending it to Studio, and generating a poster" width="100%" />
  <br />
  <sub>Pick a prompt from the library → send it to Studio → set parameters and generate → a single success lands in the Gallery; multi-image or comparison results wait for you to choose. (Waiting sped up.)</sub>
  <br /><br />
  <img src="docs/assets/readme/studio-ref.webp" alt="Dragging an image in from Recent generations and clicking Continue editing to use it as a reference" width="100%" />
  <br />
  <sub>Drag an image in from Recent generations → "Continue editing" → Studio switches to image-to-image with it as the reference.</sub>
</div>

<br />

### ⚖️ Side-by-side multi-model comparison

Run the same prompt and reference images across multiple models concurrently, then compare and save the results on one canvas.

<br />

<div align="center">
  <img src="docs/assets/readme/multi-model-compare.webp" alt="Comparing the same prompt across multiple image models" width="100%" />
  <br />
  <sub>Compare results from different models on one canvas, then save the images you prefer in a batch.</sub>
</div>

<br />

### 🖼️ Gallery, favorites, and batch management

- Manage images saved from chat and Studio in one place, isolated by workspace.
- Search, filter, favorite, download, continue editing, regenerate, and batch-manage results.
- **Edit in canvas**: from a static image's enlarged preview, click **Edit in canvas** to close the preview, open the Studio infinite canvas, and land the image selected and focused in view; an image already on the canvas is focused in place.

<br />

<div align="center">
  <img src="docs/assets/readme/gallery-management.webp" alt="Gallery filtering, favorites, and batch management" width="100%" />
  <br />
  <sub>Filter, favorite, and batch-manage gallery items while keeping data isolated by workspace.</sub>
</div>

<br />

### 🧩 Multiple local ComfyUI workflows

Bring private image generation on your local GPU directly into Agent conversations.

- Import and manage multiple named workflows with prompt presets and common placeholders.
- Let the Agent select a workflow by name for text-to-image, image-to-image, or batch generation in chat.
- Placeholders: `{{prompt}}`, `{{seed}}`; with `{{width}}`/`{{height}}` the size or aspect ratio the Agent asks for takes effect (1024×1024 by default); for editing put `{{image}}` in a LoadImage input, one per reference image, filled in node order.

> ComfyUI is not yet integrated into Studio or multi-model comparison.

<br />

<div align="center">
  <img src="docs/assets/readme/comfyui-workflows.webp" alt="Multiple named ComfyUI workflow settings" width="58%" />
  <br />
  <sub>Maintain independent workflows for different tasks and let the Agent select them precisely by name.</sub>
</div>

<br />

---

## Provider Support

| Provider | Chat generation | Chat batch | Chat editing | Studio | Multi-model comparison | GIF |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Google Gemini** | ✅ | ✅ | ✅ Multiple | ✅ | ✅ | — |
| **OpenAI Images** | ✅ | ✅ | ✅ Multiple | ✅ | ✅ | ✅ |
| **OpenAI Compatible (relay)** | ✅ | ✅ | ✅ Multiple | ✅ | ✅ | ✅ |
| **ByteDance Seedream / Volcengine Ark** | ✅ | ✅ | ✅ Multiple | ✅ | ✅ | — |
| **Aliyun DashScope / Qwen Image / Wan 2.7** | ✅ | ✅ | ✅ Multiple | ✅ | ✅ | — |
| **xAI Grok Imagine** | ✅ | ✅ | ⚠️ Limited | ✅ | ✅ | — |
| **Zhipu GLM-Image** | ✅ | ✅ | — | ✅ | ✅ | — |
| **Local ComfyUI** | ✅ | ✅ | ✅ Multiple | — | — | — |
| **ChatGPT subscription (key-free)** | ✅ | ✅ | ✅ Multiple | ✅ | ✅ | Chat edits only |
| **Grok subscription (key-free)** | ✅ | ✅ | ✅ Multiple | ✅ | ✅ | — |
| **Google subscription (key-free)** | ✅ | ✅ | ✅ Multiple | ✅ | ✅ | — |

> Studio and multi-model comparison currently support cloud Providers only (subscription channels included). Multi-model comparison uses the model configured for each Provider in Settings.
> Zhipu GLM-Image does not support image-to-image upstream. xAI image editing goes through the OpenAI-compatible protocol (multipart); some gateways may need further adaptation.
> Subscription channels work through account sign-in (no API key). Edits ride each channel's edit endpoint (up to 5 reference images), with aspect ratio and quality selectable directly in Studio.
> Chat generation and editing on OpenAI and compatible channels can produce an animated GIF directly, for example animating the character in a reference image (the model and relay must support it; editing also needs the relay to support image edits); frame count and timing options are in the [Provider configuration reference](docs/providers.en.md). For ChatGPT subscriptions, GIF requests are limited to chat edits with reference images.
> The DashScope channel also supports `wan2.7-image` and `wan2.7-image-pro`; Wan 2.7 has a 768×768 minimum, so Studio offers 1K and 2K tiers.
> The OpenAI Compatible channel includes a built-in **OpenDesign Router** quick preset to prefill `https://amr-link.open-design.ai/v1` and popular multimodal image models; see the [Provider configuration reference](docs/providers.en.md#opendesign-router-openai-compatible-preset).

📖 **For default models and endpoints, per-Provider aspect ratios and quality tiers, size tables, watermarks, relay edit formats, and other advanced settings, see the [Provider configuration reference](docs/providers.en.md).**

---

## Sponsors and partners

This project may show clearly disclosed sponsored and partner links. Opening these links may support maintenance of the project. They are optional and do not affect plugin functionality or Provider choice. Offers, rewards, and terms are subject to the sponsor's current page.

### OpenDesign Router

[OpenDesign Router](https://go.open-design.ai/?utm_source=affiliate&utm_medium=creator&utm_campaign=affiliate_evergreen&utm_content=aff_093&ref=e8f677cf30674cdeb2cebbde5abfcaef) is an OpenAI-compatible multimodal gateway. The plugin settings include a quick preset for its endpoint and recommended models. This is a project referral link, and using the service through it may support ongoing maintenance.

### ModelGo

[ModelGo](https://modelgo.ai/?utm_source=dsh-image-gen&utm_medium=sponsorship&utm_content=readme&campaign_id=dsh-image-gen&ad_group_id=readme) is an all-in-one AI model aggregation platform. One API key can access Claude, GPT, Gemini, DeepSeek, and current multimodal image, audio, and video models. The sponsor currently advertises 50% off DeepSeek V4.1 Flash 1214 for new registrations and up to US$25 in first-recharge rewards. See the ModelGo page for current offer details.

<div align="center">
  <a href="https://modelgo.ai/?utm_source=dsh-image-gen&utm_medium=sponsorship&utm_content=readme&campaign_id=dsh-image-gen&ad_group_id=readme">
    <img src="docs/assets/readme/modelgo-sponsor.webp" alt="ModelGo sponsor banner" width="100%" />
  </a>
</div>

---

## Data and Privacy

- **BYOK:** API keys are stored through the DSH Credentials service and are never displayed in plaintext on the settings page.
- **Subscription sign-in:** Subscription tokens are saved in DSH Credentials after your authorized sign-in, fully isolated from API keys; the browser side never touches a token.
- **Cloud requests:** The prompt and reference images used for a request are sent to the selected Provider. Follow that Provider's terms of service.
- **Provider image downloads:** Ordinary downloads use the provider's routing setting, inheriting the host network by default, with no additional Fake-IP, private-address, or loopback blocking. See `strictImageDownloads` above for validated public destinations.
- **Local ComfyUI:** Requests are sent to the configured ComfyUI address.
- **Workspace files:** When workspace saving is enabled, chat results are written to disk; Studio saves a single-model, single-image success to the Gallery automatically, while multi-image candidates and comparisons are saved only after you select them.
- **GIF originals:** The original file of an animated result is also kept in the raw-image vault (`vaultEnabled` turns it off) so the card can play and export it; it is removed together with the gallery entry.
- **Gallery and favorites:** Gallery metadata and favorite state stay in the current browser's local storage, with a process-side mirror under `~/.dsh/image-gen/gallery/` so another browser can restore the records. When the gallery is opened or refreshed, image and video deletion records are applied from that mirror. Image bytes still use attachments and the original vault, and removing a video from the gallery keeps its original attachment and workspace file.
- **Deleted records:** Normal deletion retains a small image ID marker, including after 30 days, so reopening an old conversation does not silently restore the image to the gallery.
- **Inspiration cache:** Example metadata ships with the plugin. Images load on demand and are cached locally, and the cache can be cleared at any time. Refresh and image requests reuse the Provider proxy configured on the OpenAI Compatible row, and failures include the upstream host to make the unreachable leg visible.

## FAQ

<details>
<summary><strong>What should I do if “Image Generation” is missing after installation?</strong></summary>

The settings entry depends on the DSH version: 0.1.6 and newer place it on the plugin's detail page (click **Plugins** in the left sidebar, then dsh-image-gen under **Installed**), while 0.1.5 and earlier place it at **Settings → Plugins → Plugin Configuration → Image Generation**.

If it is missing in both places, fully restart the current DSH Profile, then inspect the plugin configuration:

```bash
dsh --profile web --dump-config
```

If `dsh-image-gen` is absent from the output, run the installation command again. When filing an issue, include the DSH version, plugin version, and relevant error logs, but never include your API key.

</details>

<details>
<summary><strong>How many images can one batch generate?</strong></summary>

Up to 10 per batch call; beyond that, the plugin tells the Agent to split the request into several calls. Images generate one at a time, a single failure does not stop the others, and any failures are listed with their reasons.

</details>

<details>
<summary><strong>Where are generated images saved?</strong></summary>

In File storage, choose independently whether to save images and videos in the workspace. New files go to `dsh-image-gen/images/` and `dsh-image-gen/videos/` by default. Changing the parent folder leaves existing files in place. Compatible DSH versions can include images in the turn-end deliverables card. Image Studio candidates stay on the temporary canvas until you select which results to keep.

Saving videos to the workspace is recommended. Each new video has one stored copy. An explicit relative path takes precedence. With workspace saving off or the workspace unavailable, DSH stores the video internally. Moving, renaming or deleting a workspace video may break playback. Turn off the current workspace filter to see older videos without workspace or session information.

Compatible DSH 0.3 versions also list successful images in the turn-end deliverables card. Studio saves a single-model, single-image success to the Gallery automatically, while multi-image candidates and comparisons remain on the temporary canvas until you choose which results to keep.

</details>

<details>
<summary><strong>How do I use a Gemini relay that only supports generateContent?</strong></summary>

In Google Gemini settings, select “Native generateContent” under “Request protocol”, enter the relay's API base URL (for example, `https://your-relay.example/v1beta`), and save. This applies to conversation generation, editing, and Studio. An existing full Interactions URL can also be kept; the plugin builds the native endpoint using the selected model.

The configuration field is `googleNative: true`. It defaults to `false`, keeping existing users on the Interactions protocol.

Some relays answer native requests with a `fileData` file reference instead of inline base64. The plugin downloads that reference before saving it, but only HTTP(S) references are supported: schemes such as `gs://` are rejected in both download modes. With `strictImageDownloads` on, the download follows the same public-HTTPS policy as every other provider and refuses a provider proxy.

</details>

<details>
<summary><strong>Why is ComfyUI not available in Studio?</strong></summary>

Studio and multi-model comparison currently support cloud Providers only; ComfyUI is not yet integrated. ComfyUI supports text-to-image, image editing (with several reference images), batch generation, and multiple named workflows through Agent chat.

</details>

<details>
<summary><strong>Why does the infinite canvas stay blank on an HTTPS domain, with "No tldraw license key provided" in the console?</strong></summary>

The tldraw 5 SDK enforces licensing in production, which includes HTTPS on a non-localhost host. Enter your own tldraw license key in **Advanced → Infinite canvas** in the plugin settings (configuration field `tldrawLicenseKey`), then reopen the workbench or reload the page. The key is a public string: it ships to the browser and is validated against the deployment domain, so it must match the domain you use to access DSH.

Without a key, the infinite canvas still works on `localhost` or in development; on an HTTPS deployment it stops rendering after about five seconds, while every other image feature keeps working. You can request a 100-day trial at [tldraw.dev](https://tldraw.dev/get-a-license/trial); commercial and hobby licenses are listed on the [tldraw pricing page](https://tldraw.dev/pricing).

</details>

<details>
<summary><strong>Does deleting an item from the gallery remove its chat message?</strong></summary>

No. Deleting a gallery record does not modify the original chat message. You may separately choose to remove the corresponding local image file from the workspace. File deletion is normally irreversible, so confirm carefully.

</details>

<details>
<summary><strong>What if pnpm blocks build scripts during a GitHub install?</strong></summary>

If pnpm reports `ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED`, open the profile's `pnpm-workspace.yaml` at the path shown by DSH. Set the exact key printed by pnpm to `true` under `allowBuilds`, then rerun the GitHub install command. If a later commit triggers the error again, use the new key. The npm package is prebuilt and ready to install.

</details>

<details>
<summary><strong>Uploading a reference image shows “the current model does not support images”. What now?</strong></summary>

The message comes from the DSH host, not from the plugin: before sending, DSH checks whether the **chat model** accepts images. If the chat model is text-only (for example Kilo), a message with an image is blocked before it ever reaches the plugin. The image model configured in the plugin (for example Gemini 3.1 Flash Image through a Google One subscription) is a separate model that the host does not look at in this step.

Workarounds:

1. Switch the chat model to one that accepts image input and keep your image provider as it is. Images are always produced by the provider configured in the plugin, whichever chat model you use.
2. To keep the chat model, put the reference image in the current workspace instead of uploading it, and name its path in chat, for example “Use ref/cat.png in the workspace as the reference and give the cat sunglasses”. `edit_image` reads workspace files through `source_path` / `source_paths`, which skips the chat model's image check.

</details>

<details>
<summary><strong>How do I upgrade?</strong></summary>

```bash
pnpm dsh plugin --profile web add dsh-image-gen@latest
```

Restart the corresponding DSH Profile after upgrading.

</details>

---

## Local Development

```bash
git clone https://github.com/shanliuling/dsh-image-gen.git
cd dsh-image-gen

pnpm install
pnpm run typecheck
pnpm test
pnpm run build
pnpm run pack:check
pnpm run test:package
```

Maintainer notes on dependency requirements and the scope of `test:package` are in [CONTRIBUTING.md](CONTRIBUTING.md). Feedback is welcome through [Issues](https://github.com/shanliuling/dsh-image-gen/issues); read the contributing guide before opening a Pull Request.

## Acknowledgements

- [AtomGit](https://atomgit.com/shanliuling/dsh-image-gen): Hosts a copy of the project for users in China to browse and download the source code.

## License

This project is open source under the [Apache License 2.0](LICENSE).

<div align="center">

If `dsh-image-gen` improves your workflow, consider giving the project a ⭐ **Star** to support continued maintenance.

**[View Releases](https://github.com/shanliuling/dsh-image-gen/releases) · [Open an Issue](https://github.com/shanliuling/dsh-image-gen/issues) · [Contribute](CONTRIBUTING.md)**

</div>
