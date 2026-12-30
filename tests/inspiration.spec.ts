import { createServer, type Server } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { ReactElement, ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BUNDLED_INSPIRATION_CATALOG, findInspirationCase, parseInspirationSnapshot, publicInspirationCatalog, searchInspirationCases } from '../src/inspiration.js'
import { createInspirationRoute, drainCacheWrites, type InspirationRouteDeps } from '../src/inspiration-route.js'
import { CHARACTER_REFERENCE_CATALOG } from '../src/character-reference.js'
import { InspirationView, resolveActiveCatalog } from '../src/client/inspiration-view.js'
import { emptyHome } from '../src/client/creation-draft.js'

// Keep state between renders and run effects only when their dependencies change.
const hooks = vi.hoisted(() => ({ cursor: 0, slots: [] as unknown[], effects: [] as Array<() => void> }))
vi.mock('motion/react', async importOriginal => ({
  ...await importOriginal<typeof import('motion/react')>(),
  useReducedMotion: () => true,
}))
vi.mock('react', async importOriginal => ({
  ...await importOriginal<typeof import('react')>(),
  useMemo: (fn: () => unknown) => fn(),
  useRef: (current: unknown) => ({ current }),
  useLayoutEffect: () => {},
  useState(initial: unknown) {
    const i = hooks.cursor++
    if (!(i in hooks.slots)) hooks.slots[i] = typeof initial === 'function' ? initial() : initial
    return [hooks.slots[i], (next: unknown) => {
      hooks.slots[i] = typeof next === 'function' ? next(hooks.slots[i]) : next
    }]
  },
  useEffect(fn: () => void, deps: unknown[]) {
    const i = hooks.cursor++
    const previous = hooks.slots[i] as unknown[] | undefined
    if (!previous || deps.some((value, j) => value !== previous[j])) hooks.effects.push(fn)
    hooks.slots[i] = deps
  },
}))

it('jumps directly to a distant category and back without scrolling past intermediate thumbnails', async () => {
  const catalog = publicInspirationCatalog(BUNDLED_INSPIRATION_CATALOG)
  const source = catalog.sources.find(item => item.id === 'handraw-style')!
  const target = source.categories.find(name => /[ &]/.test(name) && source.cases.findIndex(item => item.category === name) > 60)!
  let headings: Array<{ id: string; category: string; scrollIntoView: ReturnType<typeof vi.fn> }> = []
  const getElementById = vi.fn((id: string) => headings.find(heading => heading.id === id) ?? null)
  vi.stubGlobal('fetch', async () => Response.json({ ...catalog, sources: [source] }))
  vi.stubGlobal('document', { getElementById })
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => fn(0))
  function render() {
    hooks.cursor = 0
    const view = InspirationView({ onUsePrompt: vi.fn(), home: {
      draft: emptyHome(), setDraft: vi.fn(), items: [], session: undefined, title: '',
      workspace: undefined, disabled: false, createDraft: vi.fn(), toChat: vi.fn(),
    } })
    headings = elements(view, 'h3').map(({ props }) => ({
      id: props.id,
      category: props['data-category'],
      scrollIntoView: vi.fn(),
    }))
    for (const effect of hooks.effects.splice(0)) effect()
    return view
  }
  function elements(node: ReactNode, tag: string): ReactElement[] {
    if (Array.isArray(node)) return node.flatMap(child => elements(child, tag))
    if (!node || typeof node !== 'object' || !('props' in node)) return []
    const children = elements(node.props.children, tag)
    return node.type === tag ? [node, ...children] : children
  }
  try {
    render()
    await new Promise<void>(resolve => setImmediate(resolve))
    elements(render(), 'button').find(button => button.props.className === 'ig-idea-filter')!.props.onClick()
    elements(render(), 'button').find(button => button.key === target)!.props.onClick()
    render() // Expand the list beyond the initial 60 cards.
    expect(getElementById).not.toHaveBeenCalled()
    const expanded = render()
    const heading = headings.find(item => item.category === target)!
    expect(heading.scrollIntoView).toHaveBeenCalledWith({ behavior: 'instant', block: 'start' })

    const list = elements(expanded, 'div').find(node => node.props.className === 'dsh-ig-inspiration-list')!
    const scrollIntoView = vi.fn()
    const { ref } = list as ReactElement & { ref: { current: unknown } }
    ref.current = { scrollIntoView }
    const nav = elements(expanded, 'nav').find(node => node.props.className === 'dsh-ig-inspiration-catnav')!
    elements(nav, 'button')[0]!.props.onClick()
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'instant', block: 'start' })
  } finally {
    vi.unstubAllGlobals()
    hooks.slots = []
  }
})

describe('inspiration snapshot contract', () => {
  it('ships a valid, public catalog without image paths', () => {
    const catalog = publicInspirationCatalog(BUNDLED_INSPIRATION_CATALOG)
    expect(catalog.schemaVersion).toBe(1)
    expect(catalog.sources[0]?.cases.length).toBeGreaterThan(500)
    expect(catalog.sources[0]?.cases[0]).not.toHaveProperty('imagePath')
  })

  it('rejects unsafe image paths while retaining valid source data', () => {
    const catalog = parseInspirationSnapshot({
      repository: 'https://example.com/source',
      categories: ['Art'], styles: ['Poster'], scenes: ['Creative'],
      cases: [
        { id: 'safe', title: 'Safe', image: '/images/safe.png', prompt: 'A safe prompt', category: 'Art', styles: ['Poster'], scenes: ['Creative'] },
        { id: 'unsafe', title: 'Unsafe', image: 'https://internal.example/private.png', prompt: 'Bad path', category: 'Art' },
      ],
    }, 'a'.repeat(40))
    expect(catalog.sources[0]?.cases.map(item => item.id)).toEqual(['safe'])
    expect(findInspirationCase(catalog, 'awesome-gpt-image-2', 'safe')?.imagePath).toBe('/images/safe.png')
  })
})

describe('inspiration HTTP route', () => {
  let server: Server | undefined
  let tmpHome: string | undefined
  const savedUserProfile = process.env.USERPROFILE
  const savedHome = process.env.HOME
  const savedDshHome = process.env.DSH_HOME

  afterEach(async () => {
    vi.restoreAllMocks()
    await drainCacheWrites()
    // 恢复环境变量，清理临时缓存目录
    process.env.USERPROFILE = savedUserProfile
    process.env.HOME = savedHome
    if (savedDshHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = savedDshHome
    if (tmpHome !== undefined) {
      try { rmSync(tmpHome, { recursive: true, force: true }) } catch {}
      tmpHome = undefined
    }
    if (server === undefined) return
    await new Promise<void>(resolve => server!.close(() => resolve()))
    server = undefined
  })

  async function start(fetchMock?: typeof fetch, extraDeps: Omit<InspirationRouteDeps, 'fetch'> = {}): Promise<string> {
    // 每个测试用独立临时目录，避免磁盘缓存干扰断言
    tmpHome = mkdtempSync(join(tmpdir(), 'dsh-ig-test-'))
    process.env.USERPROFILE = tmpHome
    process.env.HOME = tmpHome
    process.env.DSH_HOME = join(tmpHome, '.dsh')
    const route = createInspirationRoute({
      ...(fetchMock === undefined ? {} : { fetch: fetchMock }),
      ...extraDeps,
    })
    server = createServer((req, res) => { void route(req, res) })
    await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve))
    const address = server.address() as AddressInfo
    return `http://127.0.0.1:${String(address.port)}`
  }

  it('serves catalog metadata and refuses unknown source IDs without proxying', async () => {
    const upstream = vi.fn<typeof fetch>()
    const url = await start(upstream)
    const catalog = await fetch(`${url}/catalog`, { headers: { origin: url } })
    expect(catalog.status).toBe(200)
    const sources = (await catalog.json() as { sources: { id: string; cases: unknown[] }[] }).sources
    expect(sources.map(source => source.id)).toEqual(['awesome-gpt-image-2', 'handraw-style'])
    expect(sources[1]!.cases.length).toBeGreaterThan(0)
    const blocked = await fetch(`${url}/image/not-an-allowed-source/1`, { headers: { origin: url } })
    expect(blocked.status).toBe(404)
    expect(upstream).not.toHaveBeenCalled()
  })

  it('pins handdraw-style images, including per-style individuals, to the snapshot commit', async () => {
    const upstream = vi.fn<typeof fetch>(async () => new Response(new Uint8Array([7]), {
      status: 200,
      headers: { 'content-type': 'image/webp', 'content-length': '1' },
    }))
    const url = await start(upstream)
    const handdraw = BUNDLED_INSPIRATION_CATALOG.sources.find(source => source.id === 'handraw-style')
    const styleCase = handdraw!.cases.find(candidate => candidate.imagePath.startsWith('/images/individual/'))!
    const remoteCase = handdraw!.cases.find(candidate => candidate.imagePath.startsWith('/images/colors/'))!
    expect(styleCase.imagePath).toBe('/images/individual/001-200/001.webp')
    for (const testCase of [styleCase, remoteCase]) {
      const response = await fetch(`${url}/image/handraw-style/${testCase.id}`, { headers: { origin: url } })
      expect(response.status).toBe(200)
      expect(upstream).toHaveBeenCalledWith(`https://cdn.jsdelivr.net/gh/yang0/handraw-style@50998b094866e22007001161bca12c892a3796b1${testCase.imagePath}`, expect.objectContaining({ redirect: 'error' }))
    }
  })

  it('resolves a known case server-side and proxies only an allowed image response', async () => {
    const upstream = vi.fn<typeof fetch>(async () => new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { 'content-type': 'image/png', 'content-length': '3' },
    }))
    const url = await start(upstream)
    const item = BUNDLED_INSPIRATION_CATALOG.sources[0]!.cases[0]!
    const response = await fetch(`${url}/image/awesome-gpt-image-2/${item.id}`, { headers: { origin: url } })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(upstream).toHaveBeenCalledWith('https://cdn.jsdelivr.net/gh/freestylefly/awesome-gpt-image-2@c7d293963b21c60bf338003915438cc5c39dd3ca/data/images/case544.jpg', expect.objectContaining({ redirect: 'error' }))
  })

  it('falls back through all three sources when earlier mirrors are unavailable', async () => {
    const upstream = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1]), { status: 200, headers: { 'content-type': 'image/jpeg' } }))
    const url = await start(upstream)
    const response = await fetch(`${url}/image/awesome-gpt-image-2/544`, { headers: { origin: url } })
    expect(response.status).toBe(200)
    expect(upstream).toHaveBeenCalledTimes(3)
    expect(upstream.mock.calls[2]?.[0]).toBe('https://raw.githubusercontent.com/freestylefly/awesome-gpt-image-2/c7d293963b21c60bf338003915438cc5c39dd3ca/data/images/case544.jpg')
  })

  it('resolves the outbound fetch transport for each request', async () => {
    const upstream = vi.fn<typeof fetch>(async () => new Response(new Uint8Array([1]), {
      status: 200, headers: { 'content-type': 'image/jpeg' },
    }))
    const alternate = vi.fn<typeof fetch>(async () => new Response(new Uint8Array([2]), {
      status: 200, headers: { 'content-type': 'image/jpeg' },
    }))
    const getFetch = vi.fn(() => alternate)
    const tmp = mkdtempSync(join(tmpdir(), 'dsh-ig-test-'))
    tmpHome = tmp
    process.env.USERPROFILE = tmp
    process.env.HOME = tmp
    process.env.DSH_HOME = join(tmp, '.dsh')
    const route = createInspirationRoute({ fetch: upstream, getFetch })
    server = createServer((req, res) => { void route(req, res) })
    await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve))
    const address = server.address() as AddressInfo
    const item = BUNDLED_INSPIRATION_CATALOG.sources[0]!.cases[0]!
    const response = await fetch(`http://127.0.0.1:${String(address.port)}/image/awesome-gpt-image-2/${item.id}`)
    expect(response.status).toBe(200)
    expect(getFetch).toHaveBeenCalled()
    expect(alternate).toHaveBeenCalled()
    expect(upstream).not.toHaveBeenCalled()
  })

  it('accepts a schema-valid manual refresh and publishes its immutable version', async () => {
    const version = 'b'.repeat(40)
    const upstream = vi.fn<typeof fetch>(async input => {
      const url = String(input)
      if (url.includes('/commits/main')) {
        return new Response(JSON.stringify({ sha: version, commit: { author: { date: '2026-09-03T00:00:00.000Z' } } }), { status: 200 })
      }
      return new Response(JSON.stringify({
        repository: 'https://github.com/freestylefly/awesome-gpt-image-2', categories: ['Art'], styles: ['Poster'], scenes: ['Creative'],
        cases: [{ id: '900', title: 'Fresh case', image: '/images/case900.jpg', prompt: 'A newly refreshed prompt', category: 'Art', styles: ['Poster'], scenes: ['Creative'] }],
      }), { status: 200 })
    })
    const url = await start(upstream)
    const response = await fetch(`${url}/refresh`, { method: 'POST', headers: { origin: url } })
    expect(response.status).toBe(200)
    const catalog = await response.json() as { sources: Array<{ version: string; integritySha256?: string; updatedAt?: string; cases: unknown[] }> }
    expect(catalog.sources[0]).toMatchObject({ version, updatedAt: '2026-09-03T00:00:00.000Z', cases: [{ id: '900' }] })
    expect(catalog.sources[0]?.integritySha256).toMatch(/^[a-f0-9]{64}$/)
  })

  it('serves from async disk cache on repeated requests without hitting upstream', async () => {
    const dummyImage = new Uint8Array(128).fill(42)
    const upstream = vi.fn<typeof fetch>(async () => new Response(dummyImage, {
      status: 200,
      headers: { 'content-type': 'image/jpeg', 'content-length': '128' },
    }))
    const url = await start(upstream)
    const item = BUNDLED_INSPIRATION_CATALOG.sources[0]!.cases[0]!
    // 第一次请求：拉取并写入磁盘
    const first = await fetch(`${url}/image/awesome-gpt-image-2/${item.id}`, { headers: { origin: url } })
    expect(first.status).toBe(200)
    expect(upstream).toHaveBeenCalledTimes(1)
    // 等待写盘完成
    await drainCacheWrites()
    // 第二次请求：命中磁盘缓存，不再调用 upstream
    const second = await fetch(`${url}/image/awesome-gpt-image-2/${item.id}`, { headers: { origin: url } })
    expect(second.status).toBe(200)
    expect(upstream).toHaveBeenCalledTimes(1)
  })

  it('rejects oversized images exceeding MAX_IMAGE_BYTES via streaming', async () => {
    // 构造超过 12MB 的响应流
    const hugeChunk = new Uint8Array(13 * 1024 * 1024)
    const upstream = vi.fn<typeof fetch>(async () => new Response(hugeChunk, {
      status: 200,
      headers: { 'content-type': 'image/jpeg' },
    }))
    const url = await start(upstream)
    const item = BUNDLED_INSPIRATION_CATALOG.sources[0]!.cases[0]!
    const response = await fetch(`${url}/image/awesome-gpt-image-2/${item.id}`, { headers: { origin: url } })
    expect(response.status).toBe(502)
  })

  it('clears disk cache and removes image files on POST /cache/clear', async () => {
    const dummyImage = new Uint8Array(128).fill(42)
    const upstream = vi.fn<typeof fetch>(async () => new Response(dummyImage, {
      status: 200,
      headers: { 'content-type': 'image/jpeg', 'content-length': '128' },
    }))
    const url = await start(upstream)
    const item = BUNDLED_INSPIRATION_CATALOG.sources[0]!.cases[0]!
    await fetch(`${url}/image/awesome-gpt-image-2/${item.id}`, { headers: { origin: url } })
    await drainCacheWrites()

    const cacheDir = join(tmpHome!, '.dsh', 'cache', 'dsh-image-gen', 'inspiration')
    const filesBefore = readdirSync(cacheDir).filter(name => /\.(jpg|png|webp)$/i.test(name))
    expect(filesBefore.length).toBeGreaterThan(0)

    const clearRes = await fetch(`${url}/cache/clear`, { method: 'POST', headers: { origin: url } })
    expect(clearRes.status).toBe(200)
    expect(await clearRes.json()).toEqual({ ok: true })

    const filesAfter = readdirSync(cacheDir).filter(name => /\.(jpg|png|webp)$/i.test(name))
    expect(filesAfter).toHaveLength(0)
  })

  it('does not write in-flight images to disk cache if /cache/clear was called before completion', async () => {
    let resolveSlowFetch: ((res: Response) => void) | undefined
    const dummyImage = new Uint8Array(128).fill(42)
    const upstream = vi.fn<typeof fetch>(async () => new Promise<Response>(resolve => {
      resolveSlowFetch = () => resolve(new Response(dummyImage, {
        status: 200,
        headers: { 'content-type': 'image/jpeg', 'content-length': '128' },
      }))
    }))
    const url = await start(upstream)
    const item = BUNDLED_INSPIRATION_CATALOG.sources[0]!.cases[0]!

    // Start slow in-flight fetch
    const slowReq = fetch(`${url}/image/awesome-gpt-image-2/${item.id}`, { headers: { origin: url } })
    await vi.waitFor(() => expect(resolveSlowFetch).toBeTypeOf('function'))

    // User triggers clear cache while request is in flight
    await fetch(`${url}/cache/clear`, { method: 'POST', headers: { origin: url } })

    // Now resolve the slow in-flight request
    resolveSlowFetch!(new Response(dummyImage, {
      status: 200,
      headers: { 'content-type': 'image/jpeg', 'content-length': '128' },
    }))
    const res = await slowReq
    expect(res.status).toBe(200)
    await drainCacheWrites()

    // The disk cache should NOT contain the image because epoch changed
    const cacheDir = join(tmpHome!, '.dsh', 'cache', 'dsh-image-gen', 'inspiration')
    const files = existsSync(cacheDir) ? readdirSync(cacheDir).filter(name => /\.(jpg|png|webp)$/i.test(name)) : []
    expect(files).toHaveLength(0)
  })

  it('evicts the least recently used cached image instead of FIFO write order', async () => {
    const dummyImage = new Uint8Array(128).fill(7)
    const upstream = vi.fn<typeof fetch>(async () => new Response(dummyImage, {
      status: 200,
      headers: { 'content-type': 'image/jpeg', 'content-length': '128' },
    }))
    const url = await start(upstream, { cacheMaxBytes: 300 })
    const [a, b, c] = BUNDLED_INSPIRATION_CATALOG.sources[0]!.cases.slice(0, 3)

    // Write A and B (256 bytes <= 300)
    await fetch(`${url}/image/awesome-gpt-image-2/${a!.id}`, { headers: { origin: url } })
    await drainCacheWrites()
    await fetch(`${url}/image/awesome-gpt-image-2/${b!.id}`, { headers: { origin: url } })
    await drainCacheWrites()
    expect(upstream).toHaveBeenCalledTimes(2)

    // Read A again -> promotes A to MRU, B becomes LRU
    const hitA = await fetch(`${url}/image/awesome-gpt-image-2/${a!.id}`, { headers: { origin: url } })
    expect(hitA.status).toBe(200)
    expect(upstream).toHaveBeenCalledTimes(2)

    // Write C (384 bytes > 300) -> must evict B and keep A & C
    await fetch(`${url}/image/awesome-gpt-image-2/${c!.id}`, { headers: { origin: url } })
    await drainCacheWrites()
    expect(upstream).toHaveBeenCalledTimes(3)

    // A stays cached; B must be refetched
    const stillA = await fetch(`${url}/image/awesome-gpt-image-2/${a!.id}`, { headers: { origin: url } })
    expect(stillA.status).toBe(200)
    expect(upstream).toHaveBeenCalledTimes(3)

    const refetchedB = await fetch(`${url}/image/awesome-gpt-image-2/${b!.id}`, { headers: { origin: url } })
    expect(refetchedB.status).toBe(200)
    expect(upstream).toHaveBeenCalledTimes(4)
  })

  it('hydrates pre-existing disk cache files and accounts for them during eviction', async () => {
    tmpHome = mkdtempSync(join(tmpdir(), 'dsh-ig-test-'))
    process.env.USERPROFILE = tmpHome
    process.env.HOME = tmpHome
    process.env.DSH_HOME = join(tmpHome, '.dsh')
    const cacheDir = join(tmpHome, '.dsh', 'cache', 'dsh-image-gen', 'inspiration')
    mkdirSync(cacheDir, { recursive: true })
    const [a, b, c] = BUNDLED_INSPIRATION_CATALOG.sources[0]!.cases.slice(0, 3)
    const fileA = join(cacheDir, `awesome-gpt-image-2_${a!.id}.jpg`)
    const fileB = join(cacheDir, `awesome-gpt-image-2_${b!.id}.jpg`)
    writeFileSync(fileA, new Uint8Array(128).fill(1))
    writeFileSync(fileB, new Uint8Array(128).fill(2))
    utimesSync(fileA, new Date(1_700_000_000_000), new Date(1_700_000_000_000))
    utimesSync(fileB, new Date(1_700_000_005_000), new Date(1_700_000_005_000))

    const upstream = vi.fn<typeof fetch>(async () => new Response(new Uint8Array(128).fill(3), {
      status: 200,
      headers: { 'content-type': 'image/jpeg', 'content-length': '128' },
    }))
    const route = createInspirationRoute({ fetch: upstream, cacheMaxBytes: 300 })
    server = createServer((req, res) => { void route(req, res) })
    await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve))
    const address = server.address() as AddressInfo
    const url = `http://127.0.0.1:${String(address.port)}`

    // Cold read A hits disk and promotes A ahead of B
    const hitA = await fetch(`${url}/image/awesome-gpt-image-2/${a!.id}`, { headers: { origin: url } })
    expect(hitA.status).toBe(200)
    expect(upstream).not.toHaveBeenCalled()

    // Writing C evicts B (pre-existing older-accessed file) instead of A
    await fetch(`${url}/image/awesome-gpt-image-2/${c!.id}`, { headers: { origin: url } })
    await drainCacheWrites()
    expect(existsSync(fileA)).toBe(true)
    expect(existsSync(fileB)).toBe(false)
    expect(upstream).toHaveBeenCalledTimes(1)
  })

  it('trips host circuit breaker on repeated connection errors and recovers after TTL', async () => {
    let clock = 1_000_000
    let shouldFail = true
    const upstream = vi.fn<typeof fetch>(async () => {
      if (shouldFail) throw new TypeError('fetch failed')
      return new Response(new Uint8Array(128).fill(9), {
        status: 200,
        headers: { 'content-type': 'image/webp', 'content-length': '128' },
      })
    })
    const url = await start(upstream, {
      hostFailureThreshold: 3,
      hostFailureTtlMs: 60_000,
      now: () => clock,
    })
    const charadbIds = CHARACTER_REFERENCE_CATALOG.items
      .filter(item => item.kind === 'costume' && item.id.startsWith('charadb-'))
      .slice(0, 4)
      .map(item => item.id)
    expect(charadbIds).toHaveLength(4)

    for (const id of charadbIds.slice(0, 3)) {
      const res = await fetch(`${url}/character/costume/${id}/thumbnail`, { headers: { origin: url } })
      expect(res.status).toBe(502)
    }
    expect(upstream).toHaveBeenCalledTimes(3)

    // 4th request fails fast without calling upstream while breaker is open
    const fastFail = await fetch(`${url}/character/costume/${charadbIds[3]}/thumbnail`, { headers: { origin: url } })
    expect(fastFail.status).toBe(502)
    expect(upstream).toHaveBeenCalledTimes(3)

    // After TTL elapses, a probe request succeeds and clears the breaker
    clock += 60_001
    shouldFail = false
    const recovered = await fetch(`${url}/character/costume/${charadbIds[3]}/thumbnail`, { headers: { origin: url } })
    expect(recovered.status).toBe(200)
    expect(upstream).toHaveBeenCalledTimes(4)
  })

  it('skips a tripped primary mirror immediately without breaking on HTTP 503', async () => {
    let clock = 2_000_000
    const [first, second, third] = BUNDLED_INSPIRATION_CATALOG.sources[0]!.cases.slice(0, 3)

    // Case 1: HTTP 503 does NOT trip host circuit breaker
    const upstream503 = vi.fn<typeof fetch>(async input => {
      if (String(input).startsWith('https://cdn.jsdelivr.net/')) return new Response(null, { status: 503 })
      return new Response(new Uint8Array(128).fill(5), { status: 200, headers: { 'content-type': 'image/jpeg' } })
    })
    const url503 = await start(upstream503, { hostFailureThreshold: 1, hostFailureTtlMs: 60_000, now: () => clock })
    expect((await fetch(`${url503}/image/awesome-gpt-image-2/${first!.id}`, { headers: { origin: url503 } })).status).toBe(200)
    expect((await fetch(`${url503}/image/awesome-gpt-image-2/${second!.id}`, { headers: { origin: url503 } })).status).toBe(200)
    const jsdelivr503Calls = upstream503.mock.calls.filter(([input]) => String(input).startsWith('https://cdn.jsdelivr.net/'))
    expect(jsdelivr503Calls).toHaveLength(2)

    await drainCacheWrites()
    await new Promise<void>(resolve => server!.close(() => resolve()))
    server = undefined
    rmSync(tmpHome!, { recursive: true, force: true })
    tmpHome = undefined

    // Case 2: network error trips primary mirror and subsequent requests jump straight to fallback
    const upstreamNet = vi.fn<typeof fetch>(async input => {
      if (String(input).startsWith('https://cdn.jsdelivr.net/')) throw new TypeError('connect ETIMEDOUT')
      return new Response(new Uint8Array(128).fill(6), { status: 200, headers: { 'content-type': 'image/jpeg' } })
    })
    const urlNet = await start(upstreamNet, { hostFailureThreshold: 1, hostFailureTtlMs: 60_000, now: () => clock })
    expect((await fetch(`${urlNet}/image/awesome-gpt-image-2/${first!.id}`, { headers: { origin: urlNet } })).status).toBe(200)
    expect((await fetch(`${urlNet}/image/awesome-gpt-image-2/${third!.id}`, { headers: { origin: urlNet } })).status).toBe(200)
    const jsdelivrNetCalls = upstreamNet.mock.calls.filter(([input]) => String(input).startsWith('https://cdn.jsdelivr.net/'))
    expect(jsdelivrNetCalls).toHaveLength(1)

    // /cache/clear resets breaker so primary host is probed again immediately
    await fetch(`${urlNet}/cache/clear`, { method: 'POST', headers: { origin: urlNet } })
    expect((await fetch(`${urlNet}/image/awesome-gpt-image-2/${second!.id}`, { headers: { origin: urlNet } })).status).toBe(200)
    const jsdelivrAfterClear = upstreamNet.mock.calls.filter(([input]) => String(input).startsWith('https://cdn.jsdelivr.net/'))
    expect(jsdelivrAfterClear).toHaveLength(2)
  })
})

describe('resolveActiveCatalog cache arbitration', () => {
  const baseCatalog = publicInspirationCatalog(BUNDLED_INSPIRATION_CATALOG)

  it('prefers bundled when version is identical', () => {
    const cached = structuredClone(baseCatalog)
    const result = resolveActiveCatalog(baseCatalog, cached)
    expect(result).toBe(baseCatalog)
  })

  it('picks cached if cached has newer updatedAt timestamp', () => {
    const bundled = {
      ...baseCatalog,
      sources: [{ ...baseCatalog.sources[0]!, version: 'v1', updatedAt: '2026-08-01T00:00:00Z' }],
    }
    const cached = {
      ...baseCatalog,
      sources: [{ ...baseCatalog.sources[0]!, version: 'v2', updatedAt: '2026-09-01T00:00:00Z' }],
    }
    expect(resolveActiveCatalog(bundled, cached)).toBe(cached)
  })

  it('picks bundled if plugin upgrade brings newer updatedAt timestamp', () => {
    const oldCached = {
      ...baseCatalog,
      sources: [{ ...baseCatalog.sources[0]!, version: 'v1', updatedAt: '2026-08-01T00:00:00Z' }],
    }
    const newBundled = {
      ...baseCatalog,
      sources: [{ ...baseCatalog.sources[0]!, version: 'v2', updatedAt: '2026-09-02T00:00:00Z' }],
    }
    expect(resolveActiveCatalog(newBundled, oldCached)).toBe(newBundled)
  })

  it('falls back to the catalog with more cases if timestamps are absent or unparseable', () => {
    const bundled = {
      ...baseCatalog,
      sources: [{ ...baseCatalog.sources[0]!, version: 'v1', updatedAt: undefined, cases: baseCatalog.sources[0]!.cases.slice(0, 10) }],
    }
    const cached = {
      ...baseCatalog,
      sources: [{ ...baseCatalog.sources[0]!, version: 'v2', updatedAt: undefined, cases: baseCatalog.sources[0]!.cases.slice(0, 20) }],
    }
    expect(resolveActiveCatalog(bundled, cached)).toBe(cached)
  })

  it('gracefully handles missing bundled or cached catalog', () => {
    expect(resolveActiveCatalog(undefined, baseCatalog)).toBe(baseCatalog)
    expect(resolveActiveCatalog(baseCatalog, undefined)).toBe(baseCatalog)
    expect(resolveActiveCatalog(undefined, undefined)).toBeUndefined()
  })
})

describe('searchInspirationCases', () => {
  it('matches prompts, categories, and tags across both bundled libraries', () => {
    const result = searchInspirationCases(BUNDLED_INSPIRATION_CATALOG, { query: '信息图', category: '排版 · 信息图' })
    expect(result.total).toBeGreaterThan(0)
    for (const hit of result.hits) expect(hit.category).toBe('排版 · 信息图')
    const english = searchInspirationCases(BUNDLED_INSPIRATION_CATALOG, { query: 'logo' })
    expect(english.total).toBeGreaterThan(0)
    expect(english.hits.some(hit => hit.sourceId === 'awesome-gpt-image-2')).toBe(true)
  })

  it('respects source, category, and limit bounds', () => {
    const handdraw = searchInspirationCases(BUNDLED_INSPIRATION_CATALOG, { query: '', sourceId: 'handraw-style', limit: 3 })
    expect(handdraw.hits).toHaveLength(3)
    expect(handdraw.total).toBeGreaterThanOrEqual(435)
    expect(searchInspirationCases(BUNDLED_INSPIRATION_CATALOG, { query: '', limit: 99 }).hits.length).toBeLessThanOrEqual(20)
    const exact = searchInspirationCases(BUNDLED_INSPIRATION_CATALOG, { query: '', category: '单色 · 中性色系' })
    expect(exact.hits.every(hit => hit.category === '单色 · 中性色系')).toBe(true)
  })
})
