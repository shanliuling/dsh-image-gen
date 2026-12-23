import type { UiLanguage } from './ui-language.js'

type RatioEntry = { readonly zh: string; readonly en: string; readonly fr: string; readonly ru: string }

const RATIO_LABELS: Record<string, RatioEntry> = {
  auto: { zh: '自动', en: 'Auto', fr: 'Auto', ru: 'Авто' },
  '1:1': { zh: '1:1 方形', en: '1:1 Square', fr: '1:1 Carré', ru: '1:1\u00a0квадрат' },
  '3:2': { zh: '3:2 横向', en: '3:2 Landscape', fr: '3:2 Paysage', ru: '3:2\u00a0горизонтальная' },
  '2:3': { zh: '2:3 肖像', en: '2:3 Portrait', fr: '2:3 Portrait', ru: '2:3\u00a0вертикальная' },
  '4:3': { zh: '4:3 横向', en: '4:3 Landscape', fr: '4:3 Paysage', ru: '4:3\u00a0горизонтальная' },
  '3:4': { zh: '3:4 竖向', en: '3:4 Portrait', fr: '3:4 Portrait', ru: '3:4\u00a0вертикальная' },
  '4:5': { zh: '4:5 肖像', en: '4:5 Portrait', fr: '4:5 Portrait', ru: '4:5\u00a0вертикальная' },
  '5:4': { zh: '5:4 横向', en: '5:4 Landscape', fr: '5:4 Paysage', ru: '5:4\u00a0горизонтальная' },
  '16:9': { zh: '16:9 宽屏', en: '16:9 Widescreen', fr: '16:9 Panoramique', ru: '16:9\u00a0широкая' },
  '9:16': { zh: '9:16 竖屏', en: '9:16 Portrait', fr: '9:16 Portrait', ru: '9:16\u00a0вертикальная' },
  '21:9': { zh: '21:9 超宽', en: '21:9 Ultrawide', fr: '21:9 Ultra-large', ru: '21:9\u00a0сверхширокая' },
  '2:1': { zh: '2:1 全景', en: '2:1 Panorama', fr: '2:1 Panorama', ru: '2:1\u00a0панорама' },
  '1:2': { zh: '1:2 竖向', en: '1:2 Portrait', fr: '1:2 Portrait', ru: '1:2\u00a0вертикальная' },
  '3:1': { zh: '3:1 全景', en: '3:1 Panorama', fr: '3:1 Panorama', ru: '3:1\u00a0панорама' },
  '1:3': { zh: '1:3 长条', en: '1:3 Tall', fr: '1:3 Allongé', ru: '1:3\u00a0вытянутая' },
  '9:21': { zh: '9:21 超高', en: '9:21 Tall', fr: '9:21 Très haut', ru: '9:21\u00a0сверхвысокая' },
  '7:5': { zh: '7:5 横向', en: '7:5 Landscape', fr: '7:5 Paysage', ru: '7:5\u00a0горизонтальная' },
  '5:7': { zh: '5:7 肖像', en: '5:7 Portrait', fr: '5:7 Portrait', ru: '5:7\u00a0вертикальная' },
  '5:2': { zh: '5:2 超宽', en: '5:2 Ultrawide', fr: '5:2 Ultra-large', ru: '5:2\u00a0сверхширокая' },
  '9:19.5': { zh: '9:19.5 竖屏', en: '9:19.5 Portrait', fr: '9:19.5 Portrait', ru: '9:19.5\u00a0вертикальная' },
  '19.5:9': { zh: '19.5:9 宽屏', en: '19.5:9 Widescreen', fr: '19.5:9 Panoramique', ru: '19.5:9\u00a0широкая' },
  '9:20': { zh: '9:20 竖屏', en: '9:20 Portrait', fr: '9:20 Portrait', ru: '9:20\u00a0вертикальная' },
  '20:9': { zh: '20:9 宽屏', en: '20:9 Widescreen', fr: '20:9 Panoramique', ru: '20:9\u00a0широкая' },
  '4:1': { zh: '4:1 全景', en: '4:1 Panorama', fr: '4:1 Panorama', ru: '4:1\u00a0панорама' },
  '1:4': { zh: '1:4 长条', en: '1:4 Tall', fr: '1:4 Allongé', ru: '1:4\u00a0вытянутая' },
  '8:1': { zh: '8:1 全景', en: '8:1 Panorama', fr: '8:1 Panorama', ru: '8:1\u00a0панорама' },
  '1:8': { zh: '1:8 长条', en: '1:8 Tall', fr: '1:8 Allongé', ru: '1:8\u00a0вытянутая' },
  '2.35:1': { zh: '2.35:1 超宽', en: '2.35:1 Ultrawide', fr: '2.35:1 Ultra-large', ru: '2.35:1\u00a0сверхширокая' },
}

export function ratioLabel(value: string, lang: UiLanguage): string {
  return Object.hasOwn(RATIO_LABELS, value) ? (RATIO_LABELS[value]![lang] ?? RATIO_LABELS[value]!.en) : value
}
