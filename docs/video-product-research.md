# dsh-image-gen 图片与视频创作交互调研

2026-12-16 · 面向 DeepSeek Harness 0.3。依据产品方公开手册和发布记录，未登录实测。下文区分产品现有文档、特定版本公告及插件设计建议。

**建议保留插件名，图片和视频都能从一句话开始。** 用户可以直接描述一个镜头，也可以主动选择已有图片。提交后，用户最需要知道任务还在不在运行、去哪里看成片，以及哪个操作会再次产生费用。

## 六款产品的做法

### 即梦

- [画布手册](https://jimeng.jianying.com/tutorials/canvas-manual)分别介绍图片节点和视频节点。视频可直接写描述，按需添加参考。项目历史可按媒体类型筛选并定位原节点，节点内能比较多轮结果。视频还可截帧生成图片节点。
- [短剧工作室手册](https://jimeng.jianying.com/tutorials/drama-studio/product-manual)明确允许生成期间继续聊天或离开页面，进度与结果回到对话任务卡，失败可在卡片重试。这个行为仅确认于短剧助手。
- [画布 CLI 指南第 7.2 节](https://jimeng.jianying.com/tutorials/canvas-cli)单独说明等待超时后保留原任务编号继续查，避免重复提交。此处描述的是命令行行为。

### 可灵

- 快手的[可灵 3.0 公告（2026-02）](https://ir.kuaishou.com/zh-hans/news-releases/news-release-details/keling30xiliemoxingquanmianshangxian/)分别列出图片与视频模型，视频支持文本、图像和参考素材等输入。[4.0 公告（2026-10）](https://ir.kuaishou.com/zh-hans/news-releases/news-release-details/kelingaixinyidaimoxingklin1g-40zhengshishangxian/)区分了用视频参考动作与运镜、用关键帧指定时刻画面两种用途。
- 以上仅确认发布时的能力。可灵产品站限制自动访问，未核实当前入口位置、进度展示、历史取回和参数回填方式。

### Runway

- [网页端导航说明](https://help.runwayml.com/hc/en-us/articles/24298206897043-Navigating-Runway)介绍了首页提示框和 Tool 入口，会话按时间展示结果。[会话说明](https://help.runwayml.com/hc/en-us/articles/33545310653203-Generating-with-Sessions)明确删除会话后仍可在 Assets 找到作品。[素材库](https://help.runwayml.com/hc/en-us/articles/50253808811923-Managing-your-assets)支持搜索和下载。
- [移动端说明](https://help.runwayml.com/hc/en-us/articles/15940483005203-Mobile-features)区分 Agent 的近期队列与长期素材库。iPhone 小组件可看任务状态并打开对应任务。Tool 可选图片或视频模型，生成前显示积分成本，多数模型支持复用提示词和设置。

### Google Flow

- 项目输入框可选[图片](https://support.google.com/flow/answer/16729550?hl=en)或[视频](https://support.google.com/flow/answer/16353334?hl=en)。视频可直接用文字生成，另有素材参考与首尾帧选项。图片历史保留旧版本与提示词，[视频截帧](https://support.google.com/flow/answer/16935718?hl=en)可保存到项目，供后续用作参考或首尾帧。
- [入门说明](https://support.google.com/flow/answer/16353333?hl=en)提到持续显示 Pending 或错误卡片时可查系统通知。[项目资产管理](https://support.google.com/flow/answer/16935308?hl=en)支持按内容搜索、筛选和下载，缩略图可显示类型和提示词。

### ChatGPT

- [Images 帮助](https://help.openai.com/en/articles/11084440-images-in-chatgpt)说明聊天和 Images 都可发起生成，等待时仍可使用 ChatGPT。Images 能找回聊天中的图片，可打开后编辑或下载。
- [OpenAI 停服说明](https://help.openai.com/en/articles/20001152-what-to-know-about-the-sora-discontinuation)记载 Sora 网页及应用已于 2026-04-26 停止服务。本次未核实 ChatGPT 当前的原生视频任务流程，旧版 Sora 和循环 GIF 均不作为该流程的证据。

### Gemini

- 电脑端侧栏分别提供 [Images](https://support.google.com/gemini/answer/14286560?hl=en) 和 [Create video](https://support.google.com/gemini/answer/16126339?hl=en)。图片可从 Library 找回并进入聊天修改，也可下载原尺寸。视频可写描述，按需上传图片或视频。
- [视频帮助](https://support.google.com/gemini/answer/16126339?hl=en)明确生成可能耗时数分钟，期间原对话暂不可交互，可以另开对话再回来。成片可用文字继续修改，也可从分享菜单下载。

## 对 DSH 0.3 的建议

1. **创作入口。** 保留对话直达，在创作区并列提供「图片」「视频」。切换时分别保留草稿和参数。只在所选模型支持时开放「用作首帧」等操作，允许纯文字直接生视频。参见 [Gemini 视频入口](https://support.google.com/gemini/answer/16126339?hl=en)与 [Flow 素材用法](https://support.google.com/flow/answer/16353334?hl=en)。
2. **等待与取回。** 对话内用同一任务卡呈现状态和结果。无可靠百分比时显示阶段和已等待时间。短时查询结束后仍能「查看进度」，完成后可「取回视频」。只有「重新生成」发起新请求，并提醒可能再次计费。参见[即梦等待语义](https://jimeng.jianying.com/tutorials/canvas-cli)与[本地视频工具](../src/video-tools.ts)。
3. **保存与复用。** 任务列表回答「还在做什么」，画廊回答「做过什么」。成片支持原位播放、下载和回填提示词与参数。回填后停在草稿，缺失的素材提示补选。参见 [Runway 队列与复用](https://help.runwayml.com/hc/en-us/articles/15940483005203-Mobile-features)与 [Flow 素材管理](https://support.google.com/flow/answer/16935308?hl=en)。

**本地边界。** 调研时的 [`generate_video` 与 `video_result`](../src/video-tools.ts) 已分开提交和查询，后者按当前会话和任务编号取回。短时等待结束、后台任务超时和生成失败需要分别说明。当前提交参数没有参考图，图生视频与截帧复用属于后续建议。公开产品手册也不能证明本地服务重启后仍可追踪进行中的任务。
