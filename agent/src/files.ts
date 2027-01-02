import { randomUUID } from 'node:crypto'
import { lstat, mkdir, open, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { detectImageMediaType } from './engine.js'

export const home = join(homedir(), '.dsh-image-gen-agent')
export const maxBytes = 32 * 1024 * 1024

export async function optionalText(path: string) {
  try { return await readFile(path, 'utf8') }
  catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw e
  }
}

export function parseJson(raw: string): unknown {
  try { return JSON.parse(raw.replace(/^\uFEFF/, '')) }
  catch { throw new Error('Invalid JSON. Use UTF-8 JSON without comments or trailing commas.') }
}

export async function atomicJson(path: string, value: unknown) {
  await atomicText(path, JSON.stringify(value, null, 2) + '\n')
}

export async function atomicText(path: string, value: string) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  const temp = path + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(temp, value, { flag: 'wx', mode: 0o600 })
    await rename(temp, path)
  }
  finally { await rm(temp, { force: true }) }
}

export async function controlledDir(root: string, ...parts: string[]) {
  let dir = await realpath(root)
  for (const part of parts) {
    dir = join(dir, part)
    try { await mkdir(dir, { mode: 0o700 }) }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e }
    const stat = await lstat(dir)
    if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error('Expected a directory without symlinks: ' + dir)
  }
  return dir
}

function inside(root: string, path: string) {
  const rel = relative(root, path)
  if (!rel || rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) {
    throw new Error('Reference image must be inside the selected workspace.')
  }
}

const assetPattern = /^image-[a-f0-9-]{36}\.(png|jpeg|webp|gif)$/
export function assetPath(root: string, ref: string) {
  return assetPattern.test(ref) ? join(root, 'image-gen', 'images', ref) : resolve(root, ref)
}
export const referenceDescription = 'An assetId returned by this workspace (including gallery: ids), or an authorized image file inside it.'

export async function reference(root: string, ref: string) {
  const file = assetPath(root, ref)
  inside(root, file)
  const path = await realpath(file)
  inside(root, path)
  const stat = await lstat(path)
  if (!stat.isFile() || stat.size > maxBytes) throw new Error('Expected an image file of at most 32 MiB.')
  const handle = await open(path, 'r')
  try {
    const data = Buffer.alloc(stat.size)
    let offset = 0
    while (offset < data.length) {
      const { bytesRead } = await handle.read(data, offset, data.length - offset)
      if (!bytesRead) throw new Error('Image changed while reading.')
      offset += bytesRead
    }
    const mediaType = detectImageMediaType(data)
    if (!mediaType) throw new Error('Expected PNG, JPEG, GIF or WebP.')
    return { data, mediaType }
  } finally { await handle.close() }
}

export async function saveImage(root: string, dir: string, data: Uint8Array) {
  const mediaType = detectImageMediaType(data)
  if (!mediaType || data.length > maxBytes) throw new Error('Invalid or oversized image response.')
  const assetId = 'image-' + randomUUID() + '.' + mediaType.slice(6)
  const path = join(dir, assetId)
  await writeFile(path, data, { flag: 'wx', mode: 0o600 })
  return { assetId, path, relativePath: relative(root, path), mediaType, bytes: data.length }
}
