import { describe, expect, it } from 'vitest'
import { launcherVisible } from '../src/client/chat-create.js'

describe('composer launcher visibility', () => {
  it('shows by default and hides only when explicitly disabled', () => {
    expect(launcherVisible(undefined)).toBe(true)
    expect(launcherVisible({})).toBe(true)
    expect(launcherVisible({ showChatLauncher: true })).toBe(true)
    expect(launcherVisible({ showChatLauncher: false })).toBe(false)
  })
})
