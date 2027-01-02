import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { access, constants, lstat, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join, normalize, parse, relative, sep } from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'
import { migrateOpenAICompatConfig, type Config } from '../../src/config.js'
import { atomicJson, controlledDir, home, optionalText, parseJson } from './files.js'
import { preferences } from './preferences.js'
import { projectScope } from './project.js'
import { exclusive } from './vault.js'

const file = join(home, 'storage.json')
const schema = z.strictObject({ mode: z.enum(['custom', 'follow']), directory: z.string().max(4096).trim() })
export type Storage = z.infer<typeof schema>
export type Workspace = { root: string; source: string; fallback?: boolean }
const shell = promisify(execFile)
const inside = (base: string, path: string) => {
  const part = relative(base, path)
  return !isAbsolute(part) && part !== '..' && !part.startsWith('..' + sep)
}
export function relativeOutput(root: string, path: string): { relativePath?: string } {
  return inside(root, path) ? { relativePath: relative(root, path) } : {}
}

export async function storagePreferences(): Promise<Storage> {
  const raw = await optionalText(file)
  return raw ? schema.parse(parseJson(raw)) : { mode: 'custom', directory: '' }
}

function safePath(input: string) {
  if (!isAbsolute(input) || /[\x00-\x1f]/.test(input) || input.split(/[\\/]/).includes('..') ||
    (process.platform === 'win32' && (!/^[A-Za-z]:[\\/]/.test(input) || /[:*?"<>|]/.test(input.slice(2)) ||
      input.split(/[\\/]/).some(part => /[. ]$|^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(part)))))
    throw new Error('请填写本机文件夹的完整路径。')
  const path = normalize(input)
  if (path === parse(path).root || !relative(homedir(), path) ||
    ['.dsh-image-gen-agent', '.dsh', '.ssh', '.gnupg', '.aws', '.codex'].some(name => inside(join(homedir(), name), path)) ||
    (process.platform === 'win32' && process.env.SystemRoot && inside(process.env.SystemRoot, path)))
    throw new Error('请选择单独的创作文件夹，不能使用系统或凭证目录。')
  return path
}

// Check existing components first. A preview must not create anything.
async function checkedDir(input: string, create: boolean) {
  const path = safePath(input)
  const base = parse(path).root
  const parts = path.slice(base.length).split(sep).filter(Boolean)
  let dir = base
  for (const part of parts) {
    const next = join(dir, part)
    const stat = await lstat(next).catch(e => {
      if (e.code === 'ENOENT') return undefined
      throw e
    })
    if (!stat) break
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('目录不能包含文件、符号链接或目录联接。')
    dir = next
  }
  if (create) {
    const final = await controlledDir(base, ...parts)
    await access(final, constants.W_OK)
    return final
  }
  return path
}

export async function detectedDirectory(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) return
  try {
    const path = await realpath(safePath(value))
    if ((await lstat(path)).isDirectory()) return safePath(path)
  } catch { /* Remote, missing and unsafe paths cannot serve as local projects. */ }
}

export function storageView(binding: Workspace, pref: Storage, config: Config) {
  const { root, source } = binding
  const folder = (config.workspaceFolder ?? 'image-gen').trim()
  if (/^[\\/]|:/.test(folder) || folder.split(/[\\/]/).includes('..')) throw new Error('工作区子目录无效。')
  const fallback = pref.mode === 'follow' && !!binding.fallback
  const directory = (pref.mode === 'custom' || fallback) && pref.directory
    ? safePath(pref.directory) : join(root, folder)
  const revision = createHash('sha256').update(JSON.stringify(pref)).digest('hex')
  return { ...pref, revision, workspace: root, source, fallback, folder, defaultDirectory: join(root, folder), effective: directory,
    images: join(directory, 'images'), videos: join(directory, 'videos'),
    saveImages: config.saveToWorkspace !== false, saveVideos: config.saveVideoToWorkspace !== false }
}

export class OutputDirectoryError extends Error {}

// The snapshot belongs to the submitting operation, even if it is awaited
// after the user has changed settings, changed projects or closed the panel.
export async function withOutput<T>(binding: Workspace, kind: 'images' | 'videos' | undefined,
  fn: () => Promise<T>, options: { videoStudio?: boolean; pref?: Storage; thread?: string | undefined } = {}) {
  const { value, revision } = await preferences()
  const config = migrateOpenAICompatConfig(value)
  const view = storageView(binding, options.pref ?? await storagePreferences(), config)
  const enabled = kind === 'images' ? view.saveImages : view.saveVideos
  let output = view.effective
  if (kind && enabled) {
    try {
      output = await checkedDir(output, true)
      await checkedDir(join(output, kind), true)
    } catch (cause) {
      throw new OutputDirectoryError('保存目录不可用，请检查保存位置和写入权限。', { cause })
    }
  }
  const storage = { mode: view.mode, source: view.source, fallback: view.fallback,
    images: view.saveImages ? view.images : null, videos: view.saveVideos ? view.videos : null }
  return projectScope.run({ root: binding.root, config: { ...config, workspaceFolder: '' }, configRevision: revision, output,
    videoStudio: !!options.videoStudio, thread: options.thread, storage }, fn)
}

let choosing = false
async function chooseDirectory() {
  if (choosing) throw new Error('已有文件夹选择窗口打开。')
  choosing = true
  try {
    const opts = { windowsHide: true, timeout: 120000, encoding: 'utf8' as const }
    const { stdout } = process.platform === 'win32'
      ? await shell(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
        ['-NoProfile', '-STA', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Windows.Forms; $d=New-Object System.Windows.Forms.FolderBrowserDialog; if ($d.ShowDialog() -eq "OK") {[Console]::WriteLine($d.SelectedPath)}; $d.Dispose()'], opts)
      : process.platform === 'darwin'
        ? await shell('/usr/bin/osascript', ['-e', 'POSIX path of (choose folder)'], opts)
        : await shell('zenity', ['--file-selection', '--directory'], opts)
    return stdout.trim() || undefined
  } catch (error) {
    if (String((error as NodeJS.ErrnoException).code) === '1' || String(error).includes('(-128)')) return
    throw new Error('无法打开系统选择器，请直接粘贴文件夹路径。')
  } finally { choosing = false }
}

export async function storageAction(bindingFor: (mode: Storage['mode']) => Workspace, body: Record<string, unknown>) {
  const action = body.action
  const { value } = await preferences()
  const describe = (pref: Storage) => {
    const view = storageView(bindingFor(pref.mode), pref, value)
    return { ...view, defaultDirectory: join(bindingFor('custom').root, view.folder) }
  }
  if (action === 'read') return describe(await storagePreferences())
  if (action === 'choose') return { directory: await chooseDirectory() }
  if (action === 'open') {
    const view = describe(await storagePreferences())
    if (view.revision !== body.revision || view.effective !== body.effective) throw new Error('保存位置已改变，请重新打开设置。')
    const path = await checkedDir(view.effective, true)
    const command = process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'explorer.exe')
      : process.platform === 'darwin' ? '/usr/bin/open' : 'xdg-open'
    await shell(command, [path], { windowsHide: true, timeout: 12000 }).catch(e => {
      if (process.platform !== 'win32' || e.code !== 1) throw new Error('请复制路径到本机文件管理器打开。')
    })
    return { opened: true }
  }
  if (action !== 'preview' && action !== 'write') throw new Error('未知存储操作。')
  const next = schema.parse(body.value)
  if (next.directory) next.directory = await checkedDir(next.directory, false)
  const view = describe(next)
  if (action === 'preview') return view
  if (body.effective !== undefined && view.effective !== body.effective)
    throw new Error('工作区已改变，请重新打开设置确认保存位置。')
  return exclusive('storage', async () => {
    if (body.revision !== describe(await storagePreferences()).revision)
      throw new Error('其他窗口已修改保存目录，请重新打开设置后再试。')
    if (next.directory) await checkedDir(next.directory, true)
    await checkedDir(view.effective, true)
    for (const target of [view.images, view.videos]) await checkedDir(target, false)
    await atomicJson(file, next)
    return view
  })
}
