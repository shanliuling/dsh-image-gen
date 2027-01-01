import { lstat, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { atomicJson, atomicText, controlledDir, home, optionalText, parseJson } from './files.js'
import { readSecret, saveSecret } from './vault.js'
import { detectedDirectory } from './storage.js'

const locations = {
  pi: ['.pi', 'mcp.json'],
  workbuddy: ['.workbuddy', 'mcp.json'],
  'workbuddy-desktop': ['.workbuddy-ai', 'mcp.json'],
  qoder: ['.qoder', 'settings.local.json'],
} as const
const name = 'dsh-image-gen-agent'

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a JSON object. No configuration changed.')
  return value as Record<string, unknown>
}

async function rejectLink(path: string) {
  try {
    if ((await lstat(path)).isSymbolicLink()) throw new Error('Refusing to change a linked configuration.')
  } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e }
}

export async function setup(host: string | undefined, workspace: string | undefined, apply: boolean, remove: boolean, restore?: string) {
  if (host === 'dsh') throw new Error('DSH uses the original dsh-image-gen npm package. No MCP configuration changed.')
  if (!host || (!Object.hasOwn(locations, host) && host !== 'generic')) throw new Error('Specify --host pi, workbuddy, workbuddy-desktop, qoder or generic.')
  // A desktop connector belongs to the user. Do not persist the cwd of
  // the chat running setup (which may be an installer or a scratch folder).
  const desktop = host === 'workbuddy-desktop'
  if (!desktop && !workspace) throw new Error('Select an existing project using --workspace <path>.')
  if (desktop && workspace !== undefined && !isAbsolute(workspace))
    throw new Error('Use an absolute project path or omit --workspace for the default workspace.')
  const root = await realpath(desktop ? homedir() : workspace!)
  if (!(await lstat(root)).isDirectory()) throw new Error('Expected a project directory.')
  const project = workspace ? await detectedDirectory(resolve(workspace)) : undefined
  if (workspace && !project) throw new Error('Select a dedicated local project directory.')
  const entry = {
    command: process.execPath, args: [await realpath(process.argv[1]!), 'mcp', ...(project ? ['--workspace', project] : [])],
    ...(host === 'pi' ? { timeout: 960 } : {}),
  }
  if (host === 'generic') {
    if (remove || apply || restore) throw new Error('Generic mode only returns configuration for manual import.')
    return { mcpServers: { [name]: entry } }
  }
  if (apply && (process.env.DSH_SESSION_ID || process.env.DSH_SHELL)) {
    throw new Error('Detected a DSH terminal. Run setup in the target host or import the generic configuration there.')
  }
  const [folder, filename] = locations[host as keyof typeof locations]
  const path = join(root, folder, filename)
  await rejectLink(dirname(path))
  await rejectLink(path)
  const raw = await optionalText(path)
  if (restore) {
    const source = resolve(restore)
    if (remove || dirname(source) !== join(home, 'backups')) throw new Error('Select a local backup for this project.')
    const snapshot = object(parseJson(await readSecret(source) ?? ''))
    if (snapshot.path !== path || typeof snapshot.raw !== 'string') throw new Error('Backup is for another project or client.')
    const preview = { host, path, change: 'restore' }
    if (!apply) return { ...preview, changed: false }
    if (raw !== undefined && raw !== snapshot.after && raw !== snapshot.raw)
      throw new Error('The client configuration has changed. Cannot restore over unrelated edits.')
    await controlledDir(root, folder)
    await atomicText(path, snapshot.raw)
    return { ...preview, changed: true }
  }
  const config = object(raw === undefined ? {} : parseJson(raw))
  const servers = object(config.mcpServers === undefined ? {} : config.mcpServers)
  const current = servers[name]
  // WorkBuddy writes this flag itself. Preserve a user's disabled state.
  const flag = desktop && current && typeof current === 'object' ? (current as Record<string, unknown>).disabled : undefined
  const expected = typeof flag === 'boolean' ? { ...entry, disabled: flag } : entry
  if (current !== undefined && !isDeepStrictEqual(current, expected)) {
    throw new Error('A different MCP entry already uses this name. Check it manually. No configuration changed.')
  }
  const change = remove ? (current ? 'remove' : 'none') : (current ? 'none' : 'add')
  const plan = { host, path, change, name, entry, ...(desktop ? {
    scope: 'user', disabled: flag === true,
    ...(!remove && { next: !apply && change === 'add' ? '仅预览，尚未注册。确认目标后用 --apply 写入。'
      : '请在 WorkBuddy 的「我的 MCP」核对服务，按提示信任并启用。新建任务后通过该连接器调用 status 验证。' }),
  } : {}) }
  if (!apply || change === 'none') return { ...plan, changed: false }
  if (remove) delete servers[name]
  else servers[name] = entry
  config.mcpServers = servers
  await controlledDir(root, folder)
  let backup: string | undefined
  if (raw !== undefined) {
    backup = join(home, 'backups', host + '-' + randomUUID() + '.enc')
    const snapshot = JSON.stringify({ path, raw, after: JSON.stringify(config, null, 2) + '\n' })
    if (Buffer.byteLength(snapshot) > 720 * 1024) throw new Error('Configuration too large to back up safely. Use generic mode.')
    await saveSecret(backup, snapshot)
  }
  if (await optionalText(path) !== raw) throw new Error('Configuration changed during setup. Review again.')
  await atomicJson(path, config)
  return { ...plan, changed: true, backup }
}
