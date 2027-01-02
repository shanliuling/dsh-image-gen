import { randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { VideoAsset } from '../../src/shared.js'
import type { BatchFailure, ImageResultPresentation } from '../../src/client/image-result-node.js'

export const panelInput = z.strictObject({ view: z.uuid(), challenge: z.uuid() })
export const tabs = ['canvas', 'inspiration', 'gallery', 'favorites', 'video-studio', 'settings'] as const
export type Tab = typeof tabs[number]
export type Picture = ImageResultPresentation & {
  kind: 'image'; id: string; options: Record<string, string>; versions?: Picture[]
}
export type Media = Picture | { kind: 'video'; asset: VideoAsset; film?: boolean }
export type View = { tab: Tab; root: string; thread?: string | undefined; result?: Media[] | undefined; failures?: BatchFailure[] }
type OpenedView = View & { order: number }
type Pair = { proof: string; expires: number; view?: OpenedView; id?: string }
type Lease = { view: OpenedView; expires: number; base: string; action?: string }
const random = () => randomBytes(32).toString('base64url')
function remember<T>(map: Map<string, T>, id: string, value: T, limit: number) {
  if (map.size >= limit) map.delete(map.keys().next().value!)
  map.set(id, value)
}

// The renderer knows the private proof. The host's app-only tool sees just a public
// challenge. Neither MCP resources nor chat results can act as local HTTP credentials.
export function createPanels() {
  let order = 0
  const views = new Map<string, OpenedView>()
  const pending = new Map<string, Pair>()
  const active = new Map<string, Lease>()
  const previews = new Map<string, Lease>()
  return {
    open(view: View) {
      const id = randomUUID()
      remember(views, id, { ...view, order: ++order }, 128)
      return id
    },
    start() {
      const challenge = randomUUID()
      const proof = random()
      remember(pending, challenge, { proof, expires: Date.now() + 60_000 }, 32)
      return { challenge, proof }
    },
    pair(input: unknown, thread?: string, boundRoot?: string) {
      const { view, challenge } = panelInput.parse(input)
      const entry = pending.get(challenge)
      const page = views.get(view)
      if (!page || !entry || entry.view || entry.expires < Date.now()) throw new Error('面板已失效，请从对话重新打开。')
      if (page.thread && thread && page.thread !== thread) throw new Error('请在原对话中打开工作台。')
      // A menu may supply the conversation only at handshake time. Rebind
      // only a new editor. An existing result always belongs to its source.
      entry.id = view
      entry.view = page.thread || !thread ? page : {
        ...page, thread, root: page.result ? page.root : boundRoot ?? page.root,
      }
    },
    claim(input: unknown) {
      const { challenge, proof } = z.strictObject({ challenge: z.uuid(), proof: z.string().length(43) }).parse(input)
      const entry = pending.get(challenge)
      if (!entry?.view || entry.proof !== proof || entry.expires < Date.now()) throw new Error('面板验证失败。')
      pending.delete(challenge)
      // Pin a late binding only after the frame proves possession. If two
      // handshakes raced, a stale challenge cannot replace the winner.
      const original = entry.id && views.get(entry.id)
      if (!original || (original.thread && original.thread !== entry.view.thread))
        throw new Error('面板归属已更改，请在原对话中重新打开。')
      if (entry.id && !original.thread && entry.view.thread) views.set(entry.id, entry.view)
      const base = '/p/' + random() + '/'
      const pool = entry.view.result ? previews : active
      for (const [id, lease] of pool) if (lease.expires < Date.now()) pool.delete(id)
      // A media URL alone never authorizes an action. The second secret stays
      // in the verified local frame, never in URLs, tool results or messages.
      const grant = entry.view.result ? { action: random() } : {}
      remember(pool, base, { base, view: entry.view, expires: Date.now() + 1_800_000, ...grant }, 32)
      return { base, tab: entry.view.tab, media: !!entry.view.result, ...grant }
    },
    get(path: string) {
      const base = path.match(/^\/p\/[\w-]{43}\//)?.[0]
      const item = base && (active.get(base) ?? previews.get(base))
      if (!item || item.expires < Date.now()) return
      const pool = item.view.result ? previews : active
      pool.delete(item.base)
      pool.set(item.base, item)
      item.expires = Date.now() + 1_800_000
      return item
    },
    release(base: string) { active.delete(base); previews.delete(base) },
    clear() { views.clear(); pending.clear(); active.clear(); previews.clear() },
  }
}
