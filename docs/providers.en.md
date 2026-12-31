# Provider Configuration Reference

<p><a href="providers.md">简体中文</a> · <strong>English</strong></p>

Default models, endpoints, aspect ratios / quality tiers, and advanced configuration fields for each Provider. For the capability overview, see the [README](../README.en.md#universal-provider--engine-support).

## Current default models and endpoints (all configurable)

| Provider | Default model | Default Endpoint / Base URL |
| :--- | :--- | :--- |
| Google Gemini | `gemini-3.1-flash-image` | `https://generativelanguage.googleapis.com/v1beta/interactions` |
| OpenAI Images | `gpt-image-2.6-flare` | `https://api.openai.com/v1` |
| OpenAI Compatible | Custom | Custom Base URL |
| ByteDance Seedream | `doubao-seedream-5-5-261028` | `https://ark.cn-beijing.volces.com/api/v3` |
| Aliyun DashScope | `qwen-image-3.0` | `https://dashscope.aliyuncs.com/api/v1` |
| Qwen Token Plan | `qwen-image-3.0-pro` | `https://token-plan.maas.qianwenaiapi.com/api/v1` |
| xAI Grok Imagine | `grok-imagine-image-2.0` | `https://api.x.ai/v1` |
| Zhipu GLM-Image | `glm-image` | `https://open.bigmodel.cn/api/paas/v4` |
| Local ComfyUI | Imported API Workflow | `http://127.0.0.1:8188` |
| ChatGPT subscription | `gpt-image-2.6-flare` (channel-fixed) | Account sign-in, no configuration |
| Grok subscription | `grok-imagine-image-2.0` (channel-fixed) | Account sign-in, no configuration |
| Google subscription | `gemini-3.1-flash-image` (channel-fixed) | Account sign-in, no configuration |

> Volcano Ark retires `doubao-seedream-5-0-260128` (the former plugin default), `doubao-seedream-5-0-lite-260128` and `doubao-seedream-4-5-251128` on 2026-11-24; a saved setting naming one of them now runs on the current default `doubao-seedream-5-5-261028`, with 1K / 1.5K / 2K tiers.

### Qwen Token Plan (images)

Choose **Qwen Token Plan** for images generated or edited with the existing **Qwen Token Plan subscription**. The image row uses the existing `QWEN_TOKEN_PLAN_API_KEY` credential in DSH (or the same variable in the host environment); do not enter the key again. Unlike the separate account sign-in buttons, this is an API-key subscription channel, not a pay-as-you-go charge to DashScope or a third-party ChatGPT subscription.

- Both generation and editing use `POST {endpoint}/services/aigc/multimodal-generation/generation` with native `input.messages` and `parameters.size` in `WIDTH*HEIGHT` form. Image editing sends up to three references as data URLs in that native payload. The image model defaults to `qwen-image-3.0-pro` and can be changed under **Model**; **Fetch models** keeps the supported image IDs reported for the plan.
- The native catalog is `qwen-image-3.0-pro`, `qwen-image-3.5`, `qwen-image-2.0-pro`, `qwen-image-2.0`, `wan2.7-image`, and `wan2.7-image-pro`. Availability depends on your plan. Qwen models offer 512 / 1K / 2K; Wan 2.7 offers 1K / 2K in the workbench, and accepts `standard` as its 1K tier in explicit API requests. Studio accepts all ten native ratios, including `4:5`, `5:4`, and `21:9`. Tool calls accept only seven ratios via `aspect_ratio` (`1:1`, `3:2`, `2:3`, `4:3`, `3:4`, `16:9`, `9:16`), mapped to 1K presets; pass `size: "1024x1024"` (or another explicit `WIDTHxHEIGHT`, e.g. `1024x1280` for 4:5 or `1568x672` for 21:9) to request an exact shape or one of the other ratios. The default endpoint is the China platform (`token-plan.maas.qianwenaiapi.com`); accounts on the international edition set `qwenTokenPlanEndpoint` to `https://token-plan.maas.qwencloudapi.com/api/v1` in the host overlay, or in the image settings row when the endpoint field is visible.
- Generation and editing route only to this provider's endpoint; there is no automatic fallback to DashScope or another service. Tool calls can select `qwen-token-plan` explicitly or use it as the saved default. This provider does not add video endpoints; the existing video tools remain separate.

See the [Qwen Token Plan image-generation guide](https://platform.qianwenai.com/docs/token-plan/best-practices/image-generation) for account requirements and native request details.

## OpenDesign Router (OpenAI-Compatible Preset)

[OpenDesign Router](https://go.open-design.ai/?utm_source=affiliate&utm_medium=creator&utm_campaign=affiliate_evergreen&utm_content=aff_093&ref=e8f677cf30674cdeb2cebbde5abfcaef) is an OpenAI-compatible multimodal gateway that lets you access multiple image generation and editing models (such as `nano-banana-3`, `seedream-5.5`, and `gpt-image-2`) with a single API key.

- **Quick setup**: Expand **OpenAI Compatible (relay)** (or click `+` to add a new relay channel) in plugin settings, click the **OpenDesign Router** quick preset to prefill the endpoint and recommended models, then paste your API key and save.
- **Manual values**:
  - Base URL: `https://amr-link.open-design.ai/v1`
  - Recommended models: `nano-banana-3`, `seedream-5.5`, `gpt-image-2` (click **Fetch models** to pull the full catalog)
  - API key: [OpenDesign Router](https://go.open-design.ai/?utm_source=affiliate&utm_medium=creator&utm_campaign=affiliate_evergreen&utm_content=aff_093&ref=e8f677cf30674cdeb2cebbde5abfcaef)

> Note: The OpenDesign Router link above is a partner referral link that helps support ongoing maintenance of this project. You can also configure any other OpenAI-compatible relay or official provider directly.

## Video generation

Requires DSH 0.3 with Jobs and file attachments. Each video model lives in its own row on the Video generation settings tab, with a separate video API key and endpoint. Legacy video fields remain readable as migration fallbacks, and the Copy credential from image action is available for migration. Separate charges may apply.

| Source | Where to set it | Example video model | API |
| --- | --- | --- | --- |
| OpenAI-compatible channel | The OpenAI-compatible row or an added channel | `muse/muse-video`, `sora-2` | `POST {base URL}/videos`, base URL through `/v1` |
| Volcengine Seedance | Seedream row | `doubao-seedance-2-0-260128` | `/contents/generations/tasks` |
| Alibaba Wan | DashScope row | `wan3.0-video` | `/services/aigc/video-generation/video-synthesis`, the wan2.7 and later protocol |
| Kling | Kling (video) row | `kling-4.0` | `/text-to-video/{model}` with a developer platform API key |
| Google Gemini Omni | Google Gemini row | `gemini-omni-1.2-flash` | Interactions API, synchronous with an inline MP4 |
| Local ComfyUI | "Video workflow" on the ComfyUI row | Workflow name | The workflow must save an H.264 MP4 |

**Verification status (2026-12-17).** OpenAI-compatible relays that deliver through `/content` have run against a real service. Every other source, and the relay dialects below, follow each vendor's public documentation and are covered only by tests against local mock servers. They have not run with real accounts. When something fails, attach the complete redacted error to an issue.

**OpenAI-compatible dialects.** Both `completed` and `succeeded` count as done. The file comes from `/videos/{id}/content` first. When that is unavailable the plugin uses `url`, `video_url`, `content.video_url`, `metadata.url` or `unsigned_urls` from the status response. The API key only goes to the relay's own origin; links on other hosts are fetched without it. The request is JSON with `prompt`, `model`, `size` and `seconds`. Put any other field a relay needs in that channel's "Video extra fields (JSON)", which is merged last.

**Native parameters.** `size` takes a ratio such as `9:16` or pixels such as `1280x720`, which are reduced to a ratio. `seconds` is a whole number; omitting it keeps the vendor default. Set resolution, watermark, audio and similar options in the row's "Video extra fields (JSON)": Seedance merges them into the request, Wan into `parameters`, Kling merges `settings` with the ratio and duration, and Gemini Omni merges them into `response_format`. Kling has no separate proxy setting yet.

**ComfyUI.** Import a video workflow on the ComfyUI row and select it as the video workflow. Placeholders are `{{prompt}}`, `{{seed}}`, `{{width}}`, `{{height}}` and `{{seconds}}` (default 5). Ratios map to 1280×720, 720×1280, 960×960, 1088×832 and 832×1088; exact pixels also work. The output must be an MP4 from SaveVideo or Video Combine. Tracking lasts for the longer of ten minutes and the ComfyUI timeout setting.

**Choosing a source.** Use the unified composer Dock in chat to save separate defaults for **Image** and **Video**. Video Studio and Infinite Canvas start with those defaults, and temporary switches inside them leave chat defaults unchanged. Explicit `provider` and `channel` arguments take priority. Without a saved video default, the plugin selects a source only when exactly one matches. Choose a video channel if several match. Switching image channels leaves video selection unchanged. If a saved source is removed, choose another before generating.

For a single clip, the agent calls `generate_video` once. On hosts with `plan_video`, it creates and saves a film plan with `plan_video(action=save)`, presents the plan for confirmation, then calls `plan_video(action=generate)` with the same `plan_id` and latest `revision`. Only older hosts without `plan_video` should send 2–32 scenes directly as `shots` to `generate_video`. The plugin generates up to three shots concurrently and joins them locally with their original sound. Each shot is billed separately and `seconds` applies to each shot. An explicit `path` is for the final film. Generate independent alternatives separately.

The agent calls `video_result` with `task_ids` to wait up to 600 seconds by default. Use `wait_seconds=0` for a progress check. A longer job can be collected later with the same ID without regenerating. One player shows the film and gives access to the original clips. To join existing clips or substitute a replacement, call `merge_videos` with clip IDs in playback order. Joining requires matching H.264 MP4 video settings and matching AAC audio or entirely silent clips.

The plugin retries submission only if no connection was made, with three attempts in total. Each shot normally has a ten-minute generation limit. The download has its own ten-minute limit and retries after 60 seconds without data, up to three attempts. If a shot fails, no more shots are scheduled. Submitted work may still finish and successful clips remain available. Keep DSH running. Stored films and clips can be retrieved after restart.

The first display adds each video to **Visual Studio → Library (Videos filter)** in this browser. Removing the library entry keeps the chat attachment and workspace copy. Pass a relative `path` such as `clips/cat.mp4` to export without overwriting existing files. Automatic video saving is controlled independently by `saveVideoToWorkspace`; the workspace folder is shared with images. Check `warnings` for differences in duration or dimensions.

## Seedream PNG originals and transparent-background edits

When PNG output is selected and the DSH attachment layer re-encodes the stored attachment as JPEG/WebP because the image is large or carries metadata, the plugin keeps the original PNG; gallery, workbench, and chat-card download, copy, and ZIP export use it. This requires the original vault (`vaultEnabled`, on by default); with the vault disabled, download, copy, and ZIP export use DSH's stored, possibly re-encoded attachment. When a Seedream 5.0 edit is rejected for a transparent background, the plugin retries once without it; the result is opaque, and the chat reply says so.

## Seedream layer decomposition

In an open workspace, attach one PNG or JPEG or specify its workspace path, then ask Seedream to split it into layers. The tool returns a directory with `base.png`, the individual PNG layers and a `manifest.json` with stacking order and positions. The source needs at least 262,144 pixels. Seedream 5.0 pro, 5.0 flash and 5.5 support layers. With 5.5 you can also specify the maximum number of output images including the background. If some layers fail to download, the rest are still saved, and each failed layer is listed under `missing` in `manifest.json` with the reason and its download link, valid for 24 hours.

## Animated GIFs in the Canvas Capsule

Enable “This channel supports animated GIF output” in the settings for a compatible relay and save. Select that channel in the Infinite Canvas creation capsule, open advanced parameters, and check “Customize animated GIF” to enter a frame count and frame duration. Blank fields use the channel defaults. Each request generates one animation. Channels with multipart editing support can use one reference image.

## Aspect ratios and quality tiers per Provider

| Provider | Aspect ratios | Quality tiers |
| :--- | :--- | :--- |
| Google Gemini | 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 4:5 · 5:4 · 16:9 · 9:16 · 21:9 | 1K / 2K / 4K |
| OpenAI Images | gpt-image-2 family: 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16 | Resolution: 1K / 2K (also 4K for landscape/portrait widescreen); separate quality: auto / low / medium / high |
| OpenAI Compatible | Driven by `openaiCompatSizes` (default 1:1 · 3:2 · 2:3) | Resolution from the size table; separate configurable quality, omitted by default |
| ByteDance Seedream | auto · 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16 · 21:9 | 5.5, 5.0 pro / flash: 1K / 1.5K / 2K; earlier models: 2K / 3K / 4K |
| Aliyun DashScope | 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16 | standard; Wan 2.7: 1K / 2K |
| Qwen Token Plan | 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 4:5 · 5:4 · 16:9 · 9:16 · 21:9 | Qwen: 512 / 1K / 2K; Wan 2.7: 1K / 2K |
| xAI Grok Imagine | auto · 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16 · 21:9 | 1K / 2K |
| Zhipu GLM-Image | 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16 | hd |
| ChatGPT subscription | auto · 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16 | auto / low / medium / high / xhigh / max |
| Grok subscription | auto · 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16 · 21:9 | 1K / 2K |
| Google subscription | auto · 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 4:5 · 5:4 · 16:9 · 9:16 · 21:9 | standard / HD (4K) |

> An `auto` ratio lets the model pick the framing from the prompt; tiers the upstream dropped (e.g. Seedream 5.0's 1K) are never exposed.
> DashScope also supports `wan2.7-image` and `wan2.7-image-pro`; they use the same multimodal-generation endpoint as Qwen Image. Wan 2.7's minimum size is 768×768, so the workbench offers only 1K / 2K and no 512 tier.
> Google subscription discovers account projects with valid platform enums and includes the ordinary daily endpoint as a compatibility fallback. When discovery returns no project with `UNSUPPORTED_CLIENT`, it retries using the Antigravity client identity without automatically onboarding the account. If discovery still returns no project, the legacy compatibility project is still tried but is not cached as an actual account project. Generation failures retain redacted discovery, eligibility, and per-endpoint diagnostics instead of only the last 429. The subscription “Test connection” checks stored sign-in status; successful generation verifies image access for that account. A Code Assist `UNSUPPORTED_CLIENT` response alone does not establish that image generation is unavailable.
> The Infinite Canvas capsule exposes separate aspect ratio, resolution, and generation quality controls for OpenAI and compatible providers. Resolution labels show pixel dimensions. Comparison and regeneration preserve these separate parameters.
> Official OpenAI size presets can be customized with `openaiSizes`, shaped as ratio → tier → pixels, e.g. `{ "16:9": { "2K": "2048x1152", "4K": "3840x2160" } }`. For the gpt-image-2 family, dimensions must be multiples of 16, the longest edge at most 3840, aspect ratio within 1:3–3:1, and total pixels within 655360–8294400. Outputs above 3686400 pixels have experimental upstream support. See the [official API reference](https://developers.openai.com/api/reference/resources/images/methods/generate). Older GPT Image models retain their three standard sizes.
> Chat generation and editing (`generate_image`, `generate_images`, `edit_image`) can request a GIF: `output_format: gif` with optional `frame_count` (2–16) and `frame_duration_ms` (20–2000 ms, rounded to 10 ms by the provider), on OpenAI and compatible channels where the model and relay support it. ChatGPT subscriptions (`chatgpt-sub`) can also request a GIF with `edit_image` and reference images where available. An edit becomes a GIF only through these per-call arguments, never through the generation extra fields below. GIF `size` specifies the dimensions of one frame. For `chatgpt-sub` edits, a matching `aspect_ratio` preserves an explicit `size`. With only `aspect_ratio`, the plugin derives the size, for example `1024x1024` for `1:1`. Omit both `size` and `aspect_ratio` to let the provider choose. The plugin checks that each dimension is a multiple of 16 and at most 3840. The longest edge of the tiled sheet must also stay within 3840, so more frames call for a smaller frame. The upstream may still apply the still-image pixel floor (one relay was seen to require at least 655360 pixels for the tiled frame sheet, not per frame) or ignore the frame count, duration and size and use its defaults.
> Compatible providers use `openaiCompatSizes` in the same format; an empty table retains the legacy sizes. `openaiCompatQuality` sets the default generation quality (empty means omitted), and `openaiCompatQualityOptions` sets Studio choices. Choosing “Provider default (omit)” omits quality for that request. Conversation tools also accept independent `size` and `quality` parameters.
> Chat **generation** can also request a vector document with `output_format: "svg"` (OpenAI and compatible channels only; the edits endpoint does not produce SVG). DSH attachments accept png/jpeg/webp/gif only, so an SVG is written to the workspace as `.svg`, its markup is returned in the tool result, and the chat card renders that markup directly (the Gallery and version history still keep bitmaps only). A vector document has no pixel size, so `size` / `aspect_ratio` / `image_size` are not sent, and `frame_count` / `frame_duration_ms` together with SVG is an error.
>
> “Generation extra fields” maps to `openaiCompatExtraBody`, e.g. `{ "watermark": false }`. These fields apply only to generation, merge after standard fields, and can override matching keys; `false` and nested objects are preserved. A single conversation call can also override the matching keys with its `output_format` / `frame_count` / `frame_duration_ms` arguments. On OpenAI and compatible channels, regenerating a GIF from a card or the Gallery requests a GIF again with the same frame count, frame duration and frame size. When the workbench produces GIFs through `output_format: gif` here, the selected `size` is sent only if an `openaiCompatSizes` table is configured, otherwise no size is sent and the provider decides. Editing continues to use `openaiCompatEditExtra`. For JSON image URL array edits, `openaiCompatEditSizeMode` defaults to `auto`; set it to `selected` to send the selected dimensions. EditExtra can still override size. The edit that frame notes send tiles every frame into one reference sheet as the only reference: the single-frame size goes as `size`, and `output_format: gif`, the frame count and the frame duration are merged after the regular fields; the channel's editing endpoint must accept these GIF output parameters (with the default multipart format, that is `images/edits`).
> Compatible channels can set a separate editing model with `openaiCompatEditModel`; empty reuses the generation model, and an explicit conversation-tool `model` still overrides one edit. Official SiliconFlow `/v1` endpoints automatically use `siliconflowJson`; relays implementing the same contract can select it manually. Edits post an `image` string to `/images/generations`. `Qwen/Qwen-Image-Edit` supports one reference; `Qwen/Qwen-Image-Edit-2509` supports up to three using `image`, `image2`, and `image3` in order. Generic size and quality fields are omitted; `size`, `image_size`, or `quality` in editing extras produce an actionable error, and the plugin fills reference fields. See the [SiliconFlow API reference](https://docs.siliconflow.cn/docs/api/images-generations-post).
> A base URL of the official [ModelScope API-Inference](https://modelscope.ai/docs/model-service/API-Inference/intro) address `https://api-inference.modelscope.cn/v1` (for example with model `MiniMax/MiniMax-H3-Image`) is detected automatically; no extra setting is needed. ModelScope only renders images as async tasks: the plugin submits `POST /images/generations` with `X-ModelScope-Async-Mode: true`, then polls `GET /v1/tasks/{task_id}` (with `X-ModelScope-Task-Type: image_generation`) every 5 seconds for up to 300 seconds and downloads the first `output_images` entry once the task reports `SUCCEED`. While "Cloud timeout" stays at its default, a ModelScope channel gets 300 seconds automatically; a timeout you set yourself still applies. Edits send the references as data URLs in an `image_url` array to the same endpoint; generation sends `size` but not `quality`, edits send neither, and `size`, `image_size` or `quality` in the edit extras is rejected with a clear error. A sync generation or JSON edit on any other address that is answered with a `{task_id, task_status}` envelope also falls back to the same polling flow; the fallback only touches responses that would otherwise fail with "no image".
> Ordinary conversation requests should omit provider and model to use the saved default. The model receives live default-provider and parameter instructions. Omit unused optional fields; blank dimensions are treated as absent, while two nonempty `size` / `aspect_ratio` values still conflict. ChatGPT subscription does not accept `image_size`; use `size` or `aspect_ratio` rather than a tier such as `1K`.
> The Infinite Canvas capsule provides “Visible watermark: Channel default / Off / On” in advanced parameters, checking generation and editing separately. Seedream, native DashScope Qwen Image, and recognized official SenseNova and Qwen compatible endpoints enable it automatically; recognized compatible endpoints also select their JSON edit contracts automatically. SenseNova matches `https://token.sensenova.cn/v1` and `sensenova-u1.5-lite`; Qwen matches official workspace hosts under `/compatible-mode/v1` with Qwen Image 3.0/3.0 Pro or 2.1 Pro/Turbo. Other compatible channels can bind a boolean `watermark`, `watermark_enabled`, or `parameters.watermark` through the matching operation's extra fields; editing requires a JSON format. Unknown channels and Zhipu display a disabled “Support unconfirmed” control; interfaces without a confirmed switch also show an explanation. A model name alone does not identify an unknown relay. Channel default preserves configured fields or omits the parameter; an explicit choice overrides only the watermark field and is retained for batches, comparison models supporting the operation, and regeneration.
