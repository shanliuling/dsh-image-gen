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
async function app(card, hostCapabilities = { serverTools: {} }) {
  const sent = [], relayed = [], handlers = {}
  const elements = { main: {}, '#state': {}, '#title': {}, '#fallback': { hidden: true }, '#refresh': { hidden: true } }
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
    window, document, parent, clearTimeout, setTimeout: (fn, ms) => setTimeout(fn, ms).unref(),
  })
  assert.equal(sent[0].method, 'ui/initialize')
  reply({ hostCapabilities })
  await tick()
  return { sent, relayed, frame, host, panel, result, reply, state: elements['#state'],
    refresh: elements['#refresh'], fallback: elements['#fallback'] }
}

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
