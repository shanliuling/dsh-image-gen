import { describe, expect, it } from 'vitest'
import { uiLanguage } from '../src/client/locale-language.js'

describe('uiLanguage', () => {
  it('keeps supported locale families explicit', () => {
    expect(uiLanguage('en-US')).toBe('en')
    expect(uiLanguage('zh-CN')).toBe('zh')
    expect(uiLanguage('ZH_cn')).toBe('zh')
    expect(uiLanguage('fr')).toBe('fr')
    expect(uiLanguage('fr-FR')).toBe('fr')
    expect(uiLanguage('fr_CA')).toBe('fr')
    expect(uiLanguage('ru')).toBe('ru')
    expect(uiLanguage('ru-RU')).toBe('ru')
  })

  it('uses the English fallback for explicit locales without a bundled translation', () => {
    expect(uiLanguage('de-DE')).toBe('en')
    expect(uiLanguage('ja-JP')).toBe('en')
    expect(uiLanguage('es')).toBe('en')
  })

  it('keeps the historical Chinese default when the host has no locale service', () => {
    expect(uiLanguage(undefined)).toBe('zh')
    expect(uiLanguage('')).toBe('zh')
  })
})
