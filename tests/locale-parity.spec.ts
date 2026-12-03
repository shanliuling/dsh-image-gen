import { describe, expect, it } from 'vitest'

import { PROVIDER_DISPLAY_NAMES, PROVIDER_ENGLISH_NAMES, PROVIDER_RUSSIAN_NAMES } from '../src/shared.js'
import { DICT as GALLERY_TEXT } from '../src/client/gallery-i18n.js'
import { GIF_TEXT } from '../src/client/gif-i18n.js'
import { DICT as SETTINGS_TEXT } from '../src/client/plugin-i18n.js'
import { COPY as STUDIO_COPY } from '../src/client/studio-view.js'
import { RATIO_LABELS } from '../src/ratio-labels.js'

const LOCALES = ['zh', 'en', 'ru'] as const
const PLACEHOLDER = /\{[^{}]*\}/g

function placeholders(text: string): string[] {
  return (text.match(PLACEHOLDER) ?? []).sort()
}

/**
 * The Chinese source owns the keys; every locale block must mirror it. Chinese
 * placeholders may carry Chinese token names (the translation regexes remap
 * them), so only their count must match — English and Russian must keep the
 * exact English tokens, which is the canonical surface new code should copy.
 */
function checkDictionary(name: string, dict: Record<string, Record<string, string>>) {
  describe(`${name} locale dictionaries`, () => {
    it('defines zh, en and ru blocks', () => {
      for (const locale of LOCALES) expect(dict[locale], `missing "${locale}" block`).toBeTypeOf('object')
    })

    it('keeps identical key sets in every locale', () => {
      const base = Object.keys(dict.zh).sort()
      expect(base.length).toBeGreaterThan(0)
      for (const locale of LOCALES) expect(Object.keys(dict[locale]).sort(), `key set of "${locale}"`).toEqual(base)
    })

    it('keeps placeholder counts aligned with zh, and ru aligned with en exactly', () => {
      for (const key of Object.keys(dict.zh)) {
        const zhCount = placeholders(dict.zh[key]!).length
        const enPlaceholders = placeholders(dict.en[key]!)
        expect(enPlaceholders.length, `placeholder count of en:${key}`).toBe(zhCount)
        expect(placeholders(dict.ru[key]!), `placeholders of ru:${key}`).toEqual(enPlaceholders)
      }
    })

    it('keeps non-Chinese locales free of CJK and empty strings', () => {
      for (const locale of ['en', 'ru'] as const) {
        for (const [key, value] of Object.entries(dict[locale])) {
          expect(value, `empty ${locale}:${key}`).not.toHaveLength(0)
          expect(value, `CJK text in ${locale}:${key}`).not.toMatch(/[㐀-䶿一-鿿豈-﫿]/u)
        }
      }
    })
  })
}

checkDictionary('settings card', SETTINGS_TEXT)
checkDictionary('gallery', GALLERY_TEXT)
checkDictionary('gif player', GIF_TEXT)
checkDictionary('studio', STUDIO_COPY)

describe('ratio labels', () => {
  it('localizes every ratio in zh, en and ru', () => {
    for (const [value, labels] of Object.entries(RATIO_LABELS)) {
      for (const locale of LOCALES) expect(labels[locale], `${locale} label of ${value}`).toBeTruthy()
      expect(labels.en).not.toMatch(/[㐀-䶿一-鿿豈-﫿]/u)
      expect(labels.ru).not.toMatch(/[㐀-䶿一-鿿豈-﫿]/u)
    }
  })
})

describe('provider display names', () => {
  it('names every provider in Russian', () => {
    for (const provider of Object.keys(PROVIDER_DISPLAY_NAMES)) {
      expect(PROVIDER_RUSSIAN_NAMES[provider], `missing Russian name for ${provider}`).toBeTruthy()
    }
  })
})
