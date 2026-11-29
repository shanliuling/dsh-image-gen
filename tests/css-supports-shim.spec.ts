import { describe, expect, it, vi } from 'vitest'

import { ensureCssSupports, ensureGlobalCssSupports } from '../src/client/tl/css-supports-shim.js'

describe('css supports shim (#40, #172)', () => {
  it('installs a fallback that returns false when supports is missing', () => {
    const cssLike: { supports?: unknown } = {}
    expect(ensureCssSupports(cssLike)).toBe(true)
    expect(typeof cssLike.supports).toBe('function')
    expect((cssLike.supports as (prop: string, value: string) => boolean)('color', 'color(display-p3 1 1 1)')).toBe(false)
  })

  it('overwrites a non-function supports value', () => {
    const cssLike: { supports?: unknown } = { supports: 'broken' }
    expect(ensureCssSupports(cssLike)).toBe(true)
    expect(typeof cssLike.supports).toBe('function')
  })

  it('never touches an existing native implementation', () => {
    const native = vi.fn().mockReturnValue(true)
    const cssLike: { supports?: unknown } = { supports: native }
    expect(ensureCssSupports(cssLike)).toBe(true)
    expect(cssLike.supports).toBe(native)
    expect(native).not.toHaveBeenCalled()
  })

  it('replaces a string CSS global so the tldraw probe does not throw', () => {
    const scope: { CSS?: unknown } = { CSS: 'overwritten text' }
    ensureGlobalCssSupports(scope)
    const css = scope.CSS as { supports: (prop: string, value: string) => boolean }
    expect(typeof css.supports).toBe('function')
    expect(css.supports('color', 'color(display-p3 1 1 1)')).toBe(false)
  })

  it('keeps other methods when a non-extensible CSS object cannot gain supports', () => {
    const host = Object.freeze({ escape: (value: string) => value })
    const scope: { CSS?: unknown } = { CSS: host }
    ensureGlobalCssSupports(scope)
    const css = scope.CSS as { supports: () => boolean; escape: (value: string) => string }
    expect(css).not.toBe(host)
    expect(css.escape('a b')).toBe('a b')
    expect(css.supports()).toBe(false)
  })

  it('shadows a getter that is not a function', () => {
    const host: { supports?: unknown } = {}
    Object.defineProperty(host, 'supports', { configurable: false, get: () => undefined })
    const scope: { CSS?: unknown } = { CSS: host }
    ensureGlobalCssSupports(scope)
    expect(typeof (scope.CSS as { supports?: unknown }).supports).toBe('function')
    expect((scope.CSS as { supports: () => boolean }).supports()).toBe(false)
  })

  it('leaves a working CSS object in place', () => {
    const native = vi.fn().mockReturnValue(true)
    const host = { supports: native }
    const scope: { CSS?: unknown } = { CSS: host }
    ensureGlobalCssSupports(scope)
    expect(scope.CSS).toBe(host)
    expect(native).not.toHaveBeenCalled()
  })
})
