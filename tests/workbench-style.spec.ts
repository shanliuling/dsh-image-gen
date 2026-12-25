/**
 * Layout rules behind #130. They are plain CSS strings, so these tests pin the
 * rule text itself; the behaviour was reproduced in Chromium with tldraw 5.3.0.
 */
import { describe, expect, it } from 'vitest'
import { PLUGIN_STYLE } from '../src/client/plugin-style.js'
import { STUDIO_STYLE } from '../src/client/studio-style.js'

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
