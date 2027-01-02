import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { ChatLauncher } from '../src/client/chat-create.js'
import { canStage, stageDraft, videoBrief, videoRole, type ChatChannel } from '../src/client/chat-draft.js'
import { ChatGrid, pictureSlots } from '../src/client/chat-picture-grid.js'
import { ImagePending, VersionCompare } from '../src/client/chat-media.js'
import { CHAT_MEDIA_STYLE } from '../src/client/chat-media-style.js'
import { batchFailures, createImageResultDefinition } from '../src/client/image-result-node.js'

const image: ImageAttachmentRef = { attachmentId: 'sha256:train', bytes: 32, mediaType: 'image/png', width: 640, height: 360 }
const result = { kind: 'dsh-image-gen', attachment: image, prompt: 'train', provider: 'google', model: 'gemini', output: '16:9' }

it('keeps the phone image cap independent of keyboard height and orientation (#274)', async () => {
  const { JSDOM } = await import('jsdom')
  const { window } = new JSDOM(`<style>${CHAT_MEDIA_STYLE}</style>`)
  try {
    const caps = [...window.document.styleSheets[0]!.cssRules].flatMap(rule => {
      if (!(rule instanceof window.CSSMediaRule) || !/pointer:\s*coarse/.test(rule.conditionText)) return []
      if (/height|orientation/.test(rule.conditionText)) return []
      return [...rule.cssRules].flatMap(entry => entry instanceof window.CSSStyleRule
        && entry.selectorText === '.dsh-ig-result .dsh-ig-image' ? [entry.style.maxHeight] : [])
    })
    expect(caps.at(-1)).toMatch(/vw/)
    expect(caps.at(-1)).not.toMatch(/vh|vmin|vmax/)
  } finally {
    window.close()
  }
})

function composer() {
  return {
    sessionId: 'current',
    useInput: vi.fn(),
    inputActions: {
      captureInsertion: () => ({ start: 3, end: 6, draftRev: 8 }),
      insertText: vi.fn(() => true), addAttachments: vi.fn(() => true), removeAttachment: vi.fn(),
    },
    draftOwner: {
      createDrafts: vi.fn((_id: string, files: readonly File[]) => files.map(file => ({ id: file.name }))),
      releaseDraftAttachment: vi.fn(),
    },
  }
}
describe('media in the native conversation composer', () => {
  const frames = [new File(['sun'], 'first.png'), new File(['moon'], 'last.png')]
  it('stages the original files in sequence before existing text without replacing a selection', () => {
    const chat = composer()
    expect(stageDraft(chat, 'move', frames, true)).toBe(true)
    expect(chat.draftOwner.createDrafts).toHaveBeenCalledWith('current', frames)
    expect(chat.inputActions.addAttachments).toHaveBeenCalledWith(['first.png', 'last.png'])
    expect(chat.inputActions.insertText).toHaveBeenCalledWith('move\n', { draftRev: 8, start: 0, end: 0 })
    expect(chat.draftOwner.releaseDraftAttachment).not.toHaveBeenCalled()
  })
  it('rolls back its own attachments only if the editor has moved on', () => {
    const chat = composer()
    chat.inputActions.insertText.mockReturnValue(false)
    expect(stageDraft(chat, 'move', frames, false)).toBe(false)
    expect(chat.inputActions.removeAttachment.mock.calls).toEqual([['first.png'], ['last.png']])
    expect(chat.draftOwner.releaseDraftAttachment).toHaveBeenCalledTimes(2)
  })
  it('releases unclaimed files and leaves text unchanged on incomplete attachments', () => {
    const chat = composer()
    chat.draftOwner.createDrafts.mockReturnValue([{ id: 'one' }])
    expect(stageDraft(chat, 'move', frames, false)).toBe(false)
    expect(chat.inputActions.insertText).not.toHaveBeenCalled()
    expect(chat.inputActions.addAttachments).not.toHaveBeenCalled()
    expect(chat.draftOwner.releaseDraftAttachment).toHaveBeenCalledWith('one')
  })
  it('degrades to plain text or hides unavailable actions on older hosts', () => {
    const chat = { ...composer(), draftOwner: undefined }
    expect(canStage(chat, true)).toBe(false)
    expect(stageDraft(chat, 'retry', [], false)).toBe(true)
    expect(renderToStaticMarkup(createElement(ChatLauncher, {}))).toBe('')
    expect(renderToStaticMarkup(createElement(ChatLauncher, chat))).toContain('aria-haspopup="dialog"')
  })
})

describe('video drafts follow configured model capabilities', () => {
  const channel: ChatChannel = { id: 'seedream', label: 'Seedance', configured: true, provider: 'seedream', model: 'seedance-2.0' }
  it('distinguishes a reference from precise first and last frames', () => {
    const omni: ChatChannel = { ...channel, provider: 'google', model: 'gemini-omni-1.2-flash' }
    expect(videoRole(channel)).toBe('text')
    expect(videoRole(channel, image)).toBe('first-last')
    expect(videoRole(omni, image)).toBe('reference')
    expect(videoBrief(channel, videoRole(channel, image), '16:9', 5, true, true)).toContain('第一张作首帧、第二张作尾帧')
    expect(videoBrief(channel, 'text', '16:9', 0, false, true)).not.toContain('秒')
    expect(videoBrief(channel, 'text', '16:9', 0, false, false)).not.toContain('0s')
    expect(videoBrief(omni, 'reference', '9:16', 8, true, false)).toContain('visual reference')
    expect(videoBrief(omni, 'reference', '9:16', 8, true, false)).not.toContain('last frame')
  })
  it('does not infer image support from the name of a relay model or an invalid format', () => {
    const relay: ChatChannel = { ...channel, provider: 'openai-compat' }
    expect(videoRole(relay, image)).toBeUndefined()
    expect(videoRole({ ...relay, capabilities: { frames: 'first', reference: false } }, image)).toBe('first')
    expect(videoRole({ ...channel, configured: false }, image)).toBeUndefined()
    expect(videoRole({ ...channel, provider: 'kling', model: 'kling-4.0' }, { ...image, mediaType: 'image/webp' })).toBeUndefined()
  })
})

describe('chat collection layout and status', () => {
  const gap = { index: 1, prompt: 'sunset' }
  const batch = { kind: 'dsh-image-gen-batch', images: [result], failures: [gap] }
  it('discards ambiguous, invalid and incomplete failure positions', () => {
    expect(batchFailures(batch)).toEqual([gap])
    expect(batchFailures({ ...batch, failures: [gap, gap] })).toEqual([])
    expect(batchFailures({ ...batch, failures: [{ ...gap, index: 2 }] })).toEqual([])
    expect(batchFailures({ ...batch, images: [{}] })).toEqual([])
    expect(batchFailures({ ...batch, failures: undefined })).toEqual([])
  })
  it('offsets failure positions across calls and ignores duplicate event delivery', () => {
    const definition = createImageResultDefinition()
    const context = { key: 'k', id: 'a', matches: [] }
    const match = (seq: number) => ({ location: {}, event: { type: 'tool/result', seq, data: { turn: 1, meta: batch } } })
    const first = definition.start(context, match(1), {})
    const state = definition.update({ ...context, state: first }, match(2))
    expect(state.failures.map(f => f.index)).toEqual([1, 3])
    expect(definition.update({ ...context, state }, match(2))).toEqual(state)
    expect(pictureSlots(state.results, state.failures).map(s => s.at)).toEqual([0, undefined, 1, undefined])
  })
  it('shows the selected item beyond the first six and never makes a gap selectable', () => {
    const slots = pictureSlots(Array(7).fill(result), [gap])
    const grid = (current: number) => renderToStaticMarkup(createElement(ChatGrid, { slots, current, select() {}, zh: true, compact: false }))
    expect(grid(0)).not.toContain('第 8 张图片')
    expect(grid(6)).toContain('第 8 张图片')
    expect(grid(6)).not.toContain('第 2 张图片')
    expect(grid(6)).toContain('复制提示词')
  })
  it('keeps an elapsed timer only while pending and uses a keyboard accessible comparison', () => {
    const pending = renderToStaticMarkup(createElement(ImagePending, { block: { argsRaw: JSON.stringify({ prompts: ['a', 'b'] }) } }))
    expect(pending).toContain('2 张图片')
    expect(pending).not.toContain('%')
    const settled = renderToStaticMarkup(createElement(ImagePending, { block: { kind: 'toolResult' } }))
    expect(settled).not.toContain('ig-chat-clock')
    expect(renderToStaticMarkup(createElement(VersionCompare, { original: image, url: 'blob:example', zh: true, version: 2 }))).toContain('type="range"')
  })
})
