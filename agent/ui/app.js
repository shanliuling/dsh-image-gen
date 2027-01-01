// Sandboxed MCP App. Only the host may speak JSON-RPC. The embedded page has
// a deliberately narrow bridge, never an arbitrary RPC or tool proxy.
const originUrl = '__LOCAL_ORIGIN__'
const card = __CARD__
const state = document.querySelector('#state')
const main = document.querySelector('main')
const fallback = document.querySelector('#fallback')
const refresh = document.querySelector('#refresh')
const restore = document.querySelector('#restore')
let savedImage, pollTimer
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
async function tool(name, args) {
  const result = await request('tools/call', { name, arguments: args })
  if (result.isError) throw new Error()
  return result
}
function resize(height) {
  send({ method: 'ui/notifications/size-changed', params: { height } })
}
function fail() {
  clearTimeout(timer)
  stopPolling()
  if (closed) return
  frame?.remove()
  verified = false
  refresh.hidden = true
  main.hidden = false
  state.textContent = card ? '预览暂不可用，请从原消息打开生成的文件。' : '客户端无法加载内嵌工作台。可让智能体调用 open_workbench_browser。'
  if (card && savedImage) {
    state.textContent = '预览已失效，可在当前项目的素材库查看原图。'
    restore.hidden = !capabilities?.serverTools
  }
  fallback.hidden = card || !capabilities?.serverTools
  resize(168)
}
restore.onclick = async () => {
  if (!savedImage || closed || restore.hidden || restore.disabled) return
  restore.disabled = true
  try {
    await tool('add_image_to_canvas', { assetId: savedImage })
    state.textContent = '已发送到当前画布。'
    restore.hidden = true
  } catch { state.textContent = '请检查当前对话的画布连接和素材库中的原图。' }
  finally { restore.disabled = false }
}
fallback.onclick = async () => {
  fallback.disabled = true
  try {
    const response = await tool('open_workbench_browser', { tab: view?.tab || 'canvas' })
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
    const result = await tool('video_result', { taskId: id })
    if (closed || view || videoTask !== id) return
    const next = result.structuredContent
    if (!next || (next.taskId && next.taskId !== id)) throw new Error()
    renderResult(next)
    if (videoTask === id && !view && !document.hidden && !next.resumable && attempt < 29) {
      refresh.textContent = '暂停跟踪'
      pollTimer = setTimeout(() => checkVideo(id, attempt + 1), attempt < 3 ? 5000 : 10000)
    }
  } catch { state.textContent = '暂时无法查询，请用原任务编号查看进度。' }
  finally { refresh.disabled = false }
}
function renderResult(result) {
  clearTimeout(timer)
  stopPolling()
  received = true
  view = result?.view
  savedImage = card && result?.galleryId ? 'gallery:' + result.galleryId : undefined
  refresh.hidden = restore.hidden = true
  if (view) {
    state.textContent = card ? '正在加载生成结果…' : '正在连接本机工作台…'
    launch()
  } else if (card) {
    videoTask = result?.canRefresh === false ? undefined : result?.taskId
    document.querySelector('#title').textContent = result?.videoStatus ? '视频任务' : '生成结果'
    state.textContent = result?.videoStatus || '请在工具消息中查看结果。'
    refresh.hidden = !videoTask || !capabilities?.serverTools
    resize(refresh.hidden ? 128 : 168)
  } else fail()
}
function launch() {
  if (!ready || !view || frame || closed) return
  if (!capabilities.serverTools || !view.id) return fail()
  frame = document.createElement('iframe')
  frame.title = card ? '生成结果' : '图像工作台'
  frame.referrerPolicy = 'no-referrer'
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
    } catch { if (pairingView === view) fail() }
  } else if (!verified) return
  else if (data.kind === 'loaded') {
    clearTimeout(timer)
    main.hidden = true
    frame.hidden = false
    resize(card ? 294 : 720)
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
    if (!view) renderResult(next)
    else if (!card && typeof next?.view?.id === 'string' && next.view.id && next.view.id !== view.id) {
      // Hosts can reuse the same panel for a later open_workbench call.
      // A new view must pair again, even if it displays the same tab.
      relay('close', {})
      frame?.remove()
      frame = undefined
      pairing = verified = false
      fallback.hidden = true
      main.hidden = false
      renderResult(next)
    }
  }
  if (m.method === 'ui/notifications/tool-cancelled' && !view) {
    received = true
    clearTimeout(timer)
    stopPolling()
    videoTask = undefined
    refresh.hidden = fallback.hidden = restore.hidden = true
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
