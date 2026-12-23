import { describe, expect, it } from 'vitest'
import { lookupLocaleText, pickLocaleText, type LocaleDictionary } from '../src/ui-language.js'
import { DICT as PLUGIN_DICT } from '../src/client/plugin-i18n.js'
import { DICT as GALLERY_DICT } from '../src/client/gallery-i18n.js'
import { GIF_TEXT } from '../src/client/gif-i18n.js'
import { STUDIO_COPY } from '../src/client/studio-i18n.js'
import { ratioLabel } from '../src/ratio-labels.js'
import { localizeChannelLabel, providerDisplayName } from '../src/shared.js'
import { formatRelativeTime } from '../src/client/browser-image-utils.js'
import { shortcutTitle } from '../src/client/studio-shortcut.js'
import { imageActivityText } from '../src/client/session-activity.js'

const HAN = /[\u4e00-\u9fff]/

function placeholders(text: string): string[] {
  return [...new Set([...text.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map(match => match[1]!))].sort()
}

const DICTS: ReadonlyArray<{ name: string; dict: LocaleDictionary<string> }> = [
  { name: 'plugin', dict: PLUGIN_DICT as LocaleDictionary<string> },
  { name: 'gallery', dict: GALLERY_DICT as LocaleDictionary<string> },
  { name: 'gif', dict: GIF_TEXT as LocaleDictionary<string> },
  { name: 'studio', dict: STUDIO_COPY as LocaleDictionary<string> },
]

describe('locale fallback helpers', () => {
  it('falls back to English when a community overlay omits a key and substitutes placeholders', () => {
    const sample: LocaleDictionary<'hello' | 'missing'> = {
      zh: { hello: '你好 {name}', missing: '缺失' },
      en: { hello: 'Hello {name}', missing: 'Missing {name}' },
      fr: { hello: 'Bonjour {name}' },
    }
    expect(lookupLocaleText(sample, 'fr', 'hello', { name: 'DSH' })).toBe('Bonjour DSH')
    expect(lookupLocaleText(sample, 'fr', 'missing', { name: 'DSH' })).toBe('Missing DSH')
    expect(lookupLocaleText(sample, 'ru', 'missing', { name: 'DSH' })).toBe('Missing DSH')
    expect(lookupLocaleText(sample, 'zh', 'hello', { name: 'DSH' })).toBe('你好 DSH')
  })

  it('pickLocaleText falls back to English for community locales without leaking Chinese', () => {
    const copy = { zh: '中文', en: 'English', fr: 'Français' }
    expect(pickLocaleText('zh', copy)).toBe('中文')
    expect(pickLocaleText('en', copy)).toBe('English')
    expect(pickLocaleText('fr', copy)).toBe('Français')
    expect(pickLocaleText('ru', copy)).toBe('English')
  })
})

describe('bundled locale dictionaries', () => {
  for (const { name, dict } of DICTS) {
    it(`${name} has identical zh and en key sets`, () => {
      expect(Object.keys(dict.en).sort()).toEqual(Object.keys(dict.zh).sort())
    })

    for (const lang of ['fr', 'ru'] as const) {
      it(`${name}.${lang} overlay matches en keys, placeholders, and contains no Han characters`, () => {
        const overlay = dict[lang]
        expect(overlay).toBeDefined()
        for (const [key, value] of Object.entries(overlay ?? {})) {
          expect(Object.hasOwn(dict.en, key), `${name}.${lang}.${key} is not in en`).toBe(true)
          expect(typeof value === 'string' && value.trim().length > 0, `${name}.${lang}.${key} is empty`).toBe(true)
          expect(HAN.test(value!), `${name}.${lang}.${key} contains Han chars: ${value}`).toBe(false)
          expect(placeholders(value!), `${name}.${lang}.${key} placeholder mismatch`).toEqual(placeholders(dict.en[key]!))
        }
      })
    }
  }
})

describe('shared helpers localize fr and ru without leaking Chinese', () => {
  for (const lang of ['fr', 'ru'] as const) {
    it(`returns non-Chinese labels for ${lang}`, () => {
      const now = Date.now()
      const outputs = [
        ratioLabel('auto', lang),
        localizeChannelLabel('OpenAI 兼容 2', lang),
        providerDisplayName('chatgpt-sub', lang),
        formatRelativeTime(now, lang),
        formatRelativeTime(now - 5 * 60_000, lang),
        shortcutTitle(lang, false),
        shortcutTitle(lang, true),
        imageActivityText(lang)('title'),
      ]
      for (const output of outputs) {
        expect(output.trim().length).toBeGreaterThan(0)
        expect(HAN.test(output), `${lang} leaked Han chars: ${output}`).toBe(false)
      }
    })
  }
})
