/**
 * CSS.supports shim for tldraw's module-scope environment probe (#40, #172).
 *
 * @tldraw/editor's tlenv initialization runs at import time and calls
 * CSS.supports("color", "color(display-p3 1 1 1)") guarded only by
 * `typeof CSS !== "undefined"`. That throws "CSS.supports is not a function"
 * unless `supports` is callable. Two shapes show up in the wild:
 *
 * - a real CSS object that simply has no `supports` method, which can take one;
 * - a global `CSS` that cannot grow a method: a string written over the global
 *   (the #40 report), a non-extensible object, or a getter that is not a
 *   function. Assigning `supports` then does nothing, and the tldraw call
 *   still throws.
 *
 * This module must be the first import of the client entry so it evaluates
 * before any tldraw code. A callable `supports` is left alone. When the
 * current value cannot be patched, the global is replaced with a stand-in
 * whose `supports()` returns false. That is the same answer tldraw already
 * treats as "no P3", so the canvas drops to sRGB instead of aborting the
 * plugin load.
 */

const unsupported = (): boolean => false

/** Install a fallback `supports` on one object. Returns whether it is callable afterwards. */
export function ensureCssSupports(cssLike: { supports?: unknown }): boolean {
  if (typeof cssLike.supports === 'function') return true
  try {
    Object.defineProperty(cssLike, 'supports', { configurable: true, writable: true, value: unsupported })
  } catch {
    try { cssLike.supports = unsupported } catch { /* not extensible */ }
  }
  return typeof cssLike.supports === 'function'
}

type CssScope = { CSS?: unknown }

/** Make the realm's `CSS.supports` callable before tldraw's probe runs. */
export function ensureGlobalCssSupports(scope: CssScope = globalThis): void {
  const current = scope.CSS
  if (current === undefined) return
  if (current !== null && typeof current === 'object') {
    if (ensureCssSupports(current)) return
    // An own property is required: assignment would hit a prototype getter that has no setter.
    const standIn = Object.create(current) as { supports?: unknown }
    Object.defineProperty(standIn, 'supports', { configurable: true, writable: true, value: unsupported })
    replaceCss(scope, standIn)
    return
  }
  replaceCss(scope, { supports: unsupported })
}

function replaceCss(scope: CssScope, value: unknown): void {
  try {
    Object.defineProperty(scope, 'CSS', { configurable: true, writable: true, value })
  } catch {
    try { scope.CSS = value } catch { /* the host forbids replacing CSS */ }
  }
}

ensureGlobalCssSupports()
