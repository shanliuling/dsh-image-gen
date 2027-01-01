// Optional integration tests. Run from the repository with IMGGEN_TEST_BROWSER=1,
// Playwright available to Node, and optionally IMGGEN_CHROMIUM pointing at the browser.
import assert from 'node:assert/strict'
import { mkdir, readdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'

async function browserHost(t, { client, origin }) {
  const { chromium } = createRequire(import.meta.url)('playwright')
  const browser = await chromium.launch({ executablePath: process.env.IMGGEN_CHROMIUM, headless: true })
  t.after(() => browser.close())
  const context = await browser.newContext({ viewport: { width: 1100, height: 820 }, locale: 'zh-CN' })
  await context.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort())
  const { contents } = await client.readResource({ uri: 'ui://dsh-image-gen/workbench.html' })
  return async result => {
    assert.ok(!result.isError, result.content[0].text)
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    await page.exposeFunction('call', params => {
      assert.equal(params.name, 'connect_workbench_view')
      return client.callTool(params) // A direct page callback can lack chat metadata.
    })
    await page.setContent('<style>body{margin:0}iframe{width:100%;height:100%;border:0}</style><iframe></iframe>')
    await page.evaluate(({ src, result }) => {
      const frame = document.querySelector('iframe')
      const reply = payload => frame.contentWindow.postMessage({ jsonrpc: '2.0', ...payload }, '*')
      addEventListener('message', async event => {
        if (event.source !== frame.contentWindow || !event.data?.method) return
        const { method, id, params } = event.data
        if (method === 'ui/initialize') reply({ id, result: {
          protocolVersion: '2026-01-26', hostCapabilities: { serverTools: {} }, hostContext: {},
        } })
        else if (method === 'ui/notifications/initialized') reply({ method: 'ui/notifications/tool-result', params: result })
        else if (method === 'tools/call') reply({ id, result: await window.call(params) })
      })
      frame.srcdoc = src
    }, { src: contents[0].text, result })
    const work = page.frameLocator('iframe').frameLocator('iframe')
    await work.locator('.ig-hostbar').waitFor()
    return { page, work }
  }
}

export function registerBrowserTests({ panelEnv, relay }) {
  test('browser: live gallery and confirmed same-model regeneration stay on the chosen relay', async t => {
    const env = await panelEnv(t)
    const { cfg, tool, root, origin, work } = env
    const a = await relay(t), b = await relay(t)
    await cfg({
      provider: 'openai-compat', openaiCompatBaseURL: a.baseURL, openaiCompatModel: 'mock',
      openaiCompatChannels: [{ id: 'b', label: 'B', keyRef: 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY_B', baseURL: b.baseURL, model: 'mock',
        sizes: { '1:1': { '1K': '1024x1024', '2K': '2048x2048' } } }],
    }, ['DSH_IMAGE_GEN_OPENAI_COMPAT_KEY', 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY_B'])
    const mount = await browserHost(t, env)
    const { work: ui } = await mount(await tool('open_workbench', { tab: 'gallery' }))
    await ui.locator('.dsh-ig-gallery-empty').waitFor()
    const original = await tool('generate_image', { channel: 'openai-compat:b', prompt: 'original', size: '2048x2048' })
    assert.ok(!original.isError, original.content[0].text)
    const cards = ui.locator('.dsh-ig-gallery-card')
    await cards.first().click()
    await ui.locator('.dsh-ig-lightbox-btn-regenerate').click()
    await ui.locator('.dsh-ig-regenerate-modal-textarea').fill('new version')
    await ui.locator('.dsh-ig-regenerate-modal-box button').last().click()
    await cards.nth(1).waitFor({ state: 'attached' })
    const posts = relay => relay.requests.filter(r => r.method === 'POST')
    assert.equal(posts(a).length, 0)
    assert.deepEqual(posts(b).map(r => JSON.parse(r.body).size), ['2048x2048', '2048x2048'])
    const response = await fetch(origin + work + 'plugins/dsh-image-gen/gallery')
    const { records } = await response.json()
    assert.deepEqual(records.map(item => item.prompt).sort(), ['new version', 'original'])
    assert.ok(records.every(item => item.channel === 'b' && item.savedTo && item.channelRevision))
    // The fixture always returns the same bytes. The content-addressed export
    // may be shared, but the gallery must keep both versions.
    assert.ok((await readdir(join(root, 'image-gen', 'images'))).length)
    await ui.locator('.dsh-ig-lightbox-btn-regenerate').click()
    await ui.locator('.dsh-ig-regenerate-target option').nth(1).waitFor({ state: 'attached' })
    assert.ok(await ui.locator('.dsh-ig-regenerate-target').inputValue())
    await cfg({ openaiCompatChannels: [] })
    await ui.locator('.dsh-ig-regenerate-modal-box button').last().click()
    await ui.getByText(/原渠道已改变/).waitFor()
    assert.deepEqual([posts(a).length, posts(b).length], [0, 2])
  })

  test('browser: two projects on the same origin keep independent favorite lists', async t => {
    const env = await panelEnv(t)
    const { home, client, local, post, attach } = env
    const mount = await browserHost(t, env)
    const pref = await local('storage', { action: 'read' })
    await local('storage', { action: 'write', revision: pref.revision, value: { mode: 'follow', directory: '' } })
    async function project(id) {
      const cwd = join(home, id)
      await mkdir(cwd)
      const result = await client.callTool({ name: 'open_workbench', arguments: { tab: 'gallery' }, _meta: {
        'com.qoder/turnContext': { sessionId: id },
        'com.qoder/chatResourceScope': { kind: 'workspace', workspaceId: id },
        'com.qoder/request-context-v1': { cwd },
      } })
      const base = await attach(result, id)
      const favorites = payload => post(base + 'api/local/favorites', payload)
      const before = await favorites()
      await favorites({ revision: before.revision, value: { inspiration: [id], characters: [id], prompts: [], folders: [] } })
      const { work } = await mount(result)
      return { favorites, work, workspace: await post(base + 'api/local/workspace') }
    }
    const a = await project('Alpha'), b = await project('Beta')
    await wait(1800)
    for (const { favorites, work, workspace } of [a, b]) {
      const stored = await favorites()
      assert.equal(stored.revision, 1)
      assert.deepEqual(stored.value.inspiration, [workspace.title])
      assert.deepEqual(stored.value.characters, [workspace.title])
      const lists = await work.locator('.ig-hostbar').evaluate((_, id) => ['inspiration', 'character'].map(kind =>
        JSON.parse(localStorage.getItem('dsh-ig-' + kind + '-favorites-' + id))), workspace.workspaceId)
      assert.deepEqual(lists, [[workspace.title], [workspace.title]])
    }
  })
}
