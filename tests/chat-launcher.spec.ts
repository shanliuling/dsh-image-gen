// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { ChatLauncher, launcherVisible } from '../src/client/chat-create.js'

describe('composer launcher visibility', () => {
  it('shows by default and hides only when explicitly disabled', () => {
    expect(launcherVisible(undefined)).toBe(true)
    expect(launcherVisible({})).toBe(true)
    expect(launcherVisible({ showChatLauncher: true })).toBe(true)
    expect(launcherVisible({ showChatLauncher: false })).toBe(false)
  })

  it('keeps an open video draft when the button is hidden and never reopens a closed dialog', async ({ onTestFinished }) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    HTMLDialogElement.prototype.showModal ??= function () { this.open = true }
    HTMLDialogElement.prototype.close ??= function () { this.open = false }
    vi.stubGlobal('fetch', async () => Response.json({
      providers: [], channels: [{ id: 'video', provider: 'google', model: 'veo', configured: true }],
    }))
    const container = document.body.appendChild(document.createElement('div'))
    const root = createRoot(container)
    onTestFinished(() => {
      act(() => root.unmount())
      container.remove()
      vi.unstubAllGlobals()
    })

    let showChatLauncher = true
    const listeners = new Set<() => void>()
    const scope = {
      getSnapshot: () => ({ value: { showChatLauncher } }),
      subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn) } },
    }
    const toggle = (show: boolean) => act(() => {
      showChatLauncher = show
      for (const fn of listeners) fn()
    })
    act(() => root.render(createElement(ChatLauncher, {
      scope, sessionId: 'chat',
      useInput: select => select({ phase: 'plain', draft: '' }),
      inputActions: {
        captureInsertion: () => ({ start: 0, end: 0, draftRev: 1 }),
        insertText: () => true, addAttachments: () => true, removeAttachment() {},
      },
    })))
    const button = () => container.querySelector<HTMLButtonElement>('[aria-haspopup="dialog"]')
    await act(async () => button()!.click())
    const dialog = container.querySelector('dialog')!
    const video = dialog.querySelector<HTMLButtonElement>('button[aria-pressed="false"]')!
    await act(async () => video.click())
    const prompt = dialog.querySelector('textarea')!
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(prompt, '跟拍小猫')
      prompt.dispatchEvent(new Event('input', { bubbles: true }))
    })

    toggle(false)
    expect(button()).toBeNull()
    expect(container.querySelector('dialog[open]')).toBe(dialog)
    expect(video.getAttribute('aria-pressed')).toBe('true')
    expect(dialog.querySelector('textarea')?.value).toBe('跟拍小猫')
    act(() => dialog.querySelector<HTMLButtonElement>('button[aria-label]')!.click())
    toggle(true)
    expect(button()).not.toBeNull()
    expect(container.querySelector('dialog')).toBeNull()
  })
})
