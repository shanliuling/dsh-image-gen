import { realpath } from 'node:fs/promises'
import { isAbsolute, relative, sep } from 'node:path'
import { deleteImageFromWorkspace as remove, saveImageToWorkspace as save } from '../../src/workspace-save.js'
import { projectScope } from './project.js'

export * from '../../src/workspace-save.js'

// Only redirect writes. The shared workspace registry and reference readers
// must not grant arbitrary file access to a user-selected export directory.
export function saveImageToWorkspace(options: Parameters<typeof save>[0]) {
  const output = projectScope.getStore()?.output
  return save(output ? { ...options, workspaceRoot: output, folder: 'images' } : options)
}

// The DSH host also trusts process.cwd(). A shared MCP process can serve
// unrelated projects, so only allow deletion within the current project.
export async function deleteImageFromWorkspace(filePath: string, _roots?: Iterable<string>) {
  const root = projectScope.getStore()?.root
  if (!root || !isAbsolute(filePath)) return false
  const path = await realpath(filePath).catch(e => {
    // The shared remover treats an already deleted export as a successful
    // no-op. Still check that the requested name belongs to this project.
    if (e.code === 'ENOENT') return filePath
    throw e
  })
  const rel = relative(root, path)
  if (!rel || isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep)) return false
  return remove(filePath, [root])
}
