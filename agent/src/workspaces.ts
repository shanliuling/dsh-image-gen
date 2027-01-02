import { fileURLToPath } from 'node:url'
import type { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { detectedDirectory, type Storage, type Workspace } from './storage.js'

// Only host metadata can change a binding. Never interpret a prompt, a tool
// argument, a content URI or the first entry in a multi-root list as a project.
const startup = process.cwd()
const byThread = new Map<string, Workspace & { workspaceId?: string }>()
let connection: Workspace | undefined
let installation: string | undefined
let rootsRequest = 0
export function configureWorkspace(root: string, explicit: boolean) {
  installation = root
  connection = explicit ? { root, source: '启动时绑定的项目' } : { root, source: '未收到项目目录', fallback: true }
}

function knownWorkspace(root: string, thread?: string): Workspace {
  const known = (thread && byThread.get(thread)) || connection
  return known ?? { root, source: '启动时绑定的项目' }
}

const unavailable = (root: string): Workspace => ({ root, source: '没有明确的当前项目', fallback: true })

export async function refreshRoots(server: Server, base: string, signal: AbortSignal) {
  const request = ++rootsRequest
  let found = unavailable(base)
  try {
    const { roots } = await server.listRoots(undefined, { timeout: 2000, signal })
    const uri = roots.length === 1 && roots[0]?.uri.startsWith('file:') ? new URL(roots[0].uri) : undefined
    const path = uri && !uri.hostname && !uri.search && !uri.hash
      ? await detectedDirectory(fileURLToPath(uri)) : undefined
    if (path) found = { root: path, source: '客户端提供的唯一项目' }
  } catch { signal.throwIfAborted() }
  // An older roots/list response must not replace a newer project selection.
  if (rootsRequest === request) connection = found
  return found
}

export async function resolveWorkspace(server: Server, base: string, thread: string | undefined,
  meta: Record<string, unknown> | undefined, signal: AbortSignal, pref: Storage, opening: boolean): Promise<Workspace> {
  const client = server.getClientVersion()?.name.toLowerCase() ?? ''
  const context = meta?.['com.qoder/request-context-v1'] as { cwd?: unknown } | undefined
  const scope = meta?.['com.qoder/chatResourceScope'] as { kind?: unknown; workspaceId?: unknown } | undefined
  const fallback = unavailable(base)
  let detected: Workspace | undefined
  if (thread && (context || scope)) {
    // An app callback sometimes repeats only the project identifier. Reuse
    // the directory only when this same conversation already bound that ID.
    const id = scope?.kind === 'workspace' && typeof scope.workspaceId === 'string' ? scope.workspaceId : undefined
    const cached = byThread.get(thread)
    const cwd = context?.cwd ?? (id && cached?.workspaceId === id && !cached.fallback ? cached.root : undefined)
    const path = scope?.kind === 'workspace' ? await detectedDirectory(cwd) : undefined
    detected = path ? { root: path, source: '当前对话工作区' } : fallback
    if (byThread.size >= 256 && !byThread.has(thread)) byThread.delete(byThread.keys().next().value!)
    byThread.set(thread, id ? { ...detected, workspaceId: id } : detected)
  } else if (thread && byThread.has(thread)) {
    detected = byThread.get(thread)
  } else if (pref.mode === 'follow' || opening) {
    if (server.getClientCapabilities()?.roots) {
      detected = await refreshRoots(server, base, signal)
    } else if (process.env.CLAUDE_PROJECT_DIR && client.includes('claude')) {
      const path = await detectedDirectory(process.env.CLAUDE_PROJECT_DIR)
      detected = path ? { root: path, source: '启动时的 Claude 项目' } : fallback
    } else if (client === 'codex-mcp-client') {
      const path = await detectedDirectory(startup)
      detected = path ? { root: path, source: '客户端启动目录' } : fallback
    } else if (client.includes('qoder')) {
      detected = fallback
    }
    if (detected && !server.getClientCapabilities()?.roots) connection = detected
  }
  const candidate = detected ?? knownWorkspace(base, thread)
  return pref.mode === 'follow' ? candidate : { root: base, source: '安装时绑定的项目' }
}

export function requestedWorkspace(root: string, thread: string | undefined, mode: Storage['mode']): Workspace {
  return mode === 'follow' ? knownWorkspace(root, thread) :
    { root: installation ?? root, source: '安装时绑定的项目' }
}

// An already loaded page remains pinned to its canvas, never silently writing
// a previous document into a newly detected project.
export function pageBinding(root: string, thread?: string): Workspace {
  const candidate = knownWorkspace(root, thread)
  if (candidate.root === root) return candidate
  if (installation === root) return { root, source: '原项目，重新打开工作台后跟随当前会话', fallback: true }
  return { root, source: '此页打开时的项目' }
}
