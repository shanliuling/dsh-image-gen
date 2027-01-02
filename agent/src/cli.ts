#!/usr/bin/env node
import { mkdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { detectedDirectory } from './storage.js'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import { cleanError, configure } from './channels.js'
import { parseJson } from './files.js'
import { allFailed } from './image-tasks.js'
import { invoke, tools, version } from './tools.js'
import { configureWorkspace } from './workspaces.js'
import { withOutput } from './storage.js'

declare const __BUILD_ID__: string
async function input(raw: string | undefined) {
  if (raw !== '-') return parseJson(raw ?? '{}')
  let data = ''
  process.stdin.setEncoding('utf8')
  for await (const part of process.stdin) {
    data += part
    if (data.length > 1024 * 1024) throw new Error('Input exceeds 1 MiB.')
  }
  return parseJson(data)
}

async function main() {
  const { values, positionals: [command, arg, ...rest] } = parseArgs({
    options: {
      workspace: { type: 'string' }, host: { type: 'string' },
      'no-open': { type: 'boolean' }, restore: { type: 'string' },
      'no-preview': { type: 'boolean' }, ui: { type: 'string' },
      upgrade: { type: 'boolean' }, apply: { type: 'boolean' }, remove: { type: 'boolean' }, default: { type: 'boolean' },
      help: { type: 'boolean' }, version: { type: 'boolean' },
    }, allowPositionals: true,
  })
  if (values.version) return { version, buildId: __BUILD_ID__ }
  if (!command || values.help || command === 'help') {
    if (arg && Object.hasOwn(tools, arg)) return z.toJSONSchema(tools[arg as keyof typeof tools].schema, { io: 'input' })
    return {
      version,
      usage: [
        'settings | workbench [canvas|inspiration|gallery|favorites|video-studio] [--no-open] [--workspace PATH]',
        'setup --host pi|workbuddy|qoder|generic --workspace PATH [--upgrade] [--remove | --restore BACKUP] [--apply]',
        'setup --host workbuddy-desktop [--workspace ABSOLUTE_PATH] [--upgrade] [--remove | --restore BACKUP] [--apply]',
        'configure CHANNEL.json [--default] [--apply]',
        'mcp [--workspace PATH] [--ui auto|browser] [--no-preview]',
        'TOOL [JSON or - for stdin] [--workspace PATH]',
        'help TOOL',
      ], tools: Object.keys(tools),
    }
  }
  if (rest.length || ((command === 'setup' || command === 'mcp') && arg)) throw new Error('Unexpected arguments.')
  if (command === 'setup') {
    const { setup } = await import('./setup.js')
    return setup(values.host, values.workspace, !!values.apply, !!values.remove, values.restore, !!values.upgrade)
  }
  if (command === 'configure') {
    if (!arg) throw new Error('Pass a channel JSON file without a key.')
    return configure(parseJson(await readFile(arg, 'utf8')), !!values.default, !!values.apply)
  }
  const workspace = values.workspace ?? join(homedir(), 'dsh-image-gen-agent')
  if (!values.workspace) await mkdir(workspace, { recursive: true, mode: 0o700 })
  const root = workspace && await detectedDirectory(resolve(workspace))
  if (!root) throw new Error('Select a dedicated local project directory.')
  configureWorkspace(root, !!values.workspace)
  if (command === 'settings' || command === 'workbench') {
    if (arg && !['canvas', 'inspiration', 'gallery', 'favorites', 'video-studio'].includes(arg))
      throw new Error('Unknown page. See help for available tabs.')
    const { openSettings } = await import('./settings.js')
    return openSettings(root, true, !!values['no-open'], command === 'settings' ? 'settings' : arg ?? 'canvas')
  }
  if (command === 'mcp') {
    const ui = z.enum(['auto', 'browser']).default('auto').parse(values.ui)
    const { serve } = await import('./mcp.js')
    await serve(root, { ui, previews: !values['no-preview'] })
    return
  }
  const args = await input(arg)
  const kind = command === 'generate_video' ? 'videos' : ['generate_image','generate_images','edit_image'].includes(command) ? 'images' : undefined
  const result = await withOutput({ root, source: '启动时绑定的项目', fallback: !values.workspace }, kind,
    () => invoke(command, args, root, new AbortController().signal))
  if (command === 'generate_images' && allFailed(result as Record<string, unknown>)) process.exitCode = 1
  return result
}

try {
  const result = await main()
  if (result !== undefined) console.log(JSON.stringify(result, null, 2))
} catch (e) {
  console.error(cleanError(e))
  process.exitCode = 1
}
