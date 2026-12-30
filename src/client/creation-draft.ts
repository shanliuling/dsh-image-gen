import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'

export function emptyHome() {
  return {
    mode: 'ai' as 'ai' | 'product' | 'image' | 'video',
    scene: '',
    text: '',
    files: [] as File[],
    identity: Symbol('home-draft'),
    fileLimit: false,
    style: null as null | { file: File; title: string },
    use: '',
    point: '',
    ir: '3:4',
    vr: '16:9',
    seconds: 5,
  }
}
export type HomeDraft = ReturnType<typeof emptyHome>
export type CanvasRequest =
  | { image: true; prompt: string; size: string; refs: ImageAttachmentRef[] }
  | {
      image: false
      prompt: string
      size: string
      seconds: number
      frames: { firstFrame?: ImageAttachmentRef; reference?: ImageAttachmentRef }
    }

interface Target {
  workspace: string | undefined
  session: string | undefined
  disabled: boolean
  createDraft: (request: CanvasRequest) => void
  toChat: (files: File[], prompt: string) => Promise<void>
}

/** Only stage editable drafts. Neither endpoint here submits a model request. */
export async function stageCreation(
  draft: HomeDraft,
  intent: { key: string; brief: string } | undefined,
  target: Target,
  upload: (files: File[]) => Promise<ImageAttachmentRef[]>,
) {
  const { files, text, style, mode, point, use } = draft
  const product = mode === 'product'
  const attachments = style ? [...files, style.file] : files
  if (product && !files.length) throw new Error('先从素材库选择一张商品图，或上传本地图片。')
  if (intent?.key === 'edit' && !files.length) throw new Error('请先添加一张要编辑的原图。')
  if (mode === 'video' && files.length > 1) throw new Error('视频草稿只接收一张首帧图，请移除多余的图片。')
  if (!text.trim() && !attachments.length) throw new Error('先描述需求，或添加一张图片。')
  const prompt =
    [
      intent?.brief,
      product && '请为这件商品策划一套营销内容。',
      text.trim(),
      product && use && '用途：' + use,
      product && point && '卖点：' + point,
      style && '风格参考（最后一张图）：' + style.title,
    ]
      .filter(Boolean)
      .join('\n') || '请根据图片帮我构思画面。'
  if (mode === 'ai' || product) {
    if (!target.session) throw new Error('请先在当前工作区选择会话。需求和图片已保留。')
    if (target.disabled) throw new Error('当前会话仍在加载，稍后再试。')
    return target.toChat(attachments, prompt)
  }
  if (!target.workspace) throw new Error('请先在 DSH 选择工作区。')
  const refs = attachments.length ? await upload(attachments) : []
  if (refs.length !== attachments.length || refs.some((ref) => !ref?.attachmentId))
    throw new Error('未能添加全部参考图，请换一张图片。')
  if (mode === 'image') {
    target.createDraft({ image: true, prompt, size: draft.ir, refs })
  } else {
    // The style is a reference, even when there is no starting image.
    const frames = {
      ...(files.length ? { firstFrame: refs[0]! } : {}),
      ...(style ? { reference: refs[files.length]! } : {}),
    }
    target.createDraft({ image: false, prompt, size: draft.vr, seconds: draft.seconds, frames })
  }
}
