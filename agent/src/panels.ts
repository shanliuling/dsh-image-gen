import { randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'

export const panelInput = z.strictObject({ view: z.uuid(), challenge: z.uuid() })
export const tabs = ['canvas', 'inspiration', 'gallery', 'favorites', 'video-studio', 'settings'] as const
export type Tab = typeof tabs[number]
export type Media = { kind: 'image'; attachment: { attachmentId: string; mediaType: string } }
  | { kind: 'video'; id: string }
type View = { tab: Tab; root: string; thread?: string | undefined; result?: Media[] | undefined }
type OpenedView = View & { order: number }
type Pair = { proof: string; expires: number; view?: OpenedView }
type Lease = { view: OpenedView; expires: number; base: string }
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
      entry.view = page.thread || !thread ? page : {
        ...page, thread, root: page.result ? page.root : boundRoot ?? page.root,
      }
    },
    claim(input: unknown) {
      const { challenge, proof } = z.strictObject({ challenge: z.uuid(), proof: z.string().length(43) }).parse(input)
      const entry = pending.get(challenge)
      if (!entry?.view || entry.proof !== proof || entry.expires < Date.now()) throw new Error('面板验证失败。')
      pending.delete(challenge)
      const base = '/p/' + random() + '/'
      const pool = entry.view.result ? previews : active
      for (const [id, lease] of pool) if (lease.expires < Date.now()) pool.delete(id)
      remember(pool, base, { base, view: entry.view, expires: Date.now() + 1_800_000 }, 32)
      return { base, tab: entry.view.tab, media: !!entry.view.result }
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
