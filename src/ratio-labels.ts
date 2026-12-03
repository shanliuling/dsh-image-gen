import type { AppLanguage } from './app-language.js'

export const RATIO_LABELS: Record<string, { zh: string; en: string; ru: string }> = {
  auto: { zh: '自动', en: 'Auto', ru: 'Авто' },
  '1:1': { zh: '1:1 方形', en: '1:1 Square', ru: '1:1 квадрат' },
  '3:2': { zh: '3:2 横向', en: '3:2 Landscape', ru: '3:2 горизонтальная' },
  '2:3': { zh: '2:3 肖像', en: '2:3 Portrait', ru: '2:3 вертикальная' },
  '4:3': { zh: '4:3 横向', en: '4:3 Landscape', ru: '4:3 горизонтальная' },
  '3:4': { zh: '3:4 竖向', en: '3:4 Portrait', ru: '3:4 вертикальная' },
  '4:5': { zh: '4:5 肖像', en: '4:5 Portrait', ru: '4:5 вертикальная' },
  '5:4': { zh: '5:4 横向', en: '5:4 Landscape', ru: '5:4 горизонтальная' },
  '16:9': { zh: '16:9 宽屏', en: '16:9 Widescreen', ru: '16:9 широкая' },
  '9:16': { zh: '9:16 竖屏', en: '9:16 Portrait', ru: '9:16 вертикальная' },
  '21:9': { zh: '21:9 超宽', en: '21:9 Ultrawide', ru: '21:9 сверхширокая' },
  '2:1': { zh: '2:1 全景', en: '2:1 Panorama', ru: '2:1 панорама' },
  '1:2': { zh: '1:2 竖向', en: '1:2 Portrait', ru: '1:2 вертикальная' },
  '3:1': { zh: '3:1 全景', en: '3:1 Panorama', ru: '3:1 панорама' },
  '1:3': { zh: '1:3 长条', en: '1:3 Tall', ru: '1:3 вытянутая' },
  '9:21': { zh: '9:21 超高', en: '9:21 Tall', ru: '9:21 сверхвысокая' },
  '7:5': { zh: '7:5 横向', en: '7:5 Landscape', ru: '7:5 горизонтальная' },
  '5:7': { zh: '5:7 肖像', en: '5:7 Portrait', ru: '5:7 вертикальная' },
  '5:2': { zh: '5:2 超宽', en: '5:2 Ultrawide', ru: '5:2 сверхширокая' },
  '9:19.5': { zh: '9:19.5 竖屏', en: '9:19.5 Portrait', ru: '9:19.5 вертикальная' },
  '19.5:9': { zh: '19.5:9 宽屏', en: '19.5:9 Widescreen', ru: '19.5:9 широкая' },
  '9:20': { zh: '9:20 竖屏', en: '9:20 Portrait', ru: '9:20 вертикальная' },
  '20:9': { zh: '20:9 宽屏', en: '20:9 Widescreen', ru: '20:9 широкая' },
  '4:1': { zh: '4:1 全景', en: '4:1 Panorama', ru: '4:1 панорама' },
  '1:4': { zh: '1:4 长条', en: '1:4 Tall', ru: '1:4 вытянутая' },
  '8:1': { zh: '8:1 全景', en: '8:1 Panorama', ru: '8:1 панорама' },
  '1:8': { zh: '1:8 长条', en: '1:8 Tall', ru: '1:8 вытянутая' },
  '2.35:1': { zh: '2.35:1 超宽', en: '2.35:1 Ultrawide', ru: '2.35:1 сверхширокая' },
}

export function ratioLabel(value: string, lang: AppLanguage): string {
  return Object.hasOwn(RATIO_LABELS, value) ? RATIO_LABELS[value]![lang] : value
}
