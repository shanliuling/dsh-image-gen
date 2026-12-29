/**
 * Layout rules behind #130. They are plain CSS strings, so these tests pin the
 * rule text itself; the behaviour was reproduced in Chromium with tldraw 5.3.0.
 */
import { describe, expect, it } from 'vitest'
import { CREATION_STYLE } from '../src/client/creation-style.js'
import { GALLERY_STYLE } from '../src/client/gallery-style.js'
import { INSPIRATION_STYLE } from '../src/client/inspiration-style.js'
import { PLUGIN_STYLE } from '../src/client/plugin-style.js'
import { STUDIO_CHROME } from '../src/client/studio-chrome.js'
import { STUDIO_STYLE } from '../src/client/studio-style.js'
import { STUDIO_SYSTEM } from '../src/client/studio-system.js'

describe('gallery theme', () => {
  const styles = [STUDIO_SYSTEM, STUDIO_CHROME, GALLERY_STYLE, CREATION_STYLE, INSPIRATION_STYLE].join('\n')

  it('uses the host font and defines every shared token in both themes', () => {
    const shared = /\bbody\s*\{([^}]+)\}/.exec(STUDIO_SYSTEM)?.[1] ?? ''
    expect(shared).toMatch(/--igx-ui:\s*var\(--dsw-font-family/)
    expect(shared).toMatch(/--igx-fg:\s*var\(--dsw-alias-label-primary/)
    const defined = new Set([...shared.matchAll(/(--igx-[\w-]+)\s*:/g)].map(match => match[1]))
    const used = [...styles.matchAll(/var\((--igx-[\w-]+)/g)].map(match => match[1])
    expect(used.filter(token => !defined.has(token))).toEqual([])
  })

  it('keeps navigation icons in sync with labels and pairs solid buttons with inverse text', () => {
    expect(styles).not.toMatch(/\.dsh-ig-studio-tab-btn\.is-active\s*>?\s*svg\s*\{[^}]*\bcolor:/)
    const solid = [...styles.matchAll(/\{([^{}]*background:\s*var\(--igx-ink\)[^{}]*)\}/g)]
    for (const [, rule] of solid) {
      if (/(?:^|;)\s*color:/.test(rule)) expect(rule).toMatch(/color:\s*var\(--igx-invert\)/)
    }
  })
})

describe('workbench styles (#130)', () => {
  it('keeps the reduced-motion override off the canvas', () => {
    const rule = /@media\(prefers-reduced-motion:reduce\)\{([^{]+)\{/.exec(STUDIO_STYLE)?.[1]
    expect(rule).toBe('.dsh-ig-workbench :not(.dsh-ig-rf-canvas,.dsh-ig-rf-canvas *)')
  })

  it('never wraps a canvas toolbar label, and hides labels in a compact column', () => {
    expect(STUDIO_STYLE).toContain('.dsh-ig-canvas-toolbar button,.dsh-ig-status-badge{white-space:nowrap;flex-shrink:0}')
    expect(STUDIO_STYLE).toContain('.dsh-ig-canvas-toolbar.is-compact button>span')
  })

  it('lets the gallery toolbar wrap instead of overlapping', () => {
    expect(PLUGIN_STYLE).toMatch(/\.dsh-ig-studio-toolbar\{[^}]*flex-wrap:wrap/)
    expect(PLUGIN_STYLE).toMatch(/\.dsh-ig-studio-toolbar-left\{[^}]*flex-wrap:wrap/)
  })

  it('lets erase controls wrap and shrink on narrow canvases', () => {
    expect(STUDIO_STYLE).toMatch(/\.dsh-ig-canvas-erase-panel\{[^}]*flex-wrap:wrap/)
    expect(STUDIO_STYLE).toMatch(/\.dsh-ig-canvas-erase-row\{[^}]*flex-wrap:wrap/)
    expect(STUDIO_STYLE).toMatch(/\.dsh-ig-canvas-erase-input\{[^}]*min-width:0/)
  })

  it('stops only the erase spinner under reduced motion', () => {
    expect(STUDIO_STYLE).toContain('@media(prefers-reduced-motion:reduce){.dsh-ig-canvas-erase-spinner{animation:none}}')
  })

  it('fits slim rail thumbnails inside the narrow column without clipping', () => {
    expect(STUDIO_STYLE).toContain('.dsh-ig-workbench-grid.is-rail-slim .dsh-ig-recent-scroll{padding:6px;grid-template-columns:minmax(0,1fr);gap:6px;scrollbar-width:thin}')
  })
})
