// Adds non-breaking spaces (U+00A0) inside short Russian UI labels so buttons
// like «В галерее» never break at the space. Long Russian sentences are kept as-is.
import { readFileSync, writeFileSync } from 'node:fs'

const files = [
  'src/client/plugin-i18n.ts',
  'src/client/gallery-i18n.ts',
  'src/client/gif-i18n.ts',
  'src/client/studio-view.tsx',
  'src/client/provider-pill.tsx',
  'src/client/inspiration-view.tsx',
  'src/client/watermark-control.tsx',
  'src/client/studio-helpers.tsx',
  'src/client/studio-shortcut.tsx',
  'src/client/browser-image-utils.ts',
  'src/client/index.tsx',
  'src/shared.ts',
  'src/ratio-labels.ts',
]

const cyr = /[А-Яа-яЁё]/
const labelish = /^[A-Za-z0-9А-Яа-яЁё{}().:\/—% -]+$/

let total = 0
for (const rel of files) {
  const path = new URL(`../${rel}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
  const src = readFileSync(path, 'utf8')
  const out = src.replace(/'[^'\n]*'/g, (literal) => {
    const inner = literal.slice(1, -1)
    if (!cyr.test(inner)) return literal
    if (!labelish.test(inner)) return literal
    const spaces = (inner.match(/ /g) ?? []).length
    if (spaces === 0 || spaces > 3) return literal
    if (inner.length > 45) return literal
    if (/[.!?]$/.test(inner) || /[а-яё]:$/.test(inner)) return literal
    const next = inner.replace(/ /g, '\u00A0')
    if (next === inner) return literal
    total += 1
    return `'${next}'`
  })
  if (out !== src) writeFileSync(path, out)
}
console.log(`NBSP applied to ${total} Russian labels`)
