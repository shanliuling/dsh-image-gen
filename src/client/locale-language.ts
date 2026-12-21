/** Normalize the host locale to the languages currently bundled by the plugin. */
export type UiLanguage = 'en' | 'zh'

export function uiLanguage(active: unknown): UiLanguage {
  // Older hosts may not expose a locale service at all. Keep the plugin's
  // historical Chinese default in that case, while explicit unsupported
  // locales still use the bundled English fallback.
  if (typeof active !== 'string' || active.trim().length === 0) return 'zh'
  const normalized = active.trim().toLowerCase().replaceAll('_', '-')
  return normalized === 'zh' || normalized.startsWith('zh-') ? 'zh' : 'en'
}
