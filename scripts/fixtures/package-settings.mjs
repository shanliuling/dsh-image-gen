/** Real profile/editor/settings integration; UI handlers run without external image APIs. */
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire, registerHooks } from 'node:module'
import React from 'react'
import { act, create } from 'react-test-renderer'
import { boot, initProfile, readProfilePatches } from '@deepseek-ai/dsh-app-boot'
import ConfigEditor from '@deepseek-ai/dsh-config-editor'
import Settings from '@deepseek-ai/dsh-settings'

const home = dirname(fileURLToPath(import.meta.url))
const version = process.argv[2]
const legacy = version === '3.18.2'
const pluginURL = import.meta.resolve('dsh-image-gen')
if (legacy) {
  // Simulate a profile resolving an older schemastery copy. The actual
  // published 3.18.2 is loaded only by the installed plugin; the host stays 0.2.
  registerHooks({ resolve(specifier, context, nextResolve) {
    if (specifier === '@deepseek-ai/schemastery' && context.parentURL === pluginURL) {
      return nextResolve('schemastery-legacy', context)
    }
    return nextResolve(specifier, context)
  } })
}
const plugin = await import('dsh-image-gen')
const profileDir = join(home, `profile-${version}`)
initProfile(profileDir, ['test-settings-bundle'])
const bundle = join(profileDir, 'node_modules', 'test-settings-bundle')
await mkdir(bundle, { recursive: true })
await writeFile(join(bundle, 'package.json'), JSON.stringify({ name: 'test-settings-bundle', version: '1.0.0', dsh: { bundle: { patch: 'cordis.patch.yml' } } }))
await writeFile(join(bundle, 'cordis.patch.yml'), JSON.stringify([{ insert: [
  { id: 'config-editor', name: 'cordis:editor' },
  { id: 'settings', name: 'cordis:settings' },
  { id: 'image-gen', name: 'cordis:image', config: { provider: 'google', openaiCompatBaseURL: 'https://saved.example/v1', saveToWorkspace: false } },
] }]))
await writeFile(join(profileDir, 'cordis.yml'), '[]\n')
const profile = {
  name: 'test', startedBundles: ['test-settings-bundle'], dir: profileDir,
  patchPath: join(profileDir, 'cordis.patch.yml'), installAnchor: join(home, 'package.json'),
  cwd: home, home, overlays: [], telemetryDisabledEnv: undefined,
}
let routes
async function start() {
  routes = new Map()
  return boot('test', join(profileDir, 'cordis.yml'), readProfilePatches('test', profile), ctx => {
    ctx.provide('profileContext', profile)
    ctx.provide('appReady', { onReady: listener => { listener(); return () => {} } })
    // Only image API dependencies are inert. The Loader, ConfigEditor and
    // Settings services, schema resolution, disk writes and restart are real.
    ctx.provide('tools', { register: () => () => {} })
    ctx.provide('credentials', { resolve: async () => undefined })
    ctx.provide('attachments', { imageLimits: { maxImageBytes: 10_000_000, mediaTypes: ['image/png'] } })
    ctx.provide('webServer', { register: route => { routes.set(route.path, route); return () => routes.delete(route.path) } })
    Object.assign(ctx.loader.builtins, { editor: ConfigEditor, settings: Settings, image: plugin })
  })
}

const require = createRequire(import.meta.url)
const source = await readFile(join(dirname(fileURLToPath(pluginURL)), 'client.js'), 'utf8')
let client
const browser = new EventTarget()
browser.__ModuleLoader__ = { load: ({ factory }) => { client = factory(require) } }
new Function('window', source)(browser)
assert.equal(typeof client.ImageGenerationSettingsCard, 'function', 'The installed browser bundle must export the settings card')

function text(node) {
  if (Array.isArray(node)) return node.map(text).join('')
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  return typeof node === 'object' ? text(node.children) : String(node)
}
async function waitFor(check) {
  const deadline = Date.now() + 10_000
  while (!check()) {
    assert.ok(Date.now() < deadline, 'The actual card save handler did not settle')
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
  }
}
function health() {
  let result
  const route = routes.get('/plugins/dsh-image-gen/settings-health')
  assert.ok(route, 'The installed plugin must register diagnostics')
  route.handler({ method: 'GET' }, { setHeader() {}, end: body => { result = JSON.parse(body) } })
  return result
}
// Exercise real effects and hooks. Only the browser transport is replaced:
// the health response comes from the installed plugin's actual HTTP handler.
globalThis.fetch = async (url, options) => {
  const path = new URL(url, 'http://profile.invalid').pathname
  if (path === '/plugins/dsh-image-gen/subscription-status') {
    return new Response(JSON.stringify({ statuses: {} }))
  }
  assert.equal(path, '/plugins/dsh-image-gen/settings-health', 'The test must not call any image or login API')
  assert.equal(options?.method ?? 'GET', 'GET')
  return new Response(JSON.stringify(health()))
}
const renderers = new Set()
async function card(ctx, provider = 'openai-compat') {
  let writes = 0
  const read = () => {
    const section = ctx.settings.describe().find(row => row.ns === 'image-gen')
    return { value: section?.value, writable: true, status: section ? 'ready' : 'unavailable', mode: 'host' }
  }
  let snapshot = read()
  const listeners = new Set()
  const props = {
    scope: {
      getSnapshot: () => snapshot,
      subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener) },
      set: async (field, value) => {
        writes++
        await ctx.settings.mutate('image-gen', [{ op: 'set', path: [field], value }])
        snapshot = read()
        for (const listener of listeners) listener()
        return true
      },
    },
    credentials: {
      describe: async keys => ({ ok: true, value: Object.fromEntries(keys.map(key => [key, { configured: key === 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY' }])) }),
      set: async () => { throw new Error('This test must not save credentials') },
    },
    credentialsAvailable: () => true,
    locale: { getSnapshot: () => ({ active: 'en' }) },
  }
  let renderer
  await act(async () => { renderer = create(React.createElement(client.ImageGenerationSettingsCard, props)) })
  renderers.add(renderer)
  // The card renders open on the plugin's own page now, so only the provider
  // row still needs a click to expand.
  const rows = () => renderer.root.findAll(node => node.type === 'div' && node.props.className?.startsWith('dsh-ig-provider-row'))
  const providerLabels = { 'openai-compat': 'OpenAI Compatible', google: 'Google Gemini' }
  const row = () => rows().find(node => text(node.findByProps({ className: 'dsh-ig-provider-name' })) === providerLabels[provider])
  // Only the relay has a credential in this profile. Use the real filter to
  // reach an unconfigured Google row without changing the credential fixture.
  if (provider === 'google') {
    assert.equal(row(), undefined, 'Configured should hide Google without a key')
    const all = renderer.root.findByProps({ className: 'dsh-ig-channel-filter' })
      .findAllByType('button').find(node => /^All \d+$/.test(text(node)))
    assert.ok(all, 'The image channel filter must offer All')
    await act(async () => { all.props.onClick() })
  }
  const targetRow = row()
  assert.ok(targetRow, `Missing ${provider}; rendered rows: ${JSON.stringify(rows().map(node => text(node.findByProps({ className: 'dsh-ig-provider-name' }))))}`)
  await act(async () => { targetRow.findByProps({ className: 'dsh-ig-provider-head' }).props.onClick() })
  const advanced = () => row().findByProps({ 'data-provider-advanced-disclosure': '' })
  await act(async () => { advanced().props.onClick() })
  const input = type => row().findAllByType('input').find(element => element.props.type === type)
  const field = label => row().findAllByType('label').find(element => text(element).trimStart().startsWith(label)).findByType('input')
  const save = async () => { await act(async () => { row().findByType('form').props.onSubmit({ preventDefault() {} }) }) }
  const type = async (kind, value) => { await act(async () => { input(kind).props.onChange({ target: { value } }) }) }
  const close = async () => { await act(async () => { renderer.unmount() }); renderers.delete(renderer) }
  const proxyRow = provider => renderer.root.findByProps({ 'data-provider-proxy': provider })
  const proxySaved = provider => text(proxyRow(provider)).includes('Proxy settings saved') && !proxyMode(provider).props.disabled
  const proxyMode = provider => proxyRow(provider).findByType('select')
  const proxyUrl = provider => proxyRow(provider).findByType('input')
  const changeProxyMode = async (provider, value) => { await act(async () => { proxyMode(provider).props.onChange({ target: { value } }) }) }
  const changeProxyUrl = async (provider, value) => { await act(async () => { proxyUrl(provider).props.onChange({ target: { value } }) }) }
  const proxyDisclosure = () => renderer.root.findByProps({ 'data-advanced-disclosure': '' })
  const toggleProxy = async () => { await act(async () => { proxyDisclosure().props.onClick() }) }
  const proxyFilter = filter => renderer.root.findByProps({ 'data-proxy-filter': filter })
  const selectProxyFilter = async filter => { await act(async () => { proxyFilter(filter).props.onChange() }) }
  const proxyProviders = () => renderer.root.findAll(node => node.type === 'form' && node.props['data-provider-proxy'] !== undefined).map(node => node.props['data-provider-proxy'])
  const saveProxy = async provider => { await act(async () => { proxyRow(provider).props.onSubmit({ preventDefault() {} }) }) }
  const showVideo = async () => {
    await act(async () => { renderer.root.findAllByProps({ role: 'tab' }).find(node => text(node) === 'Video generation').props.onClick() })
    const all = renderer.root.findByProps({ className: 'dsh-ig-channel-filter' }).findAllByType('button').find(node => /^All \d+$/.test(text(node)))
    await act(async () => { all.props.onClick() })
    return group => renderer.root.findByProps({ 'data-channel-group': group }).findAllByProps({ className: 'dsh-ig-provider-row' })
  }
  return { render: () => renderer.toJSON(), row, input, field, save, type, close, showVideo, writes: () => writes, proxyMode, proxyUrl, changeProxyMode, changeProxyUrl, saveProxy, proxySaved, proxyDisclosure, toggleProxy, proxyFilter, selectProxyFilter, proxyProviders }
}

let ctx
try {
  ctx = await start()
  assert.deepEqual(health(), { settings: 'live', liveSchema: !legacy })
  const form = await card(ctx)
  if (legacy) {
    assert.ok(text(form.render()).includes('3.18.4'), 'The missing capability must have an actionable UI diagnostic')
    assert.equal(form.input('url').props.disabled, true)
    await form.save()
    await waitFor(() => text(form.row()).includes('3.18.4'))
    assert.equal(form.writes(), 0, 'An incompatible card must not attempt settings or credential writes')
    await assert.rejects(ctx.settings.mutate('image-gen', [{ op: 'set', path: ['provider'], value: 'openai' }]), /no volatile fields/)
    console.log('PASS: installed bundle + published schemastery 3.18.2 reports incompatibility and blocks writes')
  } else {
    assert.equal(form.input('url').props.disabled, false)
    await form.type('url', 'https://saved.example/v1')
    await act(async () => { form.field('Default model').props.onChange({ target: { value: 'test-image-model' } }) })
    await act(async () => { form.field('Editing model').props.onChange({ target: { value: 'Qwen/Qwen-Image-Edit-2509' } }) })
    await act(async () => { form.field('This channel supports animated GIF output').props.onChange({ target: { checked: true } }) })
    const editFormat = form.row().findAllByType('select').find(element => element.findAllByType('option').some(option => option.props.value === 'siliconflowJson'))
    await act(async () => { editFormat.props.onChange({ target: { value: 'siliconflowJson' } }) })
    await form.save()
    await waitFor(() => text(form.row()).includes('Saved'))
    assert.ok(form.writes() > 0)
    assert.ok((await readFile(profile.patchPath, 'utf8')).includes('https://saved.example/v1'))
    assert.equal(ctx.settings.describe().find(row => row.ns === 'image-gen').value.openaiCompatEditModel, 'Qwen/Qwen-Image-Edit-2509')
    assert.equal(ctx.settings.describe().find(row => row.ns === 'image-gen').value.openaiCompatEditFormat, 'siliconflowJson')
    const proxySettings = () => ctx.settings.describe().find(row => row.ns === 'image-gen').value.providerProxies
    assert.equal(form.proxyDisclosure().props['aria-expanded'], false)
    assert.deepEqual(form.proxyProviders(), [])
    await form.toggleProxy()
    assert.equal(form.proxyDisclosure().props['aria-expanded'], true)
    assert.equal(form.proxyFilter('configured').props.checked, true)
    assert.deepEqual(form.proxyProviders(), ['openai-compat'])
    await form.selectProxyFilter('unconfigured')
    assert.ok(form.proxyProviders().includes('comfyui'))
    assert.ok(!form.proxyProviders().includes('openai-compat'))
    assert.ok(!form.proxyProviders().includes('chatgpt-sub'), 'Unknown subscription status is not the same as unconfigured')
    await form.selectProxyFilter('all')
    assert.equal(form.proxyProviders().length, 12)
    assert.equal(form.proxyMode('openai-compat').props.value, 'inherit')
    await form.changeProxyMode('openai-compat', 'proxy')
    await form.changeProxyUrl('openai-compat', 'http://user:pass@127.0.0.1:7890')
    const priorWrites = form.writes()
    await form.saveProxy('openai-compat')
    assert.equal(form.writes(), priorWrites, 'Proxy URLs with credentials must never be submitted to the host')
    await form.changeProxyUrl('openai-compat', 'http://127.0.0.1:7890')
    await form.saveProxy('openai-compat')
    // The host snapshot can update before the save handler re-enables controls.
    await waitFor(() => form.proxySaved('openai-compat'))
    assert.equal(proxySettings()?.['openai-compat']?.url, 'http://127.0.0.1:7890')
    await form.changeProxyMode('comfyui', 'direct')
    await form.saveProxy('comfyui')
    await waitFor(() => form.proxySaved('comfyui'))
    assert.equal(proxySettings()?.comfyui?.mode, 'direct')
    assert.equal(proxySettings()['openai-compat'].mode, 'proxy', 'Saving ComfyUI must not reset the relay')
    await form.close()
    const refreshed = await card(ctx)
    assert.equal(refreshed.input('url').props.value, 'https://saved.example/v1')
    assert.equal(refreshed.field('Default model').props.value, 'test-image-model')
    assert.equal(refreshed.field('Editing model').props.value, 'Qwen/Qwen-Image-Edit-2509')
    const videoRows = await refreshed.showVideo()
    const relay = () => videoRows('compat')[1]
    const local = () => videoRows('local')[0]
    await act(async () => { videoRows('compat')[0].findByProps({ 'aria-label': 'Add OpenAI-compatible channel' }).props.onClick() })
    const videoField = label => relay().findAllByType('label').find(node => text(node).startsWith(label)).findByType('input')
    await act(async () => {
      videoField('Channel name').props.onChange({ target: { value: 'Video relay' } })
      relay().findByProps({ type: 'url' }).props.onChange({ target: { value: 'https://video.example/v1' } })
      videoField('Video model').props.onChange({ target: { value: 'test-video' } })
    })
    await act(async () => { relay().findByType('form').props.onSubmit({ preventDefault() {} }) })
    await waitFor(() => text(relay()).includes('Saved'))
    await act(async () => { local().findByProps({ className: 'dsh-ig-provider-head' }).props.onClick() })
    const json = '{"1":{"class_type":"CLIPTextEncode","inputs":{"text":"{{prompt}}"}},"2":{"class_type":"SaveVideo","inputs":{}}}'
    await act(async () => {
      local().findByProps({ type: 'file' }).props.onChange({ target: { files: [{ name: 'clip.json', size: json.length, text: async () => json }] } })
    })
    const workflowSelect = local().findByType('select')
    const selected = workflowSelect.findAllByType('option').find(option => option.props.value === workflowSelect.props.value)
    assert.equal(text(selected), 'clip.json')
    await act(async () => { local().findByType('form').props.onSubmit({ preventDefault() {} }) })
    await waitFor(() => text(local()).includes('Saved'))
    await refreshed.close()
    const google = await card(ctx, 'google')
    await act(async () => { google.row().findByType('select').props.onChange({ target: { value: 'native' } }) })
    await google.type('url', 'https://native.example/v1beta')
    await google.save()
    await waitFor(() => text(google.row()).includes('Saved'))
    assert.equal(ctx.settings.describe().find(row => row.ns === 'image-gen').value.googleNative, true)
    await google.close()
    await ctx.fiber.dispose()
    ctx = await start()
    const restarted = await card(ctx)
    await restarted.toggleProxy()
    assert.deepEqual(restarted.proxyProviders(), ['openai-compat'])
    await restarted.selectProxyFilter('all')
    assert.equal(restarted.proxyMode('comfyui').props.value, 'direct')
    assert.equal(restarted.proxyMode('openai-compat').props.value, 'proxy')
    assert.equal(restarted.proxyUrl('openai-compat').props.value, 'http://127.0.0.1:7890')
    console.log('PASS: provider proxy settings validate, save independently, and persist across host restart')
    assert.equal(restarted.input('url').props.value, 'https://saved.example/v1')
    assert.equal(restarted.field('This channel supports animated GIF output').props.checked, true)
    assert.equal(restarted.field('Default model').props.value, 'test-image-model')
    assert.equal(restarted.field('Editing model').props.value, 'Qwen/Qwen-Image-Edit-2509')
    assert.equal(ctx.settings.describe().find(row => row.ns === 'image-gen').value.openaiCompatEditFormat, 'siliconflowJson')
    console.log('PASS: separate editing model and SiliconFlow format persist through installed UI, real DSH settings, a fresh form, and host restart')
    const persistedRows = await restarted.showVideo()
    const persistedRelay = persistedRows('compat')[1]
    assert.ok(text(persistedRelay).includes('Video relay'))
    await act(async () => { persistedRelay.findByProps({ className: 'dsh-ig-provider-head' }).props.onClick() })
    assert.equal(persistedRelay.findByProps({ type: 'url' }).props.value, 'https://video.example/v1')
    const settings = ctx.settings.describe().find(row => row.ns === 'image-gen').value
    assert.ok(Object.values(settings.videoChannels).some(entry => entry.model === 'test-video'))
    assert.equal(settings.videoChannels.comfyui.model, 'clip.json')
    assert.equal(settings.videoChannels.comfyui.workflows[0].json, json)
    assert.equal(settings.comfyuiWorkflows?.length ?? 0, 0)
    assert.equal(settings.openaiCompatChannels?.length ?? 0, 0)
    console.log('PASS: independent video relay and ComfyUI workflow persist across host restart')
    await restarted.close()
    const nativeRestarted = await card(ctx, 'google')
    assert.equal(nativeRestarted.row().findByType('select').props.value, 'native')
    assert.equal(nativeRestarted.input('url').props.value, 'https://native.example/v1beta')
    console.log('PASS: native Google protocol persists through the installed card, real DSH settings, and host restart')
    console.log('PASS: installed browser save handler + DSH 0.2 profile/editor persists settings across fresh form and host restart')
  }
} finally {
  for (const renderer of renderers) await act(async () => { renderer.unmount() })
  await ctx?.fiber.dispose()
}
// The browser bundle owns process-irrelevant cache timers. The profile has
// been disposed; finish this isolated test worker without waiting for them.
process.exit(0)
