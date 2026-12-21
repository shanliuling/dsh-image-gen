import { describe, expect, it } from 'vitest'
import { uiLanguage } from '../src/client/locale-language.js'

describe('uiLanguage', () => {
  it('keeps English and Chinese locale families explicit', () => {
    expect(uiLanguage('en-US')).toBe('en')
    expect(uiLanguage('zh-CN')).toBe('zh')
    expect(uiLanguage('ZH_cn')).toBe('zh')
  })

  it('uses the English fallback for explicit locales without a bundled translation', () => {
    expect(uiLanguage('ru-RU')).toBe('en')
    expect(uiLanguage('fr')).toBe('en')
  })

  it('keeps the historical Chinese default when the host has no locale service', () => {
    expect(uiLanguage(undefined)).toBe('zh')
    expect(uiLanguage('')).toBe('zh')
  })
})
