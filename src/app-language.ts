/**
 * UI language of the image tools.
 *
 * The host locale drives the choice; everything the user has not explicitly
 * localized keeps speaking Chinese, the plugin's original interface language.
 * Server-side copy is intentionally not localized here: provider adapters
 * return Chinese messages in every UI language, exactly as before.
 */
export type AppLanguage = 'zh' | 'en' | 'ru'

/** Map the active host locale code to one of the supported UI languages. */
export function pickAppLanguage(active: string | undefined | null): AppLanguage {
  if (active === undefined || active === null) return 'zh'
  if (active.startsWith('en')) return 'en'
  if (active.startsWith('ru')) return 'ru'
  return 'zh'
}

/** Pick the copy for the given language from a locale-keyed record. */
export function pickLocaleText<T extends Partial<Record<AppLanguage, string>>>(texts: T, lang: AppLanguage): string {
  return texts[lang] ?? texts.zh ?? ''
}
