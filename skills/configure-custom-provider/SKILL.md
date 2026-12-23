---
name: configure-custom-provider
description: Configure a custom synchronous JSON HTTP image provider and/or async HTTP video provider in dsh-image-gen by reading the vendor docs or curl example and proposing an interactive in-chat setup card via propose_custom_channel.
---

# Configure a Custom Image / Video Provider

Use this workflow whenever a user wants to connect an unlisted image or video generation provider (for example Agnes AI, Together AI, or a relay with non-standard JSON fields or async polling).

## Workflow

1. Read the vendor documentation URL (with web fetch) or the `curl` / JSON example provided by the user.
2. Identify:
   - `channel_id`: lowercase slug (e.g. `agnes-ai`, `together-ai`). Never use `default` or `modelgo`.
   - `label`: display name.
   - `base_url`: HTTPS API root (e.g. `https://api.agnes-ai.cn/v1`). No query string, fragment, or embedded credentials.
   - Image fields (if supported): `model`, optional `models`, `edit_model`, `sizes` (ratio -> tier -> `"WxH"` pixel table when documented, e.g. `{"1:1":{"2K":"2048x2048"},"16:9":{"2K":"2048x1152"}}`, so the workbench ratio and resolution pickers match vendor specs), `custom_protocol`.
   - Video fields (if supported): `video_model`, optional `video_base_url` (only when different from `base_url`), `video_protocol`.
   - Optional `api_key_url` and short `notes`.
3. Call `propose_custom_channel` with the validated config (provide at least one of `model` or `video_model`). **Never ask the user to paste their API key into chat** — the interactive card collects it locally and writes directly to host credential storage (with a shared-key toggle when both image and video are enabled).
4. Keep your chat reply short: summarize what the card will configure and invite the user to paste their key into the card and click **Save**.
5. If the user pastes back a live-test error from the card (containing `proposal_id`, `revision`, `channel_id`, and `mode`), fix the fields/paths and call `propose_custom_channel` again with the **same `proposal_id`** and the **incremented `revision`** so the card updates in place.

## Image `custom_protocol` Placeholders

Exact string values are replaced with typed JSON values; missing optional values omit their property automatically.

| Placeholder | Resolved Type | Meaning |
| --- | --- | --- |
| `"{{model}}"` | `string` | Selected image model id |
| `"{{prompt}}"` | `string` | Prompt text |
| `"{{size}}"` | `string` | Requested size string (e.g. `"1024x1024"`) |
| `"{{ratio}}"` | `string` | Reduced aspect ratio (e.g. `"16:9"`) |
| `"{{width}}"` | `number` | Integer pixel width |
| `"{{height}}"` | `number` | Integer pixel height |
| `"{{quality}}"` | `string` | Quality tier string |
| `"{{image}}"` | `string` | First reference image as a `data:` URL (edit only) |
| `"{{images}}"` | `string[]` | All reference images as `data:` URLs (edit only) |

Keys in `custom_protocol`: `generatePath` (default `"images/generations"`), `generateBody`, `editPath` (default `"images/generations"`), `editBody`, `responseUrlPath`, `responseB64Path`.

## Video `video_protocol` Placeholders

Keys in `video_protocol`:
- `submitPath` (default `"videos"`)
- `sizeMap` (optional ratio -> vendor pixel size or enum, e.g. `{"16:9":"1280x720","9:16":"720x1280","1:1":"960x960"}`; resolves `"{{size}}"`, `"{{width}}"`, and `"{{height}}"` while `"{{ratio}}"` keeps the aspect ratio)
- `submitBody` (JSON template supporting `"{{model}}"`, `"{{prompt}}"`, `"{{size}}"`, `"{{ratio}}"`, `"{{width}}"`, `"{{height}}"`, `"{{seconds}}"` (number), `"{{seconds_str}}"` (string), `"{{firstFrame}}"`, `"{{lastFrame}}"`, `"{{reference}}"`, `"{{images}}"`)
- `taskIdPath` (dot path to task id in submit response, default `"id"`)
- `pollMethod` (`"GET"` or `"POST"`, default `"GET"`)
- `pollPath` (default `"videos/{{id}}"`, may contain `{{id}}`)
- `pollBody` (JSON template for `POST` polling, replaces `"{{id}}"`)
- `statusPath` (default `"status"`; recognizes `queued`/`pending`/`submitted`/`inqueue`/`in_queue`, `in_progress`/`inprogress`/`processing`/`running`, `completed`/`succeeded`/`succeed`/`success`/`done`/`finished`, `failed`/`cancelled`/`canceled`/`expired`)
- `errorPath` (optional dot path to error message on failure)
- `videoUrlPath` (optional dot path to finished video URL, e.g. `"results.videos.0.url"`)
- `downloadPath` (optional relative path containing `{{id}}` to stream bytes directly)

## Examples

### Agnes AI (Image with `extra_body.image` on `/v1/images/generations`)

```json
{
  "generatePath": "images/generations",
  "generateBody": {
    "model": "{{model}}",
    "prompt": "{{prompt}}",
    "size": "{{size}}",
    "extra_body": { "response_format": "url" }
  },
  "editPath": "images/generations",
  "editBody": {
    "model": "{{model}}",
    "prompt": "{{prompt}}",
    "size": "{{size}}",
    "extra_body": {
      "image": "{{images}}",
      "response_format": "url"
    }
  }
}
```

### Together AI (Image with integer `width` and `height`)

```json
{
  "generatePath": "images/generations",
  "generateBody": {
    "model": "{{model}}",
    "prompt": "{{prompt}}",
    "width": "{{width}}",
    "height": "{{height}}"
  }
}
```

### SiliconFlow-style Async Video (`POST video/submit` + `POST video/status`)

```json
{
  "submitPath": "video/submit",
  "sizeMap": {
    "16:9": "1280x720",
    "9:16": "720x1280",
    "1:1": "960x960"
  },
  "submitBody": {
    "model": "{{model}}",
    "prompt": "{{prompt}}",
    "image_size": "{{size}}",
    "image": "{{firstFrame}}"
  },
  "taskIdPath": "requestId",
  "pollMethod": "POST",
  "pollPath": "video/status",
  "pollBody": { "requestId": "{{id}}" },
  "statusPath": "status",
  "errorPath": "reason",
  "videoUrlPath": "results.videos.0.url"
}
```

## Boundaries

- Supports synchronous JSON HTTP image APIs and async submit+poll JSON HTTP video APIs using `Authorization: Bearer <key>`.
- If a vendor uses `/v1/chat/completions` for image generation or requires non-Bearer multi-step auth, tell the user clearly instead of fabricating an incompatible template.
- Never fabricate endpoints, model names, or pricing, and never include API keys in any tool argument or response.
