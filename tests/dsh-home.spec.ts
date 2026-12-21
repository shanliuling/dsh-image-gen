import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveDshHome } from '../src/dsh-home.js'

describe('resolveDshHome', () => {
  afterEach(() => { vi.unstubAllEnvs() })

  it('follows the host precedence: explicit path, DSH_HOME, then ~/.dsh', () => {
    vi.stubEnv('DSH_HOME', join(homedir(), 'custom-dsh'))
    expect(resolveDshHome(join(homedir(), 'fixture'))).toBe(join(homedir(), 'fixture'))
    expect(resolveDshHome()).toBe(join(homedir(), 'custom-dsh'))
    vi.stubEnv('DSH_HOME', '   ')
    expect(resolveDshHome()).toBe(join(homedir(), '.dsh'))
  })

  it('expands a leading tilde and resolves a relative DSH_HOME the way the host does', () => {
    vi.stubEnv('DSH_HOME', '~/dsh-data')
    expect(resolveDshHome()).toBe(join(homedir(), 'dsh-data'))
    vi.stubEnv('DSH_HOME', 'relative-home')
    expect(resolveDshHome()).toBe(resolve('relative-home'))
  })
})
