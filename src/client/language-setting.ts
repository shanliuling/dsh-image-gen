/**
 * Plugin interface-language setting. The stored config field `language`
 * ('auto' | 'zh' | 'en' | 'ru') is mirrored into this module store so every
 * language consumer (cards, gallery, studio, pill) resolves the same language
 * without threading the settings scope through all props. Components that
 * already receive the settings scope feed the store via
 * feedLanguageSettingFromScope; everyone else reads it through usePluginLanguage.
 */
import { useEffect, useState } from 'react'
import { pickAppLanguage, type AppLanguage } from '../app-language.js'

export type LanguageSetting = AppLanguage | 'auto'

export interface LanguageScope {
  getSnapshot(): { value?: { language?: unknown } | undefined }
  subscribe(listener: () => void): () => void
}

export function normalizeLanguageSetting(value: unknown): LanguageSetting {
  return value === 'zh' || value === 'en' || value === 'ru' ? value : 'auto'
}

export function resolveLanguage(setting: LanguageSetting, active: string | undefined | null): AppLanguage {
  return setting === 'auto' ? pickAppLanguage(active) : setting
}

let currentSetting: LanguageSetting = 'auto'
const listeners = new Set<() => void>()

export function getLanguageSetting(): LanguageSetting {
  return currentSetting
}

export function setLanguageSetting(next: LanguageSetting): void {
  if (next === currentSetting) return
  currentSetting = next
  for (const listener of [...listeners]) listener()
}

export function subscribeLanguageSetting(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Mirror `language` from a settings scope into the store; call from scoped components. */
export function feedLanguageSettingFromScope(scope: LanguageScope | undefined): () => void {
  const sync = (): void => { setLanguageSetting(normalizeLanguageSetting(scope?.getSnapshot().value?.language)) }
  sync()
  return scope === undefined ? () => {} : scope.subscribe(sync)
}

/** Current language setting, re-rendering the consumer when the setting changes. */
export function useLanguageSetting(): LanguageSetting {
  const [setting, setSetting] = useState<LanguageSetting>(getLanguageSetting)
  useEffect(() => subscribeLanguageSetting(() => { setSetting(getLanguageSetting()) }), [])
  return setting
}

/** App language: a fixed setting wins; 'auto' follows the host locale. */
export function useResolvedLanguage(setting: LanguageSetting, locale: { getSnapshot?(): { active?: string } | undefined; subscribe?(listener: () => void): () => void } | undefined): AppLanguage {
  const [lang, setLang] = useState<AppLanguage>(() => resolveLanguage(setting, locale?.getSnapshot?.()?.active))
  useEffect(() => {
    setLang(resolveLanguage(setting, locale?.getSnapshot?.()?.active))
    return locale?.subscribe?.(() => {
      setLang(resolveLanguage(setting, locale?.getSnapshot?.()?.active))
    }) ?? undefined
  }, [setting, locale])
  return lang
}
