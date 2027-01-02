import { SAVE_WORKSPACE_ROUTE } from '../../src/shared.js'
import { imageJobId } from '../../src/client/canvas/canvas-image-job.js'
import { saveStudioGalleryEntry } from '../../src/client/studio-session.js'
import { readGalleryMirror, pushGalleryMirror } from '../../src/client/gallery-sync.js'
import { applyGalleryTombstones, getGalleryItemsStrict, getGalleryTombstoneIds, normalizeWorkspacePath, saveGalleryItem } from '../../src/client/gallery-store.js'
import type { GalleryViewTabProps } from '../../src/client/gallery-view.js'
import { local, notifyError } from './api.js'

type Target = { id: string; channelRevision: string; channel?: string; provider: string; label?: string; model: string; origin?: string }

// Filter the checkbox to files this host can actually remove. The server
// still checks the canonical path, symlinks and DSH's generated-file pattern.
export function workspaceDeletion(root: string): NonNullable<GalleryViewTabProps['workspaceDeletion']> {
  const normalize = /^[a-z]:[\\/]/i.test(root) ? normalizeWorkspacePath : (path: string) => path
  const prefix = normalize(root).replace(/\/$/, '') + '/'
  return {
    retainedHint: '其他版本仍在使用的文件、项目外的导出和旧版独立文件会保留在磁盘上。',
    paths(items, selected) {
      const retained = new Set(items.flatMap(item => item.savedTo && !selected.has(item.id) ? [normalize(item.savedTo)] : []))
      const paths = new Map<string, string>()
      for (const item of items) {
        if (!selected.has(item.id) || !item.savedTo) continue
        const path = normalize(item.savedTo)
        if (!path.startsWith(prefix) || path.split('/').includes('..') || retained.has(path)) continue
        if (/\/image-[a-f0-9]{8,}\.(?:png|jpe?g|webp|gif|svg)$/i.test(path)) paths.set(path, item.savedTo)
      }
      return [...paths.values()]
    },
  }
}

export const regeneration: NonNullable<GalleryViewTabProps['regeneration']> = {
  async targets(item) {
    const targets = (await local<Target[]>('image-targets')).filter(c => c.provider === item.provider)
    const previous = (item as { channelRevision?: string }).channelRevision
    // Studio requires a named model, even on relays that accept an omitted
    // model in an MCP tool call.
    const choices = targets.filter(c => c.model.trim()).map(c => ({
      id: c.channelRevision, channel: c.channel, model: c.model,
      selected: previous === c.channelRevision && item.channel === c.channel && item.model === c.model,
      label: [c.label || c.id, c.model, c.origin, '可能计费'].filter(Boolean).join(' · '),
    }))
    return { choices, placeholder: choices.length ? '请确认生成渠道，可能计费'
      : targets.length ? '素材库重新生成需要模型名，请先在设置中填写' : '没有可用的同类渠道，请先打开设置' }
  },
  async save(item, target) {
    // The Studio route produces a draft. Explicit regeneration collects a
    // new version even if the provider returns byte-identical image data.
    let exportFailed = false
    const entry = { ...item, channel: target.channel, id: imageJobId(), channelRevision: target.id }
    const saved = await saveStudioGalleryEntry(entry, {
      workspaceRoot: item.workspacePath,
      async writeWorkspace({ attachment, original }, workspaceRoot) {
        try {
          const response = await fetch(SAVE_WORKSPACE_ROUTE, { method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ attachment, original, workspaceRoot }) })
          if (!response.ok) throw new Error()
          return (await response.json()).savedTo
        } catch { exportFailed = true; return undefined }
      },
      async persist(record) {
        const cached = await saveGalleryItem(record, { mirror: false })
        await pushGalleryMirror([record]).catch(() => {
          throw new Error('已生成，但素材库同步失败。请先保存图片，不要重复生成。')
        })
        return cached
      },
      failureMessage: '已收录，刷新后可查看。请勿重复生成。',
    })
    return { item: saved, message: saved.savedTo ? '已收录并导出到 ' + saved.savedTo
      : exportFailed ? '已收录到素材库，文件导出失败。请手动下载。' : '已收录到素材库，自动导出已关闭。' }
  },
}

// Never push a stale browser cache over newer favorites from another port.
let syncing: Promise<void> | undefined
let pending = false
export function syncGallery() {
  // An event observed during the initial read may describe an image that
  // wasn't in its snapshot yet. Coalesce concurrent requests into one re-read.
  if (syncing) {
    pending = true
    return syncing
  }
  syncing = (async () => {
    do {
      pending = false
      await pull()
    } while (pending)
  })().catch(error => {
    notifyError(new Error('素材库同步失败，请检查本机连接。'))
    throw error
  }).finally(() => { syncing = undefined })
  return syncing
}

async function pull() {
  const [remote, current, deleted] = await Promise.all([readGalleryMirror(), getGalleryItemsStrict(), getGalleryTombstoneIds()])
  const tombstones = new Set(deleted)
  await applyGalleryTombstones(remote.deletedIds.filter(id => !tombstones.has(id)))
  const previous = new Map(current.map(row => [row.id, JSON.stringify(row)]))
  for (const item of remote.records) {
    if (tombstones.has(item.id) || previous.get(item.id) === JSON.stringify(item)) continue
    if (!await saveGalleryItem(item, { mirror: false })) throw new Error('无法更新本地素材库。')
  }
}
