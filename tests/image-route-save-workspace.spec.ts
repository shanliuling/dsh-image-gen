import { createServer, type Server } from 'node:http'
import { realpath } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { serveSaveWorkspace, type SaveWorkspaceRouteDeps } from '../src/image-route.js'
import { listen } from './fixtures/listen.js'

const attachment = { attachmentId: 'sha256:' + 'a'.repeat(64), mediaType: 'image/jpeg' as const, bytes: 3, width: 2048, height: 2048 }
const original = { key: 'b'.repeat(64), mediaType: 'image/png' as const }
let server: Server | undefined

afterEach(async () => {
  const running = server
  server = undefined
  if (running) await new Promise<void>(resolve => running.close(() => resolve()))
})

async function post(deps: SaveWorkspaceRouteDeps, body: unknown) {
  const previous = server
  if (previous) await new Promise<void>(resolve => previous.close(() => resolve()))
  server = createServer((req, res) => { void serveSaveWorkspace(req, res, deps) })
  const url = await listen(server)
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  return response.json() as Promise<{ ok: boolean; savedTo?: string }>
}

function deps(readOriginal?: SaveWorkspaceRouteDeps['readOriginal']) {
  const saveToWorkspace = vi.fn(async (options: { mediaType: string; data: Uint8Array }) => `saved.${options.mediaType.slice(6)}`)
  return {
    saveToWorkspace,
    deps: {
      readImage: vi.fn(async () => ({ data: new Uint8Array([1, 2, 3]) })),
      ...(readOriginal ? { readOriginal } : {}),
      saveToWorkspace,
      getAllowedWorkspaceRoots: () => [process.cwd()],
      isSaveEnabled: () => true,
    } satisfies SaveWorkspaceRouteDeps,
  }
}

describe('save-workspace route', () => {
  it('uses the first discovered workspace before the host cwd when the client omits a root', async () => {
    const { deps: routeDeps, saveToWorkspace } = deps()
    const result = await post({ ...routeDeps, getAllowedWorkspaceRoots: () => [tmpdir(), process.cwd()] }, { attachment })
    expect(result.ok).toBe(true)
    expect(saveToWorkspace).toHaveBeenCalledWith(expect.objectContaining({ workspaceRoot: await realpath(tmpdir()) }))
  })

  it('writes the vault original instead of the normalized attachment when the card carries one', async () => {
    const readOriginal = vi.fn(async () => ({ data: new Uint8Array([9, 9, 9, 9]), mediaType: 'image/png' as const }))
    const { deps: routeDeps, saveToWorkspace } = deps(readOriginal)
    await expect(post(routeDeps, { attachment, original })).resolves.toEqual({ ok: true, savedTo: 'saved.png' })
    expect(readOriginal).toHaveBeenCalledWith(original.key, 'image/png')
    expect(saveToWorkspace).toHaveBeenCalledWith(expect.objectContaining({ mediaType: 'image/png', data: new Uint8Array([9, 9, 9, 9]) }))
    expect(routeDeps.readImage).not.toHaveBeenCalled()
  })

  it('falls back to the attachment when the original is missing or malformed', async () => {
    const { deps: routeDeps, saveToWorkspace } = deps(vi.fn(async () => undefined))
    await expect(post(routeDeps, { attachment, original })).resolves.toEqual({ ok: true, savedTo: 'saved.jpeg' })
    await expect(post(routeDeps, { attachment, original: { key: '../escape', mediaType: 'image/png' } })).resolves.toEqual({ ok: true, savedTo: 'saved.jpeg' })
    expect(saveToWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ mediaType: 'image/jpeg', data: new Uint8Array([1, 2, 3]) }))
  })
})
