import { execFile } from 'node:child_process'
import { randomBytes, randomInt } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage } from 'node:http'
import { join } from 'node:path'
import { z } from 'zod'
import { cleanError } from './channels.js'
import { parseJson, controlledDir, saveImage } from './files.js'
import { sessionActions } from './settings-data.js'
import { workbench } from './workbench.js'
import { settingsAction } from './preferences.js'
import { decodeImageRef, IMAGE_ROUTE, THUMB_ROUTE, VAULT_ROUTE, SAVE_WORKSPACE_ROUTE, STUDIO_ROUTE, VIDEO_ROUTE, VIDEO_STUDIO_ROUTE } from '../../src/shared.js'
import { manifest, mediaAction, pictures } from './media.js'
import { nativeStatus } from './native-tools.js'
import { pageBinding, requestedWorkspace } from './workspaces.js'
import { storageAction, storagePreferences, withOutput, type Storage } from './storage.js'
import { projectScope } from './project.js'

const pages = new Map([
  ['/', ['index.html', 'text/html']],
  ['/settings.css', ['settings.css', 'text/css']],
  ['/settings.js', ['settings.js', 'text/javascript']],
])
const api = /^\/api\/(state|save|remove|probe|login|logout)$/
const idleMs = 30 * 60_000
const galleryLink = z.strictObject({
  kind: z.literal('gallery'),
  preview: z.string().regex(/^[a-zA-Z0-9_:-]{1,160}$/).optional(),
})
declare const __VERSION__: string
declare const __BUILD_ID__: string
async function body(req: IncomingMessage, max = 96 * 1024) {
  const parts = []
  let size = 0
  for await (const part of req) {
    size += part.length
    if (size > max) throw new Error('请求内容过大。')
    parts.push(part)
  }
  return parseJson(Buffer.concat(parts).toString())
}

async function start(root: string, key: string, browserThread?: string) {
  const primary = await workbench(root)
  const actions = sessionActions()
  const tokens = new Map<string, string | undefined>()
  const pagesByBase = new Map<string, string>()
  let host = ''
  let timer: NodeJS.Timeout
  const server = createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    if (req.headers.host !== host || req.socket.remoteAddress !== '127.0.0.1') return void res.writeHead(403).end()
    try {
      const url = new URL(req.url ?? '/', 'http://' + host)
      const path = url.pathname
      const page = pages.get(path)
      const sameOrigin = req.headers.origin === 'http://' + host
      // Some embedded clients omit Origin on a same-origin fetch. Only the
      // panel protocol can use Fetch Metadata in its place. Never accept an
      // explicit foreign/null Origin or conflicting site information.
      const site = req.headers['sec-fetch-site']
      const panelOrigin = req.headers.origin === undefined
        ? site === 'same-origin' : sameOrigin && (site === undefined || site === 'same-origin')
      if (path === '/panel' && req.method === 'GET') {
        // Public, inert bootstrap. A new view must complete the app-only challenge before it can fetch anything.
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data:; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self' data:; worker-src 'self' blob:; base-uri 'self'; form-action 'self'; frame-src 'self' blob:")
        return void res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>图像工作台</title><body><div id="app"></div><script type="module" src="/panel.js"></script></body></html>')
      }
      if (path === '/panel.js' && req.method === 'GET') {
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
        return void res.end(await readFile(new URL('./ui/panel.js', import.meta.url)))
      }
      if (path === '/api/panel/start' || path === '/api/panel/claim') {
        if (!panelOrigin || req.method !== 'POST' || req.headers['content-type'] !== 'application/json') return void res.writeHead(403).end()
        const input = await body(req, 512)
        return void res.end(JSON.stringify(path.endsWith('/start') ? primary.panels.start() : primary.panels.claim(input)))
      }
      if (path === '/api/panel/media') {
        if (!panelOrigin || req.method !== 'POST' || req.headers['content-type'] !== 'application/json')
          return void res.writeHead(403).end()
        const { base, payload } = z.strictObject({ base: z.string(), payload: z.record(z.string(), z.unknown()) }).parse(await body(req, 160000))
        const grant = primary.panels.get(base)
        if (!grant?.view.result || !grant.action || grant.base !== base || req.headers.authorization !== 'Bearer ' + grant.action)
          return void res.writeHead(403).end()
        const { thread, root: project } = grant.view
        const pref = await storagePreferences()
        const binding = requestedWorkspace(root, thread, pref.mode)
        if (binding.root !== project) throw new Error('项目已切换，请返回原项目。')
        if (payload.kind === 'gallery' || payload.kind === 'video-settings') {
          const { kind, preview } = payload.kind === 'gallery' ? galleryLink.parse(payload)
            : { ...z.strictObject({ kind: z.literal('video-settings') }).parse(payload), preview: undefined }
          if (preview && !pictures(grant.view).some(i => i.id === 'gallery:' + preview) &&
            !grant.view.result.some(i => i.kind === 'video' && i.asset.id === preview))
            throw new Error('请在原项目的素材库查看此作品。')
          const opened = await projectScope.run({ root: project, thread }, () => openSettings(project, false, false, kind, preview))
          return void res.end(JSON.stringify({ opened: opened.opened }))
        }
        const app = await workbench(project)
        const value = await withOutput(binding, payload.kind === 'regenerate' ? 'images' : undefined,
          () => mediaAction(app, grant.view, payload), { thread, pref })
        return void res.end(JSON.stringify(value))
      }
      const panel = primary.panels.get(path)
      const owner = panel?.base ?? path.match(/^\/w\/[a-f0-9]{32}\//)?.[0]
      if (owner) {
        const cookie = pagesByBase.get(owner)
        if ((!panel && (!cookie || !req.headers.cookie?.split(/;\s*/).includes(cookie))) ||
          (req.headers.origin && !sameOrigin) || (req.method !== 'GET' && req.method !== 'HEAD' && !(panel ? panelOrigin : sameOrigin)) ||
          ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'] as string)) return void res.writeHead(403).end()
        if (cookie) {
          pagesByBase.delete(owner)
          pagesByBase.set(owner, cookie)
        }
        const routePath = path.slice(owner.length - 1)
        const thread = panel ? panel.view.thread : browserThread
        const binding = pageBinding(panel?.view.root ?? root, thread)
        const bindingFor = (mode: Storage['mode']) => requestedWorkspace(root, thread, mode)
        const hostApp = await workbench(binding.root)
        const project = hostApp.root
        timer.refresh()
        if (panel && routePath === '/') return void res.writeHead(403).end()
        if (panel?.view.result) {
          const items = panel.view.result
          if (!['GET', 'HEAD'].includes(req.method ?? '')) return void res.writeHead(403).end()
          if (routePath === '/result') return void res.end(JSON.stringify(items.map(item => item.kind)))
          if (routePath === '/manifest') return void res.end(JSON.stringify(await manifest(panel.view)))
          if (routePath === '/card.js') {
            res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
            return void res.end(await readFile(new URL('./ui/card.js', import.meta.url)))
          }
          const images = pictures(panel.view)
          // Reconstruct every native URL from this result's allowlist. Never
          // forward an arbitrary query (especially a video history request).
          if (routePath === VIDEO_STUDIO_ROUTE && images.length && url.search === '?channels') {
            const route = hostApp.routes.find(r => r.path === VIDEO_STUDIO_ROUTE)
            if (!route) return void res.writeHead(404).end()
            req.url = VIDEO_STUDIO_ROUTE + '?channels'
            return void await withOutput(binding, undefined, async () => route.handler(req, res), { thread })
          }
          if (routePath === VAULT_ROUTE) {
            const original = images.find(i => i.original?.key === url.searchParams.get('key'))?.original
            const route = hostApp.routes.find(r => r.path === VAULT_ROUTE)
            if (!original || !route) return void res.writeHead(404).end()
            req.url = VAULT_ROUTE + '?key=' + encodeURIComponent(original.key) + '&mediaType=' + encodeURIComponent(original.mediaType)
            return void await projectScope.run({ root: project }, () => route.handler(req, res))
          }
          const index = /^\/media\/(\d+)$/.exec(routePath)
          const ref = routePath === IMAGE_ROUTE || routePath === THUMB_ROUTE
            ? decodeImageRef(url.searchParams.get('ref') ?? '', value => value as NonNullable<typeof images[number]['attachment']>) : undefined
          const item = index ? items[Number(index[1])] : routePath === VIDEO_ROUTE
            ? items.find(i => i.kind === 'video' && i.asset.id === url.searchParams.get('id'))
            : images.find(i => i.id === ref?.attachmentId)
          if (!item) return void res.writeHead(404).end()
          if (item.kind === 'video') {
            const route = hostApp.routes.find(r => r.path === VIDEO_ROUTE)
            if (!route) return void res.writeHead(404).end()
            req.url = VIDEO_ROUTE + '?id=' + encodeURIComponent(item.asset.id) + (url.searchParams.get('download') === '1' ? '&download=1' : '')
            return void await projectScope.run({ root: project }, () => route.handler(req, res))
          }
          if (!item.attachment) return void res.writeHead(404).end()
          const image = routePath === THUMB_ROUTE
            ? await hostApp.attachments.readImageRequest(item.attachment, { width: 640, height: 640, maxBytes: 256 * 1024 })
            : await hostApp.attachments.readImage(item.attachment)
          res.setHeader('Content-Type', image.mediaType)
          return void res.end(image.data)
        }
        if (req.method === 'GET' && ['/', '/workbench.js', '/settings.css'].includes(routePath)) {
          const file = routePath === '/' ? 'workbench.html' : routePath.slice(1)
          const data = await readFile(new URL('./ui/' + file, import.meta.url))
          const type = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html'
          res.setHeader('Content-Type', type + '; charset=utf-8')
          res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data:; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self' data:; worker-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; frame-src 'self' blob:")
          return void res.end(data)
        }
        if (routePath.startsWith('/api/local/')) {
          if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json') return void res.writeHead(403).end()
          const name = routePath.slice('/api/local/'.length)
          const payload = z.record(z.string(), z.unknown()).parse(await body(req, name === 'canvas' ? 16 * 1024 * 1024 : 4 * 1024 * 1024))
          if (name === 'settings') return void res.end(JSON.stringify(await settingsAction(payload)))
          if (name === 'storage') return void res.end(JSON.stringify(await storageAction(bindingFor, payload)))
          if (name === 'workspace') return void res.end(JSON.stringify({ ...hostApp.workspace, sharedConnection: !thread, version: __VERSION__, buildId: __BUILD_ID__ }))
          if (name === 'image-targets') {
            const { channels } = await nativeStatus(project)
            return void res.end(JSON.stringify(channels.filter(c => c.kind === 'image' && c.ready && c.channelRevision)))
          }
          if (['access', 'events', 'handoff', 'open-gallery'].includes(name) && bindingFor((await storagePreferences()).mode).root !== project) {
            hostApp.releasePage(owner, thread)
            if (name !== 'events') throw new Error('当前项目已切换，请在原对话重新打开工作台。')
            return void res.end(JSON.stringify({ allowed: false, items: [], reopen: true }))
          }
          if (panel && name === 'open-gallery') {
            const { preview } = galleryLink.parse(payload)
            const { opened } = await projectScope.run({ root: project, thread }, () => openSettings(project, false, false, 'gallery', preview))
            return void res.end(JSON.stringify({ opened }))
          }
          if (name === 'access') {
            const allowed = typeof payload.allowed === 'boolean'
              ? await hostApp.setAccess(owner, thread, payload.allowed, panel?.view.order)
              : hostApp.access(owner, thread)
            return void res.end(JSON.stringify({ allowed }))
          }
          if (name === 'events') {
            // Acquire only for a loaded, visible canvas. Settings and media never opt in.
            const hidden = panel && payload.visible === false
            const active = hidden || payload.canvas === false ? false
              : payload.visible === true && payload.canvas === true ? true : undefined
            const foreground = !!panel && payload.foreground === true && active === true
            const revisions = payload.gallery === true ? await hostApp.galleryRevisions() : undefined
            // A page can close while the request is awaiting disk I/O.
            if (panel && !primary.panels.get(path)) return void res.writeHead(403).end()
            const allowed = hostApp.access(owner, thread, active, foreground, panel?.view.order, payload.interaction === true)
            const busy = payload.connection === true && !allowed && active === true && !!hostApp.owner()
            const items = allowed && payload.canvas === true ? hostApp.takeDeliveries() : []
            return void res.end(JSON.stringify({ allowed, items, ...revisions, busy: busy || undefined,
              interrupted: hostApp.interrupted(owner) || undefined }))
          }
          if (name === 'release') {
            hostApp.releasePage(owner, thread)
            if (panel) hostApp.panels.release(owner)
            return void res.end('{}')
          }
          if (name === 'handoff') {
            if (!thread && payload.shareWithConnection !== true) throw new Error('请先确认将草稿交给当前共享连接。')
            const { prompt, images } = z.strictObject({ shareWithConnection: z.boolean().optional(), prompt: z.string().max(64000), images: z.array(
              z.object({ attachmentId: z.string(), mediaType: z.string() })).max(10) }).parse(payload)
            const references = []
            for (const ref of images) {
              const image = await hostApp.attachments.readImage(ref)
              const dir = await controlledDir(project, 'image-gen', 'references')
              references.push((await saveImage(project, dir, image.data)).relativePath)
            }
            if (panel && !primary.panels.get(path)) return void res.writeHead(403).end()
            hostApp.saveDraft(thread, { prompt, references, owner })
            return void res.end('{}')
          }
          if (name === 'canvas' || name === 'favorites') return void res.end(JSON.stringify(await hostApp.document(name, payload)))
          return void res.writeHead(404).end()
        }
        // Only the authorized canvas may supply state or consume AI mutations.
        const active = hostApp.owner()
        const canvasRoute = /\/canvas-(state|mutations)$/.test(routePath)
        if (canvasRoute && active?.base !== owner) return void res.writeHead(403).end()
        const isState = routePath.endsWith('/canvas-state')
        const awaitingState = isState && active?.awaitingState
        if (isState && req.method === 'GET' && hostApp.mirrorOwner !== active)
          return void res.end(JSON.stringify({ known: false }))
        const route = hostApp.routes.find(r => r.path === routePath || (r.kind === 'prefix' && routePath.startsWith(r.path + '/')))
        if (!route) return void res.writeHead(404).end()
        req.url = routePath + url.search
        const video = routePath === VIDEO_STUDIO_ROUTE || routePath.startsWith(VIDEO_STUDIO_ROUTE + '/')
        const kind = routePath === SAVE_WORKSPACE_ROUTE ? 'images' : video && req.method === 'POST' ? 'videos' : undefined
        const pref = await storagePreferences()
        const studio = routePath === STUDIO_ROUTE && req.method === 'POST'
        if ((kind || studio) && bindingFor(pref.mode).root !== project) throw new Error('当前项目已切换，请在原对话重新打开工作台。')
        await withOutput(binding, kind, async () => {
          if (canvasRoute && hostApp.owner() !== active) return void res.writeHead(403).end()
          const revision = req.headers['x-image-target']
          if (studio && revision !== undefined) {
            const { channels } = await nativeStatus(project)
            if (!channels.some(c => c.ready && c.channelRevision === revision))
              throw new Error('原渠道已改变或不可用。本次未提交，请重新选择。')
          }
          return route.handler(req, res)
        }, { videoStudio: video, pref, thread })
        if (isState && req.method === 'POST' && res.statusCode === 200) {
          hostApp.mirrorOwner = active
          if (active && active.awaitingState === awaitingState) delete active.awaitingState
        }
        return
      }
      if (page && req.method === 'GET') {
        const bytes = await readFile(new URL('./ui/' + page[0], import.meta.url))
        res.setHeader('Content-Type', page[1] + '; charset=utf-8')
        return void res.end(bytes)
      }
      const action = path === '/api/session' ? 'session' : api.exec(path)?.[1]
      if (!action || req.method !== 'POST') return void res.writeHead(404).end()
      const token = req.headers.authorization?.match(/^Bearer ([\w-]{43})$/)?.[1]
      if (req.headers.origin !== 'http://' + host || !token || !tokens.has(token) ||
          req.headers['content-type'] !== 'application/json') return void res.writeHead(403).end()
      timer.refresh()
      if (action === 'session') {
        const preview = tokens.get(token)
        tokens.delete(token)
        const base = '/w/' + randomBytes(16).toString('hex') + '/'
        const cookie = 'ig=' + randomBytes(32).toString('base64url')
        if (pagesByBase.size >= 32) pagesByBase.delete(pagesByBase.keys().next().value!)
        pagesByBase.set(base, cookie)
        res.setHeader('Set-Cookie', cookie + '; HttpOnly; SameSite=Strict; Path=' + base)
        return void res.end(JSON.stringify({ base, preview }))
      }
      const result = await actions.run(action, await body(req))
      res.end(JSON.stringify(result))
    } catch (e) {
      if (res.headersSent) { res.destroy(); return }
      const error = e instanceof z.ZodError ? '请检查渠道、模型和必填项。' : cleanError(e)
      res.writeHead(400).end(JSON.stringify({ error }))
    }
  })
  // Windows may assign a low port blocked by fetch or the webview. Bind
  // directly in the dynamic range and retry reserved or occupied ports.
  for (let attempt = 1; ; attempt++) {
    try {
      server.listen(randomInt(49152, 65536), '127.0.0.1')
      await once(server, 'listening')
      break
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (attempt >= 8 || (code !== 'EADDRINUSE' && code !== 'EACCES')) throw error
    }
  }
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw new Error('无法启动本机设置。')
  host = '127.0.0.1:' + addr.port
  timer = setTimeout(() => {
    const session = sessions.get(key)
    sessions.delete(key)
    void session?.then(current => current.close()).catch(() => {})
  }, idleMs)
  return {
    link(preview?: string) {
      const token = randomBytes(32).toString('base64url')
      if (tokens.size >= 8) tokens.delete(tokens.keys().next().value!)
      tokens.set(token, preview)
      return 'http://' + host + '/#' + token
    },
    origin: 'http://' + host,
    touch: () => timer.refresh(),
    close() {
      const owner = primary.owner()
      if (owner && pagesByBase.has(owner.base)) primary.revoke()
      for (const page of pagesByBase.keys()) primary.releasePage(page, browserThread)
      pagesByBase.clear()
      clearTimeout(timer)
      server.close()
      server.closeAllConnections()
      return actions.close()
    },
  }
}

const sessions = new Map<string, ReturnType<typeof start>>()
export async function closeSettings() {
  const current = [...sessions.values()]
  sessions.clear()
  await Promise.all(current.map(async session => (await session).close()))
}

async function launch(url: string) {
  const [cmd, args]: [string, string[]] = process.platform === 'win32'
    ? [join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'rundll32.exe'), ['url.dll,FileProtocolHandler', url]]
    : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]]
  return new Promise<boolean>(resolve => {
    execFile(cmd, args, { windowsHide: true, timeout: 10000 }, error => resolve(!error))
  })
}

export async function localSession(root: string) {
  const thread = projectScope.getStore()?.thread
  const key = JSON.stringify([root, thread])
  let session = sessions.get(key)
  if (!session) {
    // HTTP callbacks must not inherit the configuration snapshot of the tool
    // call that opened the browser. Each request reads its own current state.
    session = projectScope.exit(() => start(root, key, thread)).catch(error => { sessions.delete(key); throw error })
    sessions.set(key, session)
  }
  const current = await session
  current.touch()
  return current
}

export async function openSettings(root: string, terminal = false, noOpen = false, tab = 'settings', preview?: string) {
  const current = await localSession(root)
  const link = current.link(preview)
  const url = tab === 'settings' ? link : link.replace('/#', '/?page=' + encodeURIComponent(tab) + '#')
  const opened = !noOpen && await launch(url)
  // MCP never receives the browser's bearer capability. A user may open the URL in their own terminal.
  if (terminal && !opened) return { opened, url, idleMinutes: 30 }
  return {
    opened,
    message: opened ? '已请求浏览器打开本机' + (tab === 'settings' ? '设置。保存后直接调用 status 检查。' : '工作台。')
      : '无法自动打开浏览器。请用户在本机终端用相同的 --workspace 启动 ' +
        (tab === 'settings' ? 'settings' : 'workbench ' + tab) + ' --no-open，勿转发本地链接。独立启动只支持手动操作。',
  }
}
