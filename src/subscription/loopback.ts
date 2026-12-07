/**
 * Temporary loopback server that catches the OAuth redirect on a vendor-fixed
 * local port and hands the code to a handler.
 *
 * Adapted from @goodandready/dsh-subscriptions (MIT, (c) 2026 GooDAnDReaDY)
 * lib/loopback.js — same protocol (first matching request wins, server shuts
 * down, 10-minute cap), restated in TypeScript with this bundle's style.
 *
 * The server also stops when `signal` aborts (plugin unload or a newer login
 * for the same port). `done` settles only after the port is no longer bound,
 * so the next listen does not race an in-flight `close()`.
 */
import http from 'node:http'

const OK_HTML = '<!doctype html><meta charset="utf-8"><title>dsh-image-gen</title><p lang="zh-CN">登录成功，可以关闭此页返回设置。</p><p lang="en">Sign-in successful. You can close this page and return to settings.</p>'
const ERR_HTML = '<!doctype html><meta charset="utf-8"><title>dsh-image-gen</title><p lang="zh-CN">登录失败，请返回设置重试。</p><p lang="en">Sign-in failed. Return to settings and try again.</p><p lang="zh-CN">需要代理时，请在重新登录前开启代理软件的 TUN（虚拟网卡）模式。普通系统代理可能无法覆盖 DSH 后端请求，导致网页授权后登录失败。</p><p lang="en">If you need a proxy, enable TUN (virtual network adapter) mode before trying again. A system proxy alone may not cover DSH backend requests, causing sign-in to fail after browser authorization.</p>'

/**
 * Loopback addresses accepted by the request handler. On dual-stack systems
 * Node reports IPv4-mapped IPv6 addresses as `::ffff:127.0.0.1`, so we must
 * accept that form in addition to the canonical IPv4 and IPv6 loopback.
 */
const LOOPBACK_ADDRESSES: ReadonlySet<string> = new Set([
  '127.0.0.1',
  '::1',
  '::ffff:127.0.0.1',
])

/** Listening gate plus the callback/abort/timeout result. Both can reject. */
export interface LoopbackHandle {
  /** Resolves once the port is bound. Rejects if listen fails or the server is stopped first. */
  ready: Promise<void>
  /**
   * Resolves after the callback is answered and the server has closed.
   * Rejects after abort, timeout, or listen failure, once the port is free.
   */
  done: Promise<{ ok: true }>
}

/**
 * Listen on the redirect_uri's port and resolve when the provider calls back.
 * Rejects on port conflicts, abort, network errors, or when nothing arrives in time.
 */
export function startLoopback(options: {
  redirectUri: string
  timeoutMs?: number
  signal?: AbortSignal
  onCode: (params: URLSearchParams) => Promise<string>
}): LoopbackHandle {
  const parsed = new URL(options.redirectUri)
  if (parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
    return rejectBoth(new Error(`loopback redirect requires localhost, got ${parsed.hostname}`))
  }
  if (options.signal?.aborted === true) return rejectBoth(new Error('loopback aborted'))

  const port = Number(parsed.port) || 80
  const path = parsed.pathname
  const timeoutMs = options.timeoutMs ?? 10 * 60 * 1000
  const state = { done: false }
  const ready = deferred<void>()
  const done = deferred<{ ok: true }>()
  let readySettled = false
  let doneSettled = false
  const resolveReady = () => {
    if (readySettled) return
    readySettled = true
    ready.resolve()
  }
  const rejectReady = (error: unknown) => {
    if (readySettled) return
    readySettled = true
    ready.reject(error)
  }
  const resolveDone = (value: { ok: true }) => {
    if (doneSettled) return
    doneSettled = true
    done.resolve(value)
  }
  const rejectDone = (error: unknown) => {
    if (doneSettled) return
    doneSettled = true
    done.reject(error)
  }

  let detachAbort = () => {}
  let timer: ReturnType<typeof setTimeout> | undefined
  const server = http.createServer((req, res) => {
    // Security: reject connections not originating from the local machine.
    // The server listens on all interfaces (dual-stack) so both IPv4 and
    // IPv6 browsers reach the callback, but only loopback is accepted. (#53)
    const remote = req.socket.remoteAddress ?? ''
    if (!LOOPBACK_ADDRESSES.has(remote)) {
      res.writeHead(403)
      res.end()
      return
    }
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${String(port)}`)
    // The provider may redirect to a suffixed path (e.g. /auth/callback/extra)
    if (!url.pathname.startsWith(path)) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(ERR_HTML)
      return
    }
    // First matching callback wins. A late abort must not cancel token
    // exchange that has already started from this request.
    if (state.done) return
    state.done = true
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    Promise.resolve(options.onCode(url.searchParams))
      .then(html => finishResponse(res, html.length > 0 ? html : OK_HTML))
      .catch(() => finishResponse(res, ERR_HTML))
      .finally(() => {
        if (timer !== undefined) clearTimeout(timer)
        detachAbort()
        void closeServer(server).then(() => resolveDone({ ok: true }))
      })
  })

  const fail = (error: unknown) => {
    if (state.done) return
    state.done = true
    if (timer !== undefined) clearTimeout(timer)
    detachAbort()
    rejectReady(error)
    void closeServer(server).then(() => rejectDone(error))
  }

  const signal = options.signal
  if (signal !== undefined) {
    const onAbort = () => fail(new Error('loopback aborted'))
    signal.addEventListener('abort', onAbort, { once: true })
    detachAbort = () => signal.removeEventListener('abort', onAbort)
  }
  server.on('error', error => fail(error))
  timer = setTimeout(() => fail(new Error('loopback timeout: no callback received')), timeoutMs)
  timer.unref()
  // Listen without specifying a host so the OS binds dual-stack (both
  // 127.0.0.1 and [::1]). This ensures the callback is reachable regardless
  // of how the browser resolves 'localhost' on this machine. The handler-
  // level loopback guard above rejects any non-local connection. (#53)
  server.listen(port, () => {
    if (state.done) return
    resolveReady()
  })

  return observed({ ready: ready.promise, done: done.promise })
}

/** Settle both handles together when the server is never started. */
function rejectBoth(error: Error): LoopbackHandle {
  return observed({ ready: Promise.reject(error), done: Promise.reject(error) })
}

/**
 * A caller may await only one side. Attach a handler so the other rejection
 * (listen failure, abort, timeout) cannot crash the host.
 */
function observed(handle: LoopbackHandle): LoopbackHandle {
  void handle.ready.catch(() => undefined)
  void handle.done.catch(() => undefined)
  return handle
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (error: unknown) => void } {
  let resolve: (value: T) => void = () => {}
  let reject: (error: unknown) => void = () => {}
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/**
 * Wait until the response bytes are flushed. A browser that already
 * disconnected during token exchange has destroyed the response; `end`
 * never calls back in that case, so waiting would leave the port bound.
 */
function finishResponse(res: http.ServerResponse, body: string): Promise<void> {
  if (res.destroyed) return Promise.resolve()
  return new Promise(resolve => {
    let settled = false
    const done = () => {
      if (settled) return
      settled = true
      resolve()
    }
    res.once('error', done)
    res.once('close', done)
    if (res.destroyed) {
      done()
      return
    }
    res.end(body, done)
  })
}

/**
 * Stop accepting connections and wait until the port can be bound again.
 * `closeAllConnections` drops a keep-alive or a request that never finished,
 * which would otherwise hold the port until the peer gave up.
 */
function closeServer(server: http.Server): Promise<void> {
  return new Promise(resolve => {
    let settled = false
    const done = () => {
      if (settled) return
      settled = true
      resolve()
    }
    try {
      server.close(() => done())
    } catch {
      done()
      return
    }
    try { server.closeAllConnections() } catch { /* already stopped */ }
  })
}
