import { AsyncLocalStorage } from 'node:async_hooks'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import type { Config } from '../../src/config.js'

export const projectId = (root: string) => createHash('sha256').update(root).digest('hex')
export const projectHome = (root: string) => join(homedir(), '.dsh-image-gen-agent', 'projects', projectId(root))

// A connection may carry multiple conversations. Each tool call, HTTP request
// and its background jobs inherit their own immutable project and settings.
export const projectScope = new AsyncLocalStorage<{
  root: string
  thread?: string | undefined
  config?: Config
  configRevision?: string
  output?: string
  storage?: { mode: 'custom' | 'follow'; source: string; fallback: boolean; images: string | null; videos: string | null }
  videoStudio?: boolean
  selectionSources?: string[]
}>()

// Universal build only. Do not change process.env.DSH_HOME when projects switch.
export function resolveDshHome(configured?: string) {
  if (configured?.trim()) return resolve(configured.trim())
  const scope = projectScope.getStore()
  if (!scope) throw new Error('缺少工作区上下文。')
  return projectHome(scope.root)
}
