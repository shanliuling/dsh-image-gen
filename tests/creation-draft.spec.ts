import { describe, expect, it, vi } from 'vitest'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { emptyHome, stageCreation } from '../src/client/creation-draft.js'

const photo = new File(['photo'], 'photo.png', { type: 'image/png' })
const style = { title: '纸雕', file: new File(['style'], 'style.png', { type: 'image/png' }) }
const refs = ['photo', 'style'].map((attachmentId) => ({ attachmentId }) as ImageAttachmentRef)

function setup() {
  const target = {
    workspace: 'w',
    session: 's',
    disabled: false,
    toChat: vi.fn(async () => {}),
    createDraft: vi.fn(),
  }
  const upload = vi.fn(async () => refs)
  return { target, upload }
}

describe('creation home draft routing', () => {
  it('leaves the original and style in order when staging an image', async () => {
    const { target, upload } = setup()
    await stageCreation(
      { ...emptyHome(), mode: 'image', files: [photo], style },
      { key: 'edit', brief: '保留主体' },
      target,
      upload,
    )
    expect(upload).toHaveBeenCalledWith([photo, style.file])
    expect(target.createDraft).toHaveBeenCalledWith({
      image: true,
      refs,
      size: '3:4',
      prompt: expect.stringContaining('保留主体'),
    })
    expect(target.toChat).not.toHaveBeenCalled()
  })

  it('keeps a style reference separate from an absent video first frame', async () => {
    const { target, upload } = setup()
    upload.mockResolvedValue([refs[1]!])
    await stageCreation({ ...emptyHome(), mode: 'video', style, seconds: 8, vr: '9:16' }, undefined, target, upload)
    expect(target.createDraft).toHaveBeenCalledWith({
      image: false,
      size: '9:16',
      seconds: 8,
      frames: { reference: refs[1] },
      prompt: expect.stringContaining('纸雕'),
    })
  })

  it('does not upload anything for text-only video', async () => {
    const { target, upload } = setup()
    await stageCreation({ ...emptyHome(), mode: 'video', text: '海上日出' }, undefined, target, upload)
    expect(upload).not.toHaveBeenCalled()
    expect(target.createDraft).toHaveBeenCalledWith({
      image: false,
      prompt: '海上日出',
      frames: {},
      size: '16:9',
      seconds: 5,
    })
  })

  it('stages marketing in the existing conversation without creating a canvas node', async () => {
    const { target, upload } = setup()
    await stageCreation({ ...emptyHome(), mode: 'product', files: [photo], point: '防水' }, undefined, target, upload)
    expect(target.toChat).toHaveBeenCalledWith([photo], expect.stringContaining('卖点：防水'))
    expect(upload).not.toHaveBeenCalled()
    expect(target.createDraft).not.toHaveBeenCalled()
  })

  it('does not stage or upload when the target or required product is missing', async () => {
    const { target, upload } = setup()
    await expect(
      stageCreation({ ...emptyHome(), files: [photo] }, undefined, { ...target, session: undefined }, upload),
    ).rejects.toThrow('会话')
    await expect(
      stageCreation(
        { ...emptyHome(), mode: 'image', files: [photo] },
        undefined,
        { ...target, workspace: undefined },
        upload,
      ),
    ).rejects.toThrow('工作区')
    await expect(stageCreation({ ...emptyHome(), mode: 'product', style }, undefined, target, upload)).rejects.toThrow(
      '商品图',
    )
    expect(upload).not.toHaveBeenCalled()
    expect(target.createDraft).not.toHaveBeenCalled()
    expect(target.toChat).not.toHaveBeenCalled()
  })

  it('rejects a partial upload instead of silently losing a reference', async () => {
    const { target, upload } = setup()
    upload.mockResolvedValue([refs[0]!])
    await expect(
      stageCreation({ ...emptyHome(), mode: 'image', files: [photo], style }, undefined, target, upload),
    ).rejects.toThrow('参考图')
    expect(target.createDraft).not.toHaveBeenCalled()
  })
})
