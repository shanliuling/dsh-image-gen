# Provider Configuration Reference

<p><a href="providers.md">简体中文</a> · <strong>English</strong></p>

Default models, endpoints, aspect ratios / quality tiers, and advanced configuration fields for each Provider. For the capability overview, see the [README](../README.en.md#provider-support).

## Current default models and endpoints (all configurable)

| Provider | Default model | Default Endpoint / Base URL |
| :--- | :--- | :--- |
| Google Gemini | `gemini-3.1-flash-image` | `https://generativelanguage.googleapis.com/v1beta/interactions` |
| OpenAI Images | `gpt-image-2.6-flare` | `https://api.openai.com/v1` |
| OpenAI Compatible | Custom | Custom Base URL |
| ByteDance Seedream | `doubao-seedream-5-0-pro-260628` | `https://ark.cn-beijing.volces.com/api/v3` |
| Aliyun DashScope | `qwen-image-3.0` | `https://dashscope.aliyuncs.com/api/v1` |
| xAI Grok Imagine | `grok-imagine-image-2.0` | `https://api.x.ai/v1` |
| Zhipu GLM-Image | `glm-image` | `https://open.bigmodel.cn/api/paas/v4` |
| Local ComfyUI | Imported API Workflow | `http://127.0.0.1:8188` |
| ChatGPT subscription | `gpt-image-2.6-flare` (channel-fixed) | Account sign-in, no configuration |
| Grok subscription | `grok-imagine-image-2.0` (channel-fixed) | Account sign-in, no configuration |
| Google subscription | `gemini-3.1-flash-image` (channel-fixed) | Account sign-in, no configuration |

> Volcano Ark retires `doubao-seedream-5-0-260128` (the former plugin default), `doubao-seedream-5-0-lite-260128` and `doubao-seedream-4-5-251128` on 2026-11-24; a saved setting naming one of them now runs on `doubao-seedream-5-0-pro-260628`, whose tiers are 1K / 1.5K / 2K.

## Video on OpenAI-compatible channels

On DSH 0.3 with Jobs and file attachments, select an OpenAI-compatible channel in plugin settings. Enter the base URL through `/v1`, its API key and a video model such as `muse/muse-video`. Video uses the existing channel credentials and proxy. Leave the video model blank to disable generation. Separate charges may apply.

Ask for a video in chat. `generate_video` returns a local `task_id` immediately and submits one request in the background. Use `video_result` in the same session for an immediate check or pass `wait_seconds` to wait up to 20 seconds. Generation usually takes a few minutes. Local tracking ends after ten minutes or when DSH stops. The provider may continue processing. Completed results remain available after restart.

Call `video_result` on completion to display the chat player and add the video to Gallery → Videos in this browser. Removing the gallery entry keeps the chat attachment and workspace copy. Pass a relative `path` such as `clips/cat.mp4` to export without overwriting existing files. Omitting it uses the image workspace settings. Check `warnings` for differences in duration or dimensions.

## Seedream PNG originals and transparent-background edits

When PNG output is selected and the DSH attachment layer re-encodes the stored attachment as JPEG/WebP because the image is large or carries metadata, the plugin keeps the original PNG; gallery, workbench, and chat-card download, copy, and ZIP export use it. This requires the original vault (`vaultEnabled`, on by default); with the vault disabled, download, copy, and ZIP export use DSH's stored, possibly re-encoded attachment. When a Seedream 5.0 edit is rejected for a transparent background, the plugin retries once without it; the result is opaque, and the chat reply says so.

## Seedream layer decomposition

In an open workspace, attach one PNG or JPEG or specify its workspace path, then ask Seedream to split it into layers. The tool returns a directory with `base.png`, the individual PNG layers and a `manifest.json` with stacking order and positions. The source needs at least 262,144 pixels. Seedream 5.0 pro, 5.0 flash and 5.5 support layers. With 5.5 you can also specify the maximum number of output images including the background. If some layers fail to download, the rest are still saved, and each failed layer is listed under `missing` in `manifest.json` with the reason and its download link, valid for 24 hours.

## Animated GIFs in the workbench

Enable “This channel supports animated GIF output” in the settings for a compatible relay and save. Select that channel in the workbench and check “Customize animated GIF” to enter a frame count and frame duration. Blank fields use the channel defaults. Each request generates one animation. Channels with multipart editing support can use one reference image.

## Aspect ratios and quality tiers per Provider

| Provider | Aspect ratios | Quality tiers |
| :--- | :--- | :--- |
| Google Gemini | 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 4:5 · 5:4 · 16:9 · 9:16 · 21:9 | 1K / 2K / 4K |
| OpenAI Images | gpt-image-2 family: 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16 | Resolution: 1K / 2K (also 4K for landscape/portrait widescreen); separate quality: auto / low / medium / high |
| OpenAI Compatible | Driven by `openaiCompatSizes` (default 1:1 · 3:2 · 2:3) | Resolution from the size table; separate configurable quality, omitted by default |
| ByteDance Seedream | auto · 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16 · 21:9 | 5.5, 5.0 pro / flash: 1K / 1.5K / 2K; earlier models: 2K / 3K / 4K |
| Aliyun DashScope | 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16 | standard; Wan 2.7: 1K / 2K |
| xAI Grok Imagine | auto · 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16 · 21:9 | 1K / 2K |
| Zhipu GLM-Image | 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16 | hd |
| ChatGPT subscription | auto · 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16 | auto / low / medium / high / xhigh / max |
| Grok subscription | auto · 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 16:9 · 9:16 · 21:9 | 1K / 2K |
| Google subscription | auto · 1:1 · 3:2 · 2:3 · 4:3 · 3:4 · 4:5 · 5:4 · 16:9 · 9:16 · 21:9 | standard / HD (4K) |

> An `auto` ratio lets the model pick the framing from the prompt; tiers the upstream dropped (e.g. Seedream 5.0's 1K) are never exposed.
> DashScope also supports `wan2.7-image` and `wan2.7-image-pro`; they use the same multimodal-generation endpoint as Qwen Image. Wan 2.7's minimum size is 768×768, so the workbench offers only 1K / 2K and no 512 tier.
> Google subscription discovers account projects with valid platform enums and includes the ordinary daily endpoint as a compatibility fallback. When discovery returns no project with `UNSUPPORTED_CLIENT`, it retries using the Antigravity client identity without automatically onboarding the account. If discovery still returns no project, the legacy compatibility project is still tried but is not cached as an actual account project. Generation failures retain redacted discovery, eligibility, and per-endpoint diagnostics instead of only the last 429. The subscription “Test connection” checks stored sign-in status; successful generation verifies image access for that account. A Code Assist `UNSUPPORTED_CLIENT` response alone does not establish that image generation is unavailable.
> Studio exposes separate aspect ratio, resolution, and generation quality controls for OpenAI and compatible providers. Resolution labels show pixel dimensions. Comparison and regeneration preserve these separate parameters.
> Official OpenAI size presets can be customized with `openaiSizes`, shaped as ratio → tier → pixels, e.g. `{ "16:9": { "2K": "2048x1152", "4K": "3840x2160" } }`. For the gpt-image-2 family, dimensions must be multiples of 16, the longest edge at most 3840, aspect ratio within 1:3–3:1, and total pixels within 655360–8294400. Outputs above 3686400 pixels have experimental upstream support. See the [official API reference](https://developers.openai.com/api/reference/resources/images/methods/generate). Older GPT Image models retain their three standard sizes.
> Chat generation and editing (`generate_image`, `generate_images`, `edit_image`) can request a GIF: `output_format: gif` with optional `frame_count` (2–16) and `frame_duration_ms` (20–2000 ms, rounded to 10 ms by the provider), accepted by OpenAI and compatible channels only; the model and relay must support it (the Codex images endpoint behind the ChatGPT subscription was seen to reject `output_format: gif`). An edit becomes a GIF only through these per-call arguments, never through the generation extra fields below. A GIF `size` is the single-frame size and is left to the provider when omitted; the plugin only checks that dimensions are multiples of 16 and at most 3840, because all frames are tiled into one sheet whose longest edge must also stay within 3840, so more frames call for a smaller frame. The upstream may still apply the still-image pixel floor (one relay was seen to require at least 655360 pixels for the tiled frame sheet, not per frame) or ignore the frame count, duration and size and use its defaults.
> Compatible providers use `openaiCompatSizes` in the same format; an empty table retains the legacy sizes. `openaiCompatQuality` sets the default generation quality (empty means omitted), and `openaiCompatQualityOptions` sets Studio choices. Choosing “Provider default (omit)” omits quality for that request. Conversation tools also accept independent `size` and `quality` parameters.
> Chat **generation** can also request a vector document with `output_format: "svg"` (OpenAI and compatible channels only; the edits endpoint does not produce SVG). DSH attachments accept png/jpeg/webp/gif only, so an SVG is written to the workspace as `.svg`, its markup is returned in the tool result, and the chat card renders that markup directly (the Gallery and version history still keep bitmaps only). A vector document has no pixel size, so `size` / `aspect_ratio` / `image_size` are not sent, and `frame_count` / `frame_duration_ms` together with SVG is an error.
>
> “Generation extra fields” maps to `openaiCompatExtraBody`, e.g. `{ "watermark": false }`. These fields apply only to generation, merge after standard fields, and can override matching keys; `false` and nested objects are preserved. A single conversation call can also override the matching keys with its `output_format` / `frame_count` / `frame_duration_ms` arguments. Regenerating a GIF result from a card or the Gallery requests a GIF again with the same frame count, frame duration and frame size; when the workbench produces GIFs through `output_format: gif` here, the selected `size` is sent only if an `openaiCompatSizes` table is configured, otherwise no size is sent and the provider decides. Editing continues to use `openaiCompatEditExtra`. For JSON image URL array edits, `openaiCompatEditSizeMode` defaults to `auto`; set it to `selected` to send the selected dimensions. EditExtra can still override size. The edit that frame notes send tiles every frame into one reference sheet as the only reference: the single-frame size goes as `size`, and `output_format: gif`, the frame count and the frame duration are merged after the regular fields; the channel's editing endpoint must accept these GIF output parameters (with the default multipart format, that is `images/edits`).
> Compatible channels can set a separate editing model with `openaiCompatEditModel`; empty reuses the generation model, and an explicit conversation-tool `model` still overrides one edit. Official SiliconFlow `/v1` endpoints automatically use `siliconflowJson`; relays implementing the same contract can select it manually. Edits post an `image` string to `/images/generations`. `Qwen/Qwen-Image-Edit` supports one reference; `Qwen/Qwen-Image-Edit-2509` supports up to three using `image`, `image2`, and `image3` in order. Generic size and quality fields are omitted; `size`, `image_size`, or `quality` in editing extras produce an actionable error, and the plugin fills reference fields. See the [SiliconFlow API reference](https://docs.siliconflow.cn/docs/api/images-generations-post).
> A base URL of the official [ModelScope API-Inference](https://modelscope.ai/docs/model-service/API-Inference/intro) address `https://api-inference.modelscope.cn/v1` (for example with model `MiniMax/MiniMax-H3-Image`) is detected automatically; no extra setting is needed. ModelScope only renders images as async tasks: the plugin submits `POST /images/generations` with `X-ModelScope-Async-Mode: true`, then polls `GET /v1/tasks/{task_id}` (with `X-ModelScope-Task-Type: image_generation`) every 5 seconds for up to 300 seconds and downloads the first `output_images` entry once the task reports `SUCCEED`. While "Cloud timeout" stays at its default, a ModelScope channel gets 300 seconds automatically; a timeout you set yourself still applies. Edits send the references as data URLs in an `image_url` array to the same endpoint; generation sends `size` but not `quality`, edits send neither, and `size`, `image_size` or `quality` in the edit extras is rejected with a clear error. A sync generation or JSON edit on any other address that is answered with a `{task_id, task_status}` envelope also falls back to the same polling flow; the fallback only touches responses that would otherwise fail with "no image".
> Ordinary conversation requests should omit provider and model to use the saved default. The model receives live default-provider and parameter instructions. Omit unused optional fields; blank dimensions are treated as absent, while two nonempty `size` / `aspect_ratio` values still conflict. ChatGPT subscription does not accept `image_size`; use `size` or `aspect_ratio` rather than a tier such as `1K`.
> The workbench shows “Visible watermark: Channel default / Off / On” beside ratio and resolution, checking generation and editing separately. Seedream, native DashScope Qwen Image, and recognized official SenseNova and Qwen compatible endpoints enable it automatically; recognized compatible endpoints also select their JSON edit contracts automatically. SenseNova matches `https://token.sensenova.cn/v1` and `sensenova-u1.5-lite`; Qwen matches official workspace hosts under `/compatible-mode/v1` with Qwen Image 3.0/3.0 Pro or 2.1 Pro/Turbo. Other compatible channels can bind a boolean `watermark`, `watermark_enabled`, or `parameters.watermark` through the matching operation's extra fields; editing requires a JSON format. Unknown channels and Zhipu display a disabled “Support unconfirmed” control; interfaces without a confirmed switch also show an explanation. A model name alone does not identify an unknown relay. Channel default preserves configured fields or omits the parameter; an explicit choice overrides only the watermark field and is retained for batches, comparison models supporting the operation, and regeneration.
