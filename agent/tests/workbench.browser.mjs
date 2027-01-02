// Optional integration tests. Run from the repository with IMGGEN_TEST_BROWSER=1,
// Playwright available to Node, and optionally IMGGEN_CHROMIUM pointing at the browser.
import assert from 'node:assert/strict'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'

async function browserHost(t, { client, origin }, card = false) {
  const { chromium } = createRequire(import.meta.url)('playwright')
  const browser = await chromium.launch({ executablePath: process.env.IMGGEN_CHROMIUM, headless: true })
  t.after(() => browser.close())
  const context = await browser.newContext({ viewport: { width: 1100, height: 820 }, locale: 'zh-CN' })
  // Use an actual local origin for the desktop simulator. An opaque page or a
  // synthetic navigation may be treated as a public site by Chromium.
  const host = createServer((_req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html>'))
  await new Promise(resolve => host.listen(0, '127.0.0.1', resolve))
  t.after(() => host.close())
  const hostUrl = 'http://127.0.0.1:' + host.address().port + '/'
  await context.route('**/*', route => {
    const url = route.request().url()
    return url === hostUrl || url.startsWith(origin + '/') ? route.continue() : route.abort()
  })
  const { contents } = await client.readResource({ uri: card ? 'ui://dsh-image-gen/media.html' : 'ui://dsh-image-gen/workbench.html' })
  return async (result, expired = false) => {
    assert.ok(!result.isError, result.content[0].text)
    const page = await context.newPage()
    page.on('pageerror', e => t.diagnostic(e.message))
    page.setDefaultTimeout(15000)
    await page.goto(hostUrl)
    await page.exposeFunction('call', params => {
      if (expired && ['image_result', 'video_result'].includes(params.name)) {
        assert.equal(params.arguments.taskId, result.structuredContent.taskId)
        assert.equal(params._meta['dsh-image-gen/replay'], true)
        return client.callTool({ ...params, _meta: { ...params._meta, 'com.qoder/turnContext': { sessionId: 'A' } } })
      }
      assert.equal(params.name, 'connect_workbench_view')
      return client.callTool(params) // A direct page callback can lack chat metadata.
    })
    await page.setContent('<style>body{margin:0}iframe{width:100%;height:100%;border:0}</style><iframe></iframe>')
    if (expired) {
      result = structuredClone(result)
      result.structuredContent.view.id = randomUUID()
    }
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
        else if (method === 'ui/notifications/size-changed') frame.style.height = params.height + 'px'
      })
      frame.srcdoc = src
    }, { src: contents[0].text, result })
    const work = page.frameLocator('iframe').frameLocator('iframe')
    if (expired) await page.frameLocator('iframe').getByRole('button', { name: /重新查看(图片|视频)/ }).click()
    await work.locator(card ? '.ig-card-footer' : '.ig-hostbar').waitFor()
    return { page, work }
  }
}

// Intercept only the OS launch, never open a browser on the user's desktop.
async function verifyBrowserFallback(page, container, id) {
  const notice = container.locator('[data-download-notice]')
  await notice.getByText(/无法确认/).waitFor()
  let payload
  await page.route('**/api/panel/media', async route => {
    payload = route.request().postDataJSON().payload
    await route.fulfill({ json: { opened: false } })
  }, { times: 1 })
  await notice.getByRole('button', { name: '在浏览器查看并下载' }).click()
  await notice.getByText(/未能启动/).waitFor()
  assert.deepEqual(payload, { kind: 'gallery', preview: id })
  await notice.getByLabel('关闭下载提示').click()
}

// Redirect the OS handoff to a headless page. The one-time link and cookies
// stay in the isolated sandbox and the normal session exchange still runs.
async function captureLaunch({ home }) {
  const mock = join(home, 'test-launch.mjs')
  await writeFile(mock, `
    import api from 'node:child_process'
    import { syncBuiltinESMExports } from 'node:module'
    import { writeFileSync } from 'node:fs'
    api.execFile = (_cmd, args, _opts, cb) => {
      writeFileSync(${JSON.stringify(join(home, 'local-launch'))}, args.at(-1))
      cb(null)
    }
    syncBuiltinESMExports()`)
  return ['--import', pathToFileURL(mock).href]
}

async function opened(page, env, tab) {
  const url = new URL(await readFile(join(env.home, 'local-launch'), 'utf8'))
  assert.equal(url.hostname, '127.0.0.1')
  assert.equal(url.searchParams.get('page'), tab)
  const target = await page.context().newPage()
  await target.route('**/*', route => new URL(route.request().url()).origin === url.origin ? route.continue() : route.abort())
  target.setDefaultTimeout(15000)
  await target.goto(url.href)
  return target
}

export function registerBrowserTests({ panelEnv, relay }) {
  test('browser: embedded fallback opens the exact library image and video settings in an isolated browser', async t => {
    const env = await panelEnv(t, captureLaunch)
    const { requests, baseURL } = await relay(t)
    await env.cfg({ provider: 'openai-compat', openaiCompatBaseURL: baseURL, openaiCompatModel: 'mock' },
      ['DSH_IMAGE_GEN_OPENAI_COMPAT_KEY'])
    const result = await env.tool('generate_image', { prompt: 'selected original' })
    await env.tool('generate_image', { prompt: 'newer library item' })
    const { page, work } = await (await browserHost(t, env, true))(result)
    await work.getByText('做成视频').click()
    await work.getByText('打开设置', { exact: true }).click()
    await work.getByText(/已请求打开视频设置/).waitFor()
    const settings = await opened(page, env, 'video-settings')
    await settings.locator('.dsh-ig-tabs [role="tab"]').nth(1).waitFor()
    assert.equal(await settings.locator('.dsh-ig-tabs [role="tab"]').nth(1).getAttribute('aria-selected'), 'true')
    await settings.locator('.dsh-ig-tabs [role="tab"]').first().click()
    await settings.locator('.dsh-ig-providers [data-advanced-disclosure]').waitFor()
    assert.equal(await settings.getByRole('checkbox', { name: /在对话输入栏/ }).count(), 0)
    await settings.close()
    const first = page.waitForEvent('download')
    await work.getByLabel('下载图片', { exact: true }).click()
    const original = await readFile(await (await first).path())
    await work.getByRole('button', { name: '在浏览器查看并下载' }).click()
    await work.getByText(/已请求打开浏览器/).waitFor()
    const gallery = await opened(page, env, 'gallery')
    const preview = gallery.locator('dialog.ig-viewer')
    await preview.getByText('selected original', { exact: true }).waitFor()
    const download = gallery.waitForEvent('download')
    await preview.getByText('下载图片', { exact: true }).click()
    assert.deepEqual(await readFile(await (await download).path()), original)
    assert.equal(await gallery.locator('[data-download-notice]').count(), 0)
    assert.equal(requests.filter(r => r.method === 'POST').length, 2)
  })

  test('browser: leaving the canvas immediately after delivery preserves the last picture', async t => {
    const env = await panelEnv(t)
    const { baseURL } = await relay(t)
    await env.cfg({ provider: 'openai-compat', openaiCompatBaseURL: baseURL, openaiCompatModel: 'mock' },
      ['DSH_IMAGE_GEN_OPENAI_COMPAT_KEY'])
    const image = await env.tool('generate_image', { prompt: 'switch immediately' })
    const { work } = await (await browserHost(t, env))(await env.tool('open_workbench'))
    await work.getByLabel('允许 AI 操作画布').waitFor()
    const card = await (await browserHost(t, env, true))(image)
    const id = 'img-' + image.structuredContent.galleryId
    const picture = work.locator('.react-flow__node[data-id="' + id + '"]')
    // Leave on the first render, without waiting for Playwright polling or the debounce timer.
    await work.locator('body').evaluate((body, nodeId) => {
      const observer = new MutationObserver(() => {
        if (!body.querySelector('.react-flow__node[data-id="' + nodeId + '"]')) return
        observer.disconnect()
        body.querySelector('button[aria-label="素材库"]').click()
      })
      observer.observe(body, { childList: true, subtree: true })
    }, id)
    await card.work.getByLabel('发送到画布').click()
    await work.locator('.react-flow__pane').waitFor({ state: 'detached' })
    await wait(650)
    assert.ok((await env.local('canvas', {})).value?.nodes.some(node => node.id === id))
    await work.locator('button[aria-label="无限画布"]').first().evaluate(el => el.click())
    await picture.waitFor({ state: 'attached', timeout: 5000 })
    assert.equal(await picture.count(), 1)
  })

  test('browser: sending an already selected picture acknowledges the same canvas node', async t => {
    const env = await panelEnv(t)
    const { requests, baseURL } = await relay(t)
    await env.cfg({ provider: 'openai-compat', openaiCompatBaseURL: baseURL, openaiCompatModel: 'mock' },
      ['DSH_IMAGE_GEN_OPENAI_COMPAT_KEY'])
    const image = await env.tool('generate_image', { prompt: 'orange teapot' })
    const editor = await (await browserHost(t, env))(await env.tool('open_workbench'))
    await editor.work.getByLabel('允许 AI 操作画布').waitFor()
    const card = await (await browserHost(t, env, true))(image)
    const send = card.work.getByLabel('发送到画布')
    const selected = editor.work.locator('.react-flow__node.selected')
    for (let i = 0; i < 2; i++) {
      await Promise.all([
        card.page.waitForResponse(r => r.url().endsWith('/api/panel/media') && r.ok()),
        send.click(),
      ])
      await selected.waitFor()
      const state = await env.tool('canvas_state')
      assert.ok(!state.isError, state.content[0].text)
      const info = JSON.parse(state.content[0].text)
      assert.equal(info.nodeCount, 1)
      assert.equal(info.selectionCount, 1)
      assert.equal(await selected.getAttribute('data-id'), 'img-' + image.structuredContent.galleryId)
      await editor.work.locator('.dsh-ig-canvas-sync-status[data-phase=preparing]').waitFor({ state: 'hidden' })
      const view = await env.tool('view_canvas')
      assert.ok(!view.isError, view.content[0].text)
    }
    assert.deepEqual(requests.filter(r => r.method === 'POST').map(r => r.url), ['/v1/images/generations'])
  })

  test('browser: regeneration model follows edit or text mode before confirmation', async t => {
    const env = await panelEnv(t)
    const { requests, baseURL } = await relay(t)
    await env.cfg({ provider: 'openai-compat', openaiCompatBaseURL: baseURL, openaiCompatModel: 'create-A',
      openaiCompatEditModel: 'edit-B' }, ['DSH_IMAGE_GEN_OPENAI_COMPAT_KEY'])
    const mount = await browserHost(t, env, true)
    const { work } = await mount(await env.tool('generate_image', { prompt: 'first' }))
    await work.getByLabel('重新生成').click()
    const dialog = work.locator('dialog')
    const select = dialog.getByLabel('生成渠道')
    await select.selectOption({ index: 1 })
    assert.match(await dialog.innerText(), /edit-B/)
    assert.doesNotMatch(await dialog.innerText(), /create-A|undefined/)
    await dialog.getByText('仅按文字重画').click()
    assert.match(await dialog.innerText(), /create-A/)
    assert.doesNotMatch(await dialog.innerText(), /edit-B|undefined/)
    assert.equal(requests.length, 1)
  })

  test('browser: inline image grid, selected draft, viewer, ZIP, regeneration and versions', async t => {
    const env = await panelEnv(t)
    const { requests, baseURL } = await relay(t)
    const keyRef = 'DSH_VIDEO_GEN_SEEDREAM_KEY'
    await env.cfg({ provider: 'openai-compat', openaiCompatBaseURL: baseURL, openaiCompatModel: 'mock',
      videoChannels: { seedream: { label: 'clip', model: 'seedance-2-0', baseURL, keyRef } },
    }, ['DSH_IMAGE_GEN_OPENAI_COMPAT_KEY', keyRef])
    const mount = await browserHost(t, env, true)
    const response = await env.tool('generate_images', { prompts: ['one', 'fail-me', 'three'] })
    const { work, page } = await mount(response)
    await page.setViewportSize({ width: 360, height: 720 })
    await work.locator('.ig-grid-failed').waitFor()
    assert.equal(await work.locator('body').evaluate(el => el.scrollWidth <= el.clientWidth), true)
    await work.getByLabel('第 3 张图片').click()
    await work.getByText('继续改图').click()
    const draft = work.locator('dialog textarea')
    const third = response.structuredContent.images[1]
    assert.ok((await draft.inputValue()).includes('gallery:' + third.galleryId))
    await work.getByText('关闭', { exact: true }).click()
    await work.getByText('做成视频').click()
    await work.getByText('添加尾帧').click()
    await work.locator('.ig-chat-choices button').first().click()
    await work.getByLabel('交换首尾帧').click()
    await work.getByText('放入对话', { exact: true }).click()
    const staged = await draft.inputValue()
    assert.ok(staged.includes('seedance-2-0') && staged.endsWith('gallery:' + third.galleryId))
    assert.ok(staged.includes('gallery:' + response.structuredContent.images[0].galleryId))
    await work.getByText('关闭', { exact: true }).click()
    // The native compact layout uses the selected tile and image as the
    // focus/expand targets instead of the desktop zoom and arrow buttons.
    await work.getByLabel('第 3 张图片').click()
    await work.locator('img.dsh-ig-image').click()
    await work.locator('dialog.ig-viewer').waitFor()
    assert.equal(await work.locator('dialog.ig-viewer .ig-viewer-toggle').getAttribute('aria-expanded'), 'false')
    const single = page.waitForEvent('download')
    await work.locator('dialog.ig-viewer').getByText('下载图片', { exact: true }).click()
    assert.match((await single).suggestedFilename(), /\.png$/)
    await verifyBrowserFallback(page, work.locator('dialog.ig-viewer'), third.galleryId)
    await page.keyboard.press('Escape')
    await work.getByLabel('更多操作与详情').click()
    const zip = page.waitForEvent('download')
    await work.getByLabel('下载全部图片').click()
    assert.match((await zip).suggestedFilename(), /\.zip$/)
    await work.getByLabel('重新生成').click()
    await work.getByText('取消', { exact: true }).click()
    assert.equal(requests.length, 3)
    await work.getByLabel('重新生成').click()
    await work.locator('dialog textarea').fill('edit only three')
    await work.locator('dialog select').selectOption({ index: 1 })
    await work.getByText('确认生成').click()
    await work.getByText('V2 / 2', { exact: true }).waitFor()
    assert.equal(requests.length, 4)
    assert.equal(requests.at(-1).url, '/v1/images/edits')
    await work.getByText('对比原图').click()
    await work.locator('.ig-compare').waitFor()
    await work.getByTitle('上一版本').click()
    await work.getByText('V1 / 2', { exact: true }).waitFor()
    await work.getByLabel('第 1 张图片').click()
    assert.equal(await work.locator('.ig-chat-versions').count(), 0)
    const restored = await mount(await env.tool('image_result', { taskId: response.structuredContent.taskId }), true)
    await restored.work.getByLabel('第 3 张图片').click()
    await restored.work.getByText('V2 / 2', { exact: true }).waitFor()
    assert.equal(requests.length, 4)
  })

  test('browser: inline video metadata, playback or decode fallback, original download', async t => {
    const env = await panelEnv(t, captureLaunch)
    const video = process.env.IMGGEN_TEST_MP4 ? await readFile(process.env.IMGGEN_TEST_MP4) : undefined
    const { requests, baseURL } = await relay(t, undefined, undefined, video)
    const keyRef = 'DSH_VIDEO_GEN_OPENAI_COMPAT_KEY'
    await env.cfg({ videoChannels: { 'openai-compat:default': { label: 'clip', model: 'vid', baseURL, keyRef } } }, [keyRef])
    const mount = await browserHost(t, env, true)
    const submitted = await env.tool('generate_video', { prompt: 'ocean' })
    const taskId = submitted.structuredContent.taskId
    let response
    for (let i = 0; i < 50; i++) {
      response = await env.tool('video_result', { taskId })
      if (response.structuredContent?.view) break
      await wait(120)
    }
    const { page, work } = await mount(response, true)
    await work.getByLabel('提示词').click()
    await work.getByText('ocean', { exact: true }).waitFor()
    if (video) {
      await work.getByLabel('播放视频').click()
      await work.locator('video[controls]').waitFor()
      const played = await work.locator('video').evaluate(async el => {
        await el.play()
        el.currentTime = 1
        await new Promise(resolve => el.addEventListener('seeked', resolve, { once: true }))
        return el.currentTime
      })
      assert.ok(played >= 1)
    } else await work.getByText(/视频无法播放/).waitFor()
    const download = page.waitForEvent('download')
    await work.getByText('下载', { exact: true }).click()
    const file = await download
    assert.match(file.suggestedFilename(), /\.mp4$/)
    if (video) assert.deepEqual(await readFile(await file.path()), video)
    await work.getByRole('button', { name: '在浏览器查看并下载' }).click()
    await work.getByText(/已请求打开浏览器/).waitFor()
    const gallery = await opened(page, env, 'gallery')
    const preview = gallery.locator('dialog.ig-viewer')
    await preview.getByText('ocean', { exact: true }).waitFor()
    const second = gallery.waitForEvent('download')
    await preview.getByText('下载视频', { exact: true }).click()
    assert.deepEqual(await readFile(await (await second).path()), await readFile(await file.path()))
    await page.context().route('**/manifest', async route => {
      const data = await (await route.fetch()).json()
      data.assets[0].prompt = ' '
      await route.fulfill({ json: data })
    }, { times: 1 })
    const empty = await mount(response)
    await empty.work.getByLabel('提示词').click()
    await empty.work.getByText('没有保存提示词').waitFor()
    assert.equal(await empty.work.getByText('复制提示词').isDisabled(), true)
    assert.equal(requests.filter(req => req.url === '/v1/videos').length, 1)
  })

  test('browser: shared canvas needs explicit consent on each page', async t => {
    const env = await panelEnv(t)
    const mount = await browserHost(t, env)
    const open = () => env.client.callTool({ name: 'workbench_panel', arguments: {} }).then(mount)
    const label = '允许同一连接的 AI 共享画布'
    const { work, page } = await open()
    const toggle = work.getByLabel(label)
    await toggle.waitFor()
    assert.equal(await toggle.isChecked(), false)
    // This controlled checkbox updates after the permission write completes.
    await toggle.click()
    for (let attempt = 0; attempt < 30; attempt++) {
      if (await toggle.isChecked() && await toggle.isEnabled()) break
      await wait(100)
    }
    assert.equal(await toggle.isChecked(), true)
    assert.equal((await env.call('status')).workbench.scope, 'connection')
    await toggle.click()
    for (let attempt = 0; attempt < 30 && await toggle.isChecked(); attempt++) await wait(100)
    assert.equal((await env.call('status')).workbench.canvas, 'disabled')
    await page.close()
    const next = await open()
    const nextToggle = next.work.getByLabel(label)
    await nextToggle.waitFor()
    assert.equal(await nextToggle.isChecked(), false)
  })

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
    const favorite = cards.first().locator('.dsh-ig-card-fav-btn')
    await favorite.waitFor({ state: 'attached' })
    assert.equal(await favorite.getAttribute('aria-pressed'), 'false')
    assert.equal(await favorite.getAttribute('title'), '添加到收藏')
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
