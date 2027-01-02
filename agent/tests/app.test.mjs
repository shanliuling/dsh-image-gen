import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'

const cli = process.env.TEST_PACKED_CLI ?? fileURLToPath(new URL('../dist/cli.mjs', import.meta.url))
const script = readFileSync(join(dirname(cli), 'ui', 'app.js'), 'utf8')
const origin = 'http://127.0.0.1:32123'
const tick = () => new Promise(resolve => setImmediate(resolve))

// Simulate the host and the private frame separately. No network or paid calls.
async function app(card, hostCapabilities = { serverTools: {} }, hostContext = {}) {
  const sent = [], relayed = [], handlers = {}
  const elements = { main: {}, '#state': {}, '#title': {}, '#fallback': { hidden: true }, '#refresh': { hidden: true }, '#restore': { hidden: true } }
  const polls = new Map()
  elements['#reconnect'] = { hidden: true }
  const frame = {
    contentWindow: { postMessage(message, target) { assert.equal(target, origin); relayed.push(message) } },
    remove() { this.isConnected = false },
  }
  const parent = { postMessage(message) { sent.push(message) } }
  const window = { addEventListener(name, fn) { handlers[name] = fn } }
  const document = {
    querySelector: selector => elements[selector],
    createElement: () => frame,
    body: { appendChild(child) { child.isConnected = true } },
  }
  const host = data => handlers.message({ source: parent, origin: 'https://host.invalid', data: { jsonrpc: '2.0', ...data } })
  const panel = (data, from = origin) => handlers.message({ source: frame.contentWindow, origin: from, data })
  const result = structuredContent => host({ method: 'ui/notifications/tool-result', params: { structuredContent } })
  const reply = result => host({ id: sent.at(-1).id, result })
  runInNewContext(script.replace('__CARD__', String(card)).replace('__LOCAL_ORIGIN__', origin), {
    window, document, parent,
    clearTimeout: id => { if (!polls.delete(id)) clearTimeout(id) },
    setTimeout(fn, ms) {
      if (ms !== 5000 && ms !== 10000) return setTimeout(fn, ms).unref()
      const id = {}
      polls.set(id, fn)
      return id
    },
  })
  assert.equal(sent[0].method, 'ui/initialize')
  reply({ hostCapabilities, hostContext })
  await tick()
  return { sent, relayed, frame, host, panel, result, reply, state: elements['#state'],
    polls, document, restore: elements['#restore'], refresh: elements['#refresh'], fallback: elements['#fallback'], reconnect: elements['#reconnect'] }
}

test('a reused workbench pairs the new view and ignores a delayed previous handshake', async () => {
  const { result, panel, sent, relayed, host, reply, frame } = await app(false)
  result({ view: { id: 'prior', tab: 'canvas' } })
  panel({ kind: 'pair', challenge: 'early' })
  const previous = sent.at(-1).id
  result({ view: { id: 'current', tab: 'canvas' } })
  panel({ kind: 'pair', challenge: 'latest' })
  assert.equal(sent.at(-1).params.arguments.view, 'current')
  host({ id: previous, result: { content: [] } })
  await tick()
  assert.equal(relayed.some(message => message.kind === 'paired'), false)
  reply({ content: [] })
  await tick()
  assert.equal(relayed.at(-1).challenge, 'latest')
  panel({ kind: 'loaded' })
  assert.equal(frame.hidden, false)
  result({ view: { id: 'current', tab: 'canvas' } })
  assert.equal(frame.hidden, false)
})

test('selection hints do not accumulate in the WorkBuddy composer or affect other hosts', async () => {
  for (const context of [{ workbuddy: { sessionId: 'A' } }, {}]) {
    const { sent, panel, result, reply } = await app(false, { serverTools: {}, updateModelContext: { text: {} } }, context)
    result({ view: { id: 'work', tab: 'canvas' } })
    panel({ kind: 'pair', challenge: 'local' })
    reply({ content: [] })
    await tick()
    panel({ kind: 'loaded' })
    for (const ids of [['img-1'], ['img-2'], ['vid-3'], []]) panel({ kind: 'selection', ids })
    const updates = sent.filter(m => m.method === 'ui/update-model-context')
    assert.equal(updates.length, context.workbuddy ? 0 : 4)
    if (updates.length) assert.equal(updates.at(-1).params.content.length, 0)
  }
})

test('media frames resize after pairing and stage only explicit editable drafts', async () => {
  for (const supported of [false, true]) {
    const { sent, panel, result, reply, relayed } = await app(true, {
      serverTools: {}, message: { text: {} }, experimental: supported ? { 'qoder/message': {} } : {},
    })
    result({ view: { id: 'card' } })
    const draft = { kind: 'media-draft', text: 'edit gallery:123' }
    panel(draft)
    assert.equal(sent.length, 2)
    panel({ kind: 'pair', challenge: 'challenge' })
    reply({ content: [] })
    await tick()
    panel({ kind: 'height', height: 10000 })
    assert.equal(sent.at(-1).params.height, 900)
    panel(draft)
    if (supported) {
      assert.equal(sent.at(-1).method, 'ui/message')
      assert.equal(sent.at(-1).params._meta['qoder/message'].send, false)
      assert.equal(sent.at(-1).params.content[0].text, draft.text)
      reply({})
      await tick()
      assert.equal(relayed.at(-1).kind, 'draft-filled')
    } else {
      assert.equal(relayed.at(-1).kind, 'copy-draft')
      assert.equal(sent.some(m => m.method === 'ui/message'), false)
    }
  }
})

test('video card only checks the existing task and waits for the verified frame', async () => {
  const { sent, relayed, frame, panel, host, result, reply, refresh } = await app(true)
  result({ taskId: 'first', videoStatus: '视频处理中' })
  assert.equal(refresh.hidden, false)
  const pending = refresh.onclick()
  await refresh.onclick()
  assert.equal(sent.at(-1).params.name, 'video_result')
  assert.equal(sent.at(-1).params.arguments.taskId, 'first')
  reply({ structuredContent: { view: { id: 'clip' } } })
  await pending
  assert.equal(refresh.hidden, true)
  panel({ kind: 'loaded' })
  panel({ kind: 'pair', challenge: 'foreign' }, 'https://other.invalid')
  assert.equal(frame.hidden, true)
  panel({ kind: 'pair', challenge: 'local' })
  assert.equal(sent.at(-1).params.arguments.challenge, 'local')
  reply({ content: [] })
  await tick()
  assert.equal(relayed[0].kind, 'paired')
  panel({ kind: 'loaded' })
  assert.equal(frame.hidden, false)
  assert.equal(sent.at(-1).params.height, 294)
  host({ method: 'ui/resource-teardown', id: 10 })
  assert.equal(relayed.at(-1).kind, 'close')
  assert.deepEqual(sent.filter(x => x.method === 'tools/call').map(x => x.params.name), ['video_result', 'connect_workbench_view'])
})

test('one click tracks only the original video, with a pause and a terminal state', async () => {
  const { sent, result, reply, refresh, polls, document } = await app(true)
  const running = { taskId: 'same', videoStatus: '视频处理中', canRefresh: true }
  result(running)
  assert.equal(polls.size, 0)
  async function check() {
    const task = refresh.onclick()
    reply({ structuredContent: running })
    await task
    assert.equal(polls.size, 1)
    assert.equal(refresh.textContent, '暂停跟踪')
  }
  await check()
  refresh.onclick()
  assert.equal(polls.size, 0)
  await check()
  document.hidden = true
  await [...polls.values()][0]()
  assert.equal(polls.size, 0)
  document.hidden = false
  await check()
  const next = [...polls.values()][0]()
  reply({ structuredContent: { taskId: 'same', videoStatus: '任务失败', canRefresh: false } })
  await next
  assert.equal(polls.size, 0)
  assert.equal(refresh.hidden, true)
  assert.deepEqual(sent.filter(x => x.method === 'tools/call').map(x => [x.params.name, x.params.arguments.taskId]),
    Array(4).fill(['video_result', 'same']))
})

test('failed image cards restore only on user action and keep the gallery ID', async () => {
  const { sent, result, panel, reply, restore } = await app(true)
  result({ view: { id: 'temporary' }, galleryId: 'original' })
  panel({ kind: 'failed' })
  assert.equal(restore.hidden, false)
  assert.ok(!sent.some(x => x.method === 'tools/call'))
  const task = restore.onclick()
  await restore.onclick()
  assert.equal(sent.at(-1).params.name, 'add_image_to_canvas')
  assert.equal(sent.at(-1).params.arguments.assetId, 'gallery:original')
  reply({ content: [] })
  await task
  assert.equal(restore.hidden, true)
  assert.equal(sent.filter(x => x.method === 'tools/call').length, 1)
})

test('expired cards reopen only their original task, re-pair and tolerate old result shapes', async () => {
  for (const [name, fields] of [
    ['image_result', { assets: [{ galleryId: 'still' }] }],
    ['image_result', { images: [{ galleryId: 'one' }, { galleryId: 'two' }] }],
    ['video_result', { asset: { id: 'clip' } }],
    ['video_result', { mediaKind: 'video', recoveryScope: 'original' }],
  ]) {
    const { panel, result, reconnect, restore, fallback, sent, reply, frame } = await app(true)
    result({ ...fields, view: { id: 'old' }, taskId: 'original' })
    panel({ kind: 'failed' })
    assert.equal(reconnect.hidden, false)
    assert.equal(fallback.hidden, false)
    assert.equal(restore.hidden, !fields.assets)
    assert.equal(sent.filter(m => m.method === 'tools/call').length, 0)
    const check = reconnect.onclick()
    await reconnect.onclick()
    assert.equal(sent.at(-1).params.name, name)
    assert.equal(sent.at(-1).params.arguments.taskId, 'original')
    reply({ structuredContent: { ...fields, taskId: 'original', view: { id: 'new' } } })
    await check
    panel({ kind: 'loaded' })
    assert.equal(frame.hidden, true)
    panel({ kind: 'pair', challenge: 'new-challenge' })
    assert.equal(sent.at(-1).params.arguments.view, 'new')
    reply({ content: [] })
    await tick()
    panel({ kind: 'loaded' })
    assert.equal(frame.hidden, false)
    assert.deepEqual(sent.filter(m => m.method === 'tools/call').map(m => m.params.name), [name, 'connect_workbench_view'])
  }
})

test('a mismatched recovery keeps the safe gallery fallback and never attaches another result', async () => {
  const { panel, result, sent, reply, reconnect, fallback, frame } = await app(true)
  result({ view: { id: 'old' }, taskId: 'a', mediaKind: 'image', recoveryScope: 'first' })
  panel({ kind: 'failed' })
  for (const [taskId, recoveryScope] of [['a', 'other'], ['b', 'first']]) {
    const task = reconnect.onclick()
    assert.equal(sent.at(-1).params._meta['dsh-image-gen/recovery'], 'first')
    reply({ structuredContent: { view: { id: 'unrelated' }, taskId, recoveryScope } })
    await task
    assert.equal(frame.isConnected, false)
    assert.equal(fallback.hidden, false)
  }
  const launch = fallback.onclick()
  assert.equal(sent.at(-1).params.name, 'open_workbench_browser')
  assert.equal(sent.at(-1).params.arguments.tab, 'gallery')
  reply({ content: [{ type: 'text', text: '{"opened":true}' }] })
  await launch
})

test('old unstructured errors do not render raw provider responses or start polling', async () => {
  const { host, state, refresh, polls } = await app(true)
  host({ method: 'ui/notifications/tool-result', params: { isError: true, content: [{ type: 'text', text: 'HTTP 429 private' }] } })
  assert.match(state.textContent, /限额|限流/)
  assert.doesNotMatch(state.textContent, /private/)
  assert.equal(refresh.hidden, true)
  assert.equal(polls.size, 0)
})

test('failed embeds offer an explicit browser fallback for the requested tab', async () => {
  const { sent, panel, result, reply, fallback, state } = await app(false)
  result({ view: { id: 'work', tab: 'inspiration' } })
  panel({ kind: 'failed' })
  assert.equal(fallback.hidden, false)
  assert.ok(!sent.some(x => x.method === 'tools/call'))
  const launch = fallback.onclick()
  assert.equal(sent.at(-1).params.name, 'open_workbench_browser')
  assert.equal(sent.at(-1).params.arguments.tab, 'inspiration')
  reply({ content: [{ type: 'text', text: '{"opened":false}' }] })
  await launch
  assert.match(state.textContent, /未能启动/)
  const limited = await app(false, {})
  assert.equal(limited.fallback.hidden, true)
  assert.match(limited.state.textContent, /open_workbench_browser/)
})

test('an expired workbench view can be reopened on its original tab without repeating the invalid handshake', async () => {
  const { sent, panel, result, reply, reconnect, frame } = await app(false)
  result({ view: { id: 'stale', tab: 'favorites' } })
  panel({ kind: 'pair', challenge: 'first' })
  reply({ isError: true })
  await tick()
  const retry = reconnect.onclick()
  assert.equal(sent.at(-1).params.name, 'open_workbench')
  assert.equal(sent.at(-1).params.arguments.tab, 'favorites')
  reply({ structuredContent: { view: { id: 'replacement', tab: 'favorites' } } })
  await retry
  panel({ kind: 'pair', challenge: 'new' })
  assert.equal(sent.at(-1).params.arguments.view, 'replacement')
  reply({ content: [] })
  await tick()
  panel({ kind: 'loaded' })
  assert.equal(frame.hidden, false)
})

test('expired settings reopen with the dedicated settings tool', async () => {
  const { sent, panel, result, reply, reconnect } = await app(false)
  result({ view: { id: 'stale', tab: 'settings' } })
  panel({ kind: 'pair', challenge: 'first' })
  reply({ isError: true })
  await tick()
  const retry = reconnect.onclick()
  assert.equal(sent.at(-1).params.name, 'open_settings')
  assert.equal(sent.at(-1).params.arguments.tab, undefined)
  reply({ structuredContent: { view: { id: 'replacement', tab: 'settings' } } })
  await retry
  panel({ kind: 'pair', challenge: 'new' })
  assert.equal(sent.at(-1).params.arguments.view, 'replacement')
  reply({ content: [] })
  await tick()
})

test('reconnecting the workbench requests only a fresh handshake, never a generation', async () => {
  const { sent, panel, result, reply, reconnect, frame } = await app(false)
  result({ view: { id: 'work', tab: 'gallery' } })
  panel({ kind: 'failed' })
  assert.equal(reconnect.hidden, false)
  reconnect.onclick()
  assert.equal(reconnect.hidden, true)
  panel({ kind: 'pair', challenge: 'again' })
  assert.deepEqual(sent.filter(x => x.method === 'tools/call').map(x => x.params.name), ['connect_workbench_view'])
  reply({ content: [] })
  await tick()
  panel({ kind: 'loaded' })
  assert.equal(frame.hidden, false)
})
