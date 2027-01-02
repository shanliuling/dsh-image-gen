import { lstat, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { applyEdits, modify, parseTree, type Node, type ParseError } from 'jsonc-parser'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { atomicText, controlledDir, home, optionalText, parseJson } from './files.js'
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

// Edit only our key. Refuse ambiguous keys so a JSONC editor and the host
// cannot disagree about which server entry will be updated.
function readConfiguration(raw: string) {
  const errors: ParseError[] = []
  const tree = parseTree(raw, errors, { allowTrailingComma: true })
  if (!tree || tree.type !== 'object' || errors.length) throw new Error('Invalid JSON，请检查配置文件语法。原文件未改动。')
  function decode(node: Node): unknown {
    if (node.type === 'array') return node.children?.map(decode) ?? []
    if (node.type !== 'object') return node.value
    const fields = new Map<string, unknown>()
    for (const property of node.children ?? []) {
      const key = property.children![0]!.value as string
      if (fields.has(key)) throw new Error('配置文件存在重复字段，请先在客户端检查。')
      fields.set(key, decode(property.children![1]!))
    }
    return Object.fromEntries(fields)
  }
  return object(decode(tree))
}

async function rejectLink(path: string) {
  try {
    if ((await lstat(path)).isSymbolicLink()) throw new Error('Refusing to change a linked configuration.')
  } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e }
}

export async function setup(host: string | undefined, workspace: string | undefined, apply: boolean, remove: boolean, restore?: string, upgrade = false) {
  if (upgrade && (restore || host === 'generic')) throw new Error('升级不能与还原或手动导入同时使用。')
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
    await rejectLink(path)
    if (await optionalText(path) !== raw) throw new Error('配置文件已有更新，请重新预览。')
    await atomicText(path, snapshot.raw)
    return { ...preview, changed: true }
  }
  const text = raw?.replace(/^\uFEFF/, '') ?? '{}'
  const config = readConfiguration(text)
  const servers = object(config.mcpServers === undefined ? {} : config.mcpServers)
  const current = servers[name]
  // WorkBuddy writes this flag itself. Preserve a user's disabled state.
  const flag = desktop && current && typeof current === 'object' ? (current as Record<string, unknown>).disabled : undefined
  const expected = typeof flag === 'boolean' ? { ...entry, disabled: flag } : entry
  const moved = current !== undefined && !isDeepStrictEqual(current, expected)
  let previousCli: string | undefined
  if (moved) {
    const old = object(current)
    const cli = Array.isArray(old.args) ? old.args[0] : undefined
    const matches = typeof cli === 'string' && isAbsolute(cli) && basename(cli) === 'cli.mjs' &&
      basename(dirname(cli)) === 'dist' && typeof old.command === 'string' && isAbsolute(old.command) &&
      /^node(?:\.exe)?$/i.test(basename(old.command)) &&
      isDeepStrictEqual(old, { ...expected, command: old.command, args: [cli, ...entry.args.slice(1)] })
    if (matches) previousCli = cli
    if (!matches || !upgrade) throw new Error('A different MCP entry already uses this name. ' +
      (matches ? '请核实旧安装路径，使用 --upgrade 预览迁移或配合 --remove 移除旧条目。' : '同名配置不匹配，请手动核对，未覆盖原配置。'))
  }
  const change = remove ? (current ? 'remove' : 'none') : moved ? 'upgrade' : current ? 'none' : 'add'
  const plan = { host, path, change, name, entry, previousCli,
    ...(raw !== undefined && change !== 'none' ? { backupHint: '写入前需使用系统凭证库或既有 IMGGEN_VAULT_KEY 加密备份。如果不可用，可在客户端手动导入。' } : {}),
    ...(desktop ? {
      scope: 'user', disabled: flag === true,
      ...(!remove && { next: !apply && change !== 'none' ? '仅预览，尚未写入。确认目标后用 --apply 写入。'
        : '请在 WorkBuddy 的「我的 MCP」核对服务，按提示信任并启用。新建任务后通过该连接器调用 status 验证。' }),
    } : {}) }
  if (!apply || change === 'none') return { ...plan, changed: false }
  const edited = applyEdits(text, modify(text, ['mcpServers', name], remove ? undefined : expected, {
    formattingOptions: { insertSpaces: true, tabSize: 2, eol: text.includes('\r\n') ? '\r\n' : '\n' },
  }))
  const after = (raw?.startsWith('\uFEFF') ? '\uFEFF' : '') + edited
  if (remove) delete servers[name]
  else servers[name] = expected
  config.mcpServers = servers
  if (!isDeepStrictEqual(readConfiguration(edited), config)) throw new Error('无法安全更新配置，请在客户端手动导入。')
  await controlledDir(root, folder)
  let backup: string | undefined
  if (raw !== undefined) {
    backup = join(home, 'backups', host + '-' + randomUUID() + '.enc')
    const snapshot = JSON.stringify({ path, raw, after })
    if (Buffer.byteLength(snapshot) > 720 * 1024) throw new Error('Configuration too large to back up safely. Use generic mode.')
    try { await saveSecret(backup, snapshot) }
    catch (e) { throw new Error('无法加密备份，未修改客户端配置。请检查凭证库，或使用 generic 手动导入。' + (e instanceof Error ? e.message : '')) }
  }
  if (await optionalText(path) !== raw) throw new Error('Configuration changed during setup. Review again.')
  await rejectLink(path)
  await atomicText(path, after)
  return { ...plan, changed: true, backup }
}
