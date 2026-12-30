import { createElement, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Clapperboard, Frame, Heart, Library, SlidersHorizontal, Sparkles } from 'lucide-react'
import { expect, it } from 'vitest'
import { StudioNav } from '../src/client/studio-nav.js'

const tabs: ComponentProps<typeof StudioNav>['tabs'] = [
  ['gallery', '素材库', Library],
  ['studio', '图片工作台', SlidersHorizontal],
  ['canvas', '无限画布', Frame],
  ['video-studio', '视频工作台', Clapperboard],
  ['inspiration', '灵感', Sparkles],
  ['favorites', '收藏', Heart],
]

it('starts collapsed with the current page named and all six destinations outside the tab order', () => {
  for (const [active, label] of tabs) {
    const html = renderToStaticMarkup(createElement(StudioNav, {
      active, select: () => {}, tabs, lang: 'zh', label: '视觉创作',
    }))
    const [trigger, ...buttons] = html.match(/<button\b[^>]*>/g) ?? []
    expect(trigger).toContain('aria-expanded="false"')
    expect(trigger).toContain(`aria-label="视觉创作 · ${label}"`)
    const id = trigger?.match(/aria-controls="([^"]+)"/)?.[1]
    expect(html).toContain(`id="${id}" aria-hidden="true"`)
    expect(buttons.every(button => /tabindex="-1"/i.test(button))).toBe(true)
    expect(buttons.map(b => b.match(/aria-label="([^"]+)"/)?.[1])).toEqual(tabs.map(([, text]) => text))
    expect(buttons.filter(b => b.includes('aria-current="page"'))).toEqual([expect.stringContaining(label)])
    expect(html.match(/class="ig-nav-current"/g)).toHaveLength(1)
  }
})
