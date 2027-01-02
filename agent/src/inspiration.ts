import { z } from 'zod'
import * as engine from './engine.js'

export const searchInput = z.strictObject({
  query: z.string().max(300).optional(),
  sourceId: z.string().optional(),
  category: z.string().optional(),
  limit: z.int().min(1).max(20).optional(),
  caseId: z.string().min(1).optional().describe('Use with sourceId to load the full prompt.'),
})

export async function search(input: z.infer<typeof searchInput>) {
  const { BUNDLED_INSPIRATION_CATALOG: catalog, findInspirationCase, searchInspirationCases } = await engine.inspiration()
  if (input.caseId) {
    if (!input.sourceId) throw new Error('Pass sourceId and caseId together.')
    const item = findInspirationCase(catalog, input.sourceId, input.caseId)
    if (!item) throw new Error('No matching case in that source.')
    const { title, category, prompt, sourceUrl, githubUrl, styles, scenes } = item
    return { sourceId: input.sourceId, caseId: item.id, title, category, prompt, styles, scenes, sourceUrl, githubUrl }
  }
  const { total, hits } = searchInspirationCases(catalog, { ...input, query: input.query ?? '', limit: input.limit ?? 3 })
  return {
    total,
    sources: catalog.sources.map(({ id, label, repository, cases }) => ({ id, label, repository, count: cases.length })),
    hits: hits.map(({ id, sourceId, title, category, prompt }) =>
      ({ sourceId, caseId: id, title, category, preview: prompt.slice(0, 140) })),
  }
}

const options = (items: Array<{id: string}>) => z.enum(items.map(item => item.id)).optional()
export const coverInput = z.strictObject({
  title: z.string().max(500),
  type: options(engine.BAOYU_TYPES),
  palette: options(engine.BAOYU_PALETTES),
  rendering: options(engine.BAOYU_RENDERINGS),
  text: options(engine.BAOYU_TEXT_LEVELS),
  mood: options(engine.BAOYU_MOODS),
})

export function cover(input: z.infer<typeof coverInput>) {
  const defaults = engine.BAOYU_DEFAULT_SELECTION
  const { title, type = defaults.type, palette = defaults.palette, rendering = defaults.rendering,
    text = defaults.text, mood = defaults.mood } = input
  const selection = { title, type, palette, rendering, text, mood }
  return { selection, prompt: engine.composeBaoyuPrompt(selection) }
}
