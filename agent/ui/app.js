// Sandboxed MCP App. Only the host may speak JSON-RPC. The embedded page has
// a deliberately narrow bridge, never an arbitrary RPC or tool proxy.
const originUrl = '__LOCAL_ORIGIN__'
const card = __CARD__
const state = document.querySelector('#state')
const main = document.querySelector('main')
const fallback = document.querySelector('#fallback')
const reconnect = document.querySelector('#reconnect')
const refresh = document.querySelector('#refresh')
const restore = document.querySelector('#restore')
let savedImage, pollTimer
let original, retriedPanel = false
let videoTask, received = false
const pending = new Map()
let seq = 0, ready = false, closed = false, frame, view, timer, pinnedOrigin, capabilities
let pairing = false, verified = false, selectionHints = false
const send = envelope => parent.postMessage({ jsonrpc: '2.0', ...envelope }, pinnedOrigin && pinnedOrigin !== 'null' ? pinnedOrigin : '*')
function request(method, params) {
  if (closed || pending.size > 8) return Promise.reject(new Error())
  const id = 'dsh-' + ++seq
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error()) }, 45000)
    pending.set(id, { resolve, reject, timeout })
    send({ id, method, params })
  })
}
async function tool(name, args, scope, replay = false) {
  const result = await request('tools/call', { name, arguments: args,
    ...(scope || replay ? { _meta: {
      ...(scope ? { 'dsh-image-gen/recovery': scope } : {}),
      ...(replay ? { 'dsh-image-gen/replay': true } : {}),
    } } : {}) })
  if (result.isError) throw new Error(result.structuredContent?.errorCode || '')
  return result
}
function mediaType(result) {
  if (result?.mediaKind === 'image' || result?.mediaKind === 'video') return result.mediaKind
  if (result?.videoStatus || result?.asset || result?.videos || result?.clips || result?.film) return 'video'
  if (result?.assets || result?.images || result?.results || result?.galleryId || result?.attachment) return 'image'
}
function recoveryMatches(next, id) {
  return next && next.taskId === id && (!mediaType(next) || mediaType(next) === original.kind) &&
    (!original.scope || original.scope === next.recoveryScope)
}
function oldError(params) {
  const text = params?.content?.[0]?.text
  if (/\b429\b|限额|限流|rate.limit|quota/i.test(text)) return '渠道达到使用限额或触发限流，请先核对额度，勿重复提交。'
  if (/未找到.{0,8}任务|Unknown task|another workspace/i.test(text)) return '未找到任务，请回到原项目和原对话核对任务编号。'
  return '暂时无法确认任务结果，请先核对素材库和服务商记录，勿重复提交。'
}
function resize(height) {
  send({ method: 'ui/notifications/size-changed', params: { height } })
}
function fail() {
  clearTimeout(timer)
  stopPolling()
  if (closed) return
  frame?.remove()
  frame = undefined
  pairing = verified = false
  refresh.hidden = true
  main.hidden = false
  state.textContent = card ? '预览已失效，请在原项目重新查看或打开素材库。' : '无法加载工作台。服务重启后请在原项目重新打开，或让智能体调用 open_workbench_browser。'
  if (card) {
    restore.hidden = !savedImage || !capabilities?.serverTools
    reconnect.textContent = original?.kind === 'video' ? '重新查看视频' : '重新查看图片'
    fallback.textContent = '在浏览器打开素材库'
  }
  fallback.hidden = !capabilities?.serverTools
  reconnect.hidden = fallback.hidden || !ready || (card ? !original?.id : !view?.id)
  resize(card ? 236 : 168)
}
reconnect.onclick = async () => {
  if (closed || reconnect.hidden || reconnect.disabled) return
  const previous = view
  if (!card && !retriedPanel) {
    retriedPanel = true
    return renderResult({ view: { ...view } })
  }
  reconnect.disabled = true
  state.textContent = card ? '正在查找原任务…' : '正在重新打开工作台…'
  try {
    const result = card
      ? await tool(original.kind === 'image' ? 'image_result' : 'video_result', { taskId: original.id }, original.scope, true)
      : view.tab === 'settings' ? await tool('open_settings', {})
      : await tool('open_workbench', { tab: view.tab || 'canvas' })
    if (closed || previous !== view) return
    const next = result.structuredContent
    if (!next?.view?.id || (card && !recoveryMatches(next, original.id))) throw new Error()
    renderResult(next)
  } catch {
    if (!closed && previous === view) state.textContent = card
      ? '未能恢复预览。请返回原项目和原对话，或在素材库查看已保存的作品。'
      : '请在原项目打开新的工作台，或使用浏览器打开。'
  } finally { reconnect.disabled = false }
}
restore.onclick = async () => {
  if (!savedImage || closed || restore.hidden || restore.disabled) return
  restore.disabled = true
  try {
    await tool('add_image_to_canvas', { assetId: savedImage }, original?.scope)
    state.textContent = '已发送到当前画布。'
    restore.hidden = true
  } catch { state.textContent = '请在原对话打开画布，检查画布右上角的 AI 操作权限及素材库中的原图。' }
  finally { restore.disabled = false }
}
fallback.onclick = async () => {
  if (closed || fallback.hidden || fallback.disabled) return
  fallback.disabled = true
  try {
    const response = await tool('open_workbench_browser', { tab: card ? 'gallery' : view?.tab || 'canvas' }, original?.scope)
    const result = JSON.parse(response.content[0].text)
    state.textContent = result.opened ? '已请求打开本机浏览器。' : '未能启动浏览器，请检查本机浏览器设置。'
  } catch { state.textContent = '请让智能体调用 open_workbench_browser。' }
  finally { fallback.disabled = false }
}
// Start only on click. Restoring old messages must not start a background job.
function stopPolling() {
  clearTimeout(pollTimer)
  pollTimer = undefined
  refresh.textContent = '查看视频进度'
}
refresh.onclick = () => pollTimer !== undefined ? stopPolling() : checkVideo(videoTask, 0)
async function checkVideo(id, attempt) {
  stopPolling()
  if (!id || closed || refresh.disabled || view || videoTask !== id || document.hidden) return
  refresh.disabled = true
  state.textContent = '正在查询视频进度…'
  try {
    const result = await tool('video_result', { taskId: id }, original?.scope)
    if (closed || view || videoTask !== id) return
    const next = result.structuredContent
    if (!next || !recoveryMatches({ taskId: id, ...next }, id)) throw new Error()
    renderResult(next)
    if (videoTask === id && !view && !document.hidden && !next.resumable && attempt < 29) {
      refresh.textContent = '暂停跟踪'
      pollTimer = setTimeout(() => checkVideo(id, attempt + 1), attempt < 3 ? 5000 : 10000)
    }
  } catch (e) {
    if (closed || view || videoTask !== id) return
    state.textContent = e.message === 'not_found' ? '未找到视频任务，请返回原项目和原对话。' : '暂时无法查询，请用原任务编号查看进度。'
    fallback.hidden = !capabilities?.serverTools
    fallback.textContent = '在浏览器打开素材库'
  }
  finally { refresh.disabled = false }
}
function renderResult(result) {
  clearTimeout(timer)
  stopPolling()
  received = true
  view = result?.view
  refresh.hidden = restore.hidden = reconnect.hidden = fallback.hidden = true
  videoTask = undefined
  if (card) {
    const kind = mediaType(result) || original?.kind
    if (kind && result?.taskId) original = { id: result.taskId, kind, scope: result.recoveryScope }
    const list = result?.assets || result?.images || result?.results
    const galleryId = result?.galleryId || (list?.length === 1 && list[0]?.galleryId)
    savedImage = galleryId ? 'gallery:' + galleryId : undefined
    document.querySelector('#title').textContent = kind === 'video' ? '视频任务' : kind === 'image' ? '图片任务' : '生成结果'
    fallback.textContent = '在浏览器打开素材库'
  }
  if (view) {
    state.textContent = card ? '正在加载生成结果…' : '正在连接本机工作台…'
    launch()
  } else if (card) {
    videoTask = original?.kind === 'video' && result?.canRefresh !== false && result?.videoStatus ? result.taskId : undefined
    const message = result?.videoStatus || result?.message ||
      (result?.tasks?.length === 0 ? '当前项目或对话暂无图片任务。' : '未获取到预览，请在原项目的素材库查看作品。')
    state.textContent = message + (result?.errorCode && result.taskId ? ' 任务编号 ' + result.taskId : '')
    refresh.hidden = !videoTask || !capabilities?.serverTools
    if (!videoTask && capabilities?.serverTools) {
      fallback.hidden = false
      if (original?.id && !result?.errorCode && ['completed', 'partial'].includes(result?.status)) {
        restore.hidden = !savedImage
        reconnect.hidden = false
        reconnect.textContent = original.kind === 'video' ? '重新查看视频' : '重新查看图片'
      }
    }
    resize(videoTask ? 168 : 220)
  } else fail()
}
function launch() {
  if (!ready || !view || frame || closed) return
  if (!capabilities.serverTools || !view.id) return fail()
  frame = document.createElement('iframe')
  frame.title = card ? '生成结果' : '图像工作台'
  frame.referrerPolicy = 'no-referrer'
  // The enclosing client can still disallow fullscreen.
  frame.allowFullscreen = true
  frame.src = originUrl + '/panel'
  frame.hidden = true
  document.body.appendChild(frame)
  timer = setTimeout(fail, 15000)
}
function relay(kind, data) {
  frame?.contentWindow?.postMessage({ kind, ...data }, originUrl)
}
async function receive(data) {
  if (!frame?.isConnected) return
  if (data.kind === 'failed') return fail()
  if (data.kind === 'pair' && !pairing && typeof data.challenge === 'string') {
    const pairingView = view
    pairing = true
    try {
      await tool('connect_workbench_view', { challenge: data.challenge, view: pairingView.id })
      if (closed || pairingView !== view || !frame?.isConnected) return
      verified = true
      relay('paired', { challenge: data.challenge })
    } catch {
      if (pairingView !== view) return
      if (!card) retriedPanel = true
      fail()
    }
  } else if (!verified) return
  else if (data.kind === 'loaded') {
    retriedPanel = false
    clearTimeout(timer)
    main.hidden = true
    frame.hidden = false
    resize(card ? 294 : 720)
    if (card) relay('visible', {})
  } else if (card && data.kind === 'height' && Number.isFinite(data.height)) {
    resize(Math.max(140, Math.min(900, Math.ceil(data.height))))
  } else if (card && data.kind === 'media-draft' && typeof data.text === 'string' && data.text.length <= 36000) {
    if (!capabilities.message?.text || !capabilities.experimental?.['qoder/message']) return relay('copy-draft', {})
    try {
      const reply = await request('ui/message', { role: 'user', content: [{ type: 'text', text: data.text }],
        _meta: { 'qoder/message': { send: false } } })
      relay(reply?.isError ? 'copy-draft' : 'draft-filled', {})
    } catch { relay('copy-draft', {}) }
  } else if (!card && data.kind === 'selection' && selectionHints) {
    const ids = Array.isArray(data.ids) ? data.ids.filter(id => typeof id === 'string' && /^[a-zA-Z0-9_:-]{1,100}$/.test(id)).slice(0,16) : []
    const content = ids.length ? [{ type: 'text', text: 'dsh-image-gen 画布选区 ID ' + JSON.stringify(ids) + '。使用 canvas_state 核实当前选区。' }] : []
    await request('ui/update-model-context', { content }).catch(() => {})
  } else if (!card && data.kind === 'draft' && capabilities.message?.text && capabilities.experimental?.['qoder/message']) {
    // Never auto-send a user message. Only hosts with an explicit draft API.
    try {
      const reply = await request('ui/message', { role:'user', content:[{ type:'text', text:'请读取 dsh-image-gen 工作台草稿，先给我看创作方案。' }], _meta:{'qoder/message':{send:false}} })
      if (!reply?.isError) relay('draft-filled', {})
    } catch {}
  }
}
window.addEventListener('message', event => {
  const m = event.data
  if (closed || !m || typeof m !== 'object') return
  if (frame && event.source === frame.contentWindow && event.origin === originUrl) return void receive(m)
  if (event.source !== parent || m.jsonrpc !== '2.0' || (pinnedOrigin && pinnedOrigin !== event.origin)) return
  if (!m.method && pending.has(m.id)) {
    pinnedOrigin = event.origin
    const task = pending.get(m.id)
    pending.delete(m.id)
    clearTimeout(task.timeout)
    if (m.error) task.reject(new Error())
    else task.resolve(m.result)
  }
  if (m.method === 'ui/notifications/tool-result') {
    const next = m.params?.structuredContent
    if (!view) renderResult(card && !next && m.params?.isError ? { message: oldError(m.params) } : next)
    else if (!card && typeof next?.view?.id === 'string' && next.view.id && next.view.id !== view.id) {
      // Hosts can reuse the same panel for a later open_workbench call.
      // A new view must pair again, even if it displays the same tab.
      relay('close', {})
      frame?.remove()
      frame = undefined
      pairing = verified = false
      reconnect.hidden = fallback.hidden = true
      main.hidden = false
      renderResult(next)
    }
  }
  if (m.method === 'ui/notifications/tool-cancelled' && !view) {
    received = true
    clearTimeout(timer)
    stopPolling()
    videoTask = undefined
    original = undefined
    refresh.hidden = fallback.hidden = restore.hidden = reconnect.hidden = true
    state.textContent = '操作已取消。'
    resize(128)
  }
  if (m.method === 'ui/resource-teardown') {
    relay('close', {})
    closed = true
    clearTimeout(timer)
    stopPolling()
    for (const task of pending.values()) { clearTimeout(task.timeout); task.reject(new Error()) }
    pending.clear()
    send({ id: m.id, result: {} })
  }
})
if (window === parent) fail()
else request('ui/initialize', {
  protocolVersion:'2026-01-26', appInfo:{ name:'dsh-image-gen-agent', version:'__VERSION__' },
  appCapabilities:{ availableDisplayModes: card ? ['inline'] : ['inline','fullscreen'] },
}).then(res => {
  capabilities = res.hostCapabilities
  if (!capabilities?.serverTools) return fail()
  // WorkBuddy appends each context update to the draft instead of replacing
  // the previous one. canvas_state still reports the live selection.
  selectionHints = !!capabilities.updateModelContext?.text && !res.hostContext?.workbuddy
  ready = true
  send({ method:'ui/notifications/initialized', params:{} })
  if (!received && !card) timer = setTimeout(fail, 15000)
  if (videoTask) refresh.hidden = false
  launch()
}).catch(fail)
