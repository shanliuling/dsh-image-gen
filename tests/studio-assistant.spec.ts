import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import {
  AssistantChatView, AssistantToggle, StudioAssistant, assistantSession, type RenderConversation,
} from '../src/client/studio-assistant.js'

describe('studio assistant', () => {
  const workspace = { workspaceId: 'w', sessionIds: ['a', 'b'] }
  it('shares a workspace but only addresses its explicitly selected conversation', () => {
    expect(assistantSession('a', workspace)).toBe('a')
    expect(assistantSession('b', workspace)).toBe('b')
    expect(assistantSession('other', workspace)).toBeUndefined()
    expect(assistantSession(undefined, workspace)).toBeUndefined()
    expect(assistantSession('a', { sessionIds: ['a'] })).toBeUndefined()
    expect(assistantSession('a', undefined)).toBeUndefined()
    expect(assistantSession('a', null)).toBeUndefined()
  })

  const panel = (sessionId: string | undefined, renderFactorySlot: RenderConversation, loading = false) =>
    renderToStaticMarkup(createElement(StudioAssistant, {
      sessionId, renderFactorySlot, loading, lang: 'zh', panelId: 'chat', title: undefined,
      onClose: vi.fn(), onOpenFull: vi.fn(),
    }))

  it('skips the factory without a confirmed conversation', () => {
    const factory = vi.fn()
    const pending = panel(undefined, factory, true)
    expect(pending).toContain('正在加载会话')
    expect(pending).not.toContain('选择当前工作区的会话')
    expect(panel(undefined, factory)).toContain('选择当前工作区的会话')
    expect(factory).not.toHaveBeenCalled()
  })

  it('provides a fallback when the host does not provide the embedded conversation', () => {
    expect(panel('a', (_, __, options) => options.fallback)).toContain('当前 DSH 不支持内嵌对话')
  })

  const renderChat = (blank: boolean, draft = '') => {
    const renderSlot = vi.fn(() => 'native chat')
    const html = panel('a', (name, props, options) => {
      expect(name).toBe('conversation.content')
      expect(props).toMatchObject({ variant: 'embedded', phase: 'active', hero: false })
      expect(options.slots.views).toBe(AssistantChatView)
      return createElement(options.slots.views, {
        renderSlot,
        useSession: select => select({ blank, promptAttempted: false, running: false, openState: 'open' }),
        useConversation: select => select({ activeTargets: new Set<string>() }),
        useInput: select => select({ draft, phase: 'plain' }),
        inputActions: { insertText: vi.fn(), captureInsertion: vi.fn() },
      })
    })
    expect(renderSlot).toHaveBeenCalledExactlyOnceWith('conversation.session', { view: 'chat' })
    return html
  }

  it('keeps native chat mounted in blank sessions and protects existing drafts', () => {
    expect(renderChat(true)).toContain('探索画面风格')
    expect(renderChat(true, 'existing')).not.toContain('探索画面风格')
    expect(renderChat(false)).not.toContain('一起构思画面')
  })

  it('announces the open panel and supports the gallery languages', () => {
    for (const lang of ['zh', 'en', 'fr', 'ru'] as const) {
      const button = renderToStaticMarkup(createElement(AssistantToggle, {
        open: true, panelId: 'chat', lang, buttonRef: null, onToggle: vi.fn(),
      }))
      expect(button).toContain('aria-expanded="true"')
      expect(button).toContain('aria-controls="chat"')
      expect(button).toMatch(/aria-label="[^"]+"/)
    }
  })
})
