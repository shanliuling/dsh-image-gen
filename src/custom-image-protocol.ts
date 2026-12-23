/**
 * Declarative JSON request/response template engine for custom HTTP image APIs.
 * Browser-safe: must not import Node built-ins because both Host and Client bundles import it.
 */

export interface CustomImageProtocol {
  generatePath?: string
  generateBody?: Record<string, unknown>
  editPath?: string
  editBody?: Record<string, unknown>
  responseUrlPath?: string
  responseB64Path?: string
}

export interface CustomImageTemplateVars {
  model: string
  prompt: string
  size?: string
  ratio?: string
  width?: number
  height?: number
  quality?: string
  image?: string
  images?: readonly string[]
}

const ALLOWED_KEYS = new Set([
  'generatePath',
  'generateBody',
  'editPath',
  'editBody',
  'responseUrlPath',
  'responseB64Path',
])

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const RELATIVE_PATH_RE = /^[A-Za-z0-9._/-]{1,128}$/
const DOT_PATH_RE = /^[A-Za-z0-9_.-]{1,128}$/
const MAX_BODY_BYTES = 16_384
const MAX_BODY_DEPTH = 10

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function assertSafeTree(value: unknown, depth: number): void {
  if (depth > MAX_BODY_DEPTH) throw new Error('Custom protocol JSON exceeds maximum nesting depth (10)')
  if (Array.isArray(value)) {
    for (const item of value) assertSafeTree(item, depth + 1)
    return
  }
  if (!isPlainObject(value)) return
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) throw new Error(`Custom protocol JSON forbids key "${key}"`)
    assertSafeTree(value[key], depth + 1)
  }
}

function validateRelativePath(raw: unknown, field: string): string | undefined {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw !== 'string') throw new Error(`Custom protocol field "${field}" must be a string`)
  const normalized = raw.trim().replace(/^\/+/, '')
  if (normalized.length === 0) return undefined
  if (
    !RELATIVE_PATH_RE.test(normalized)
    || normalized.includes('..')
    || normalized.includes('://')
    || normalized.includes('?')
    || normalized.includes('#')
  ) {
    throw new Error(`Custom protocol field "${field}" must be a safe relative path without "..", query, or scheme`)
  }
  return normalized
}

function validateDotPath(raw: unknown, field: string): string | undefined {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw !== 'string') throw new Error(`Custom protocol field "${field}" must be a string`)
  const trimmed = raw.trim()
  if (trimmed.length === 0) return undefined
  if (!DOT_PATH_RE.test(trimmed)) {
    throw new Error(`Custom protocol field "${field}" must be a valid dot-separated path`)
  }
  const segments = trimmed.split('.')
  if (segments.some(seg => seg.length === 0 || FORBIDDEN_KEYS.has(seg))) {
    throw new Error(`Custom protocol field "${field}" contains an empty or forbidden segment`)
  }
  return trimmed
}

function validateBodyTemplate(raw: unknown, field: string): Record<string, unknown> | undefined {
  if (raw === undefined || raw === null) return undefined
  if (!isPlainObject(raw)) throw new Error(`Custom protocol field "${field}" must be a JSON object`)
  if (Object.keys(raw).length === 0) return undefined
  assertSafeTree(raw, 0)
  const serialized = JSON.stringify(raw)
  if (serialized.length > MAX_BODY_BYTES) {
    throw new Error(`Custom protocol field "${field}" exceeds maximum size (${String(MAX_BODY_BYTES)} bytes)`)
  }
  return JSON.parse(serialized) as Record<string, unknown>
}

/** Validate and normalize a declarative custom image protocol object. */
export function validateCustomImageProtocol(raw: unknown): CustomImageProtocol | undefined {
  if (raw === undefined || raw === null) return undefined
  if (!isPlainObject(raw)) throw new Error('Custom protocol must be a JSON object')
  const keys = Object.keys(raw)
  if (keys.length === 0) return undefined
  for (const key of keys) {
    if (!ALLOWED_KEYS.has(key)) {
      throw new Error(`Custom protocol contains unsupported key "${key}"`)
    }
  }
  const generatePath = validateRelativePath(raw.generatePath, 'generatePath')
  const generateBody = validateBodyTemplate(raw.generateBody, 'generateBody')
  const editPath = validateRelativePath(raw.editPath, 'editPath')
  const editBody = validateBodyTemplate(raw.editBody, 'editBody')
  const responseUrlPath = validateDotPath(raw.responseUrlPath, 'responseUrlPath')
  const responseB64Path = validateDotPath(raw.responseB64Path, 'responseB64Path')

  const result: CustomImageProtocol = {
    ...(generatePath !== undefined ? { generatePath } : {}),
    ...(generateBody !== undefined ? { generateBody } : {}),
    ...(editPath !== undefined ? { editPath } : {}),
    ...(editBody !== undefined ? { editBody } : {}),
    ...(responseUrlPath !== undefined ? { responseUrlPath } : {}),
    ...(responseB64Path !== undefined ? { responseB64Path } : {}),
  }
  return Object.keys(result).length === 0 ? undefined : result
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a)
  let y = Math.abs(b)
  while (y !== 0) {
    const t = y
    y = x % y
    x = t
  }
  return x || 1
}

/** Extract integer width, height, and reduced aspect ratio from a size string. */
export function parseImageDimensions(size?: string): { width?: number; height?: number; ratio?: string } {
  const trimmed = size?.trim()
  if (!trimmed) return {}
  const pixels = /^(\d+)\s*[xX*\u00d7]\s*(\d+)$/.exec(trimmed)
  if (pixels) {
    const width = Number(pixels[1])
    const height = Number(pixels[2])
    if (width > 0 && height > 0) {
      const divisor = gcd(width, height)
      return { width, height, ratio: `${String(width / divisor)}:${String(height / divisor)}` }
    }
    return {}
  }
  if (/^\d+:\d+$/.test(trimmed)) {
    return { ratio: trimmed }
  }
  return {}
}

function resolveExactToken(token: string, vars: CustomImageTemplateVars): { matched: boolean; value: unknown } {
  switch (token) {
    case '{{model}}': return { matched: true, value: vars.model.length > 0 ? vars.model : undefined }
    case '{{prompt}}': return { matched: true, value: vars.prompt }
    case '{{size}}': return { matched: true, value: vars.size && vars.size.length > 0 ? vars.size : undefined }
    case '{{ratio}}': return { matched: true, value: vars.ratio && vars.ratio.length > 0 ? vars.ratio : undefined }
    case '{{width}}': return { matched: true, value: vars.width }
    case '{{height}}': return { matched: true, value: vars.height }
    case '{{quality}}': return { matched: true, value: vars.quality && vars.quality.length > 0 ? vars.quality : undefined }
    case '{{image}}': return { matched: true, value: vars.image && vars.image.length > 0 ? vars.image : undefined }
    case '{{images}}': return { matched: true, value: vars.images && vars.images.length > 0 ? [...vars.images] : undefined }
    default: return { matched: false, value: undefined }
  }
}

function interpolateScalars(text: string, vars: CustomImageTemplateVars): string {
  return text.replace(/\{\{(model|prompt|size|ratio|width|height|quality)\}\}/g, (_match, key: string) => {
    switch (key) {
      case 'model': return vars.model
      case 'prompt': return vars.prompt
      case 'size': return vars.size ?? ''
      case 'ratio': return vars.ratio ?? ''
      case 'width': return vars.width !== undefined ? String(vars.width) : ''
      case 'height': return vars.height !== undefined ? String(vars.height) : ''
      case 'quality': return vars.quality ?? ''
      default: return ''
    }
  })
}

function renderValue(value: unknown, vars: CustomImageTemplateVars): unknown {
  if (typeof value === 'string') {
    const exact = resolveExactToken(value, vars)
    if (exact.matched) return exact.value
    return interpolateScalars(value, vars)
  }
  if (Array.isArray(value)) {
    const mapped: unknown[] = []
    for (const item of value) {
      const rendered = renderValue(item, vars)
      if (rendered !== undefined) mapped.push(rendered)
    }
    return mapped
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(key)) continue
      const rendered = renderValue(entry, vars)
      if (rendered !== undefined) out[key] = rendered
    }
    return out
  }
  return value
}

/** Render a validated JSON body template with typed placeholder substitution. */
export function renderCustomImageBody(
  template: Record<string, unknown>,
  vars: CustomImageTemplateVars,
): Record<string, unknown> {
  return renderValue(template, vars) as Record<string, unknown>
}

/** Resolve a validated relative endpoint path against baseURL without leaving its origin. */
export function customImageEndpoint(baseURL: string, relativePath: string): string {
  let base: URL
  try {
    base = new URL(baseURL.trim())
  } catch {
    throw new Error('Image endpoint must be an absolute URL')
  }
  const host = base.hostname.toLowerCase()
  const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
  if (base.protocol !== 'https:' && !(base.protocol === 'http:' && isLoopback)) {
    throw new Error('Custom image API requires HTTPS (HTTP is allowed only for localhost/127.0.0.1)')
  }
  if (base.username || base.password) {
    throw new Error('Custom image API base URL must not contain embedded credentials')
  }
  const cleanPath = validateRelativePath(relativePath, 'path')
  if (!cleanPath) throw new Error('Custom image endpoint path must not be empty')
  const normalizedBase = base.href.endsWith('/') ? base.href : `${base.href}/`
  const resolved = new URL(cleanPath, normalizedBase)
  if (resolved.origin !== base.origin) {
    throw new Error('Custom image endpoint path must stay on the same origin as baseURL')
  }
  return resolved.toString()
}

function readDotPath(root: unknown, dotPath: string): unknown {
  const segments = dotPath.split('.')
  let current: unknown = root
  for (const segment of segments) {
    if (FORBIDDEN_KEYS.has(segment)) return undefined
    if (current === null || typeof current !== 'object') return undefined
    if (Array.isArray(current)) {
      if (!/^\d+$/.test(segment)) return undefined
      current = current[Number(segment)]
    } else {
      if (!Object.prototype.hasOwnProperty.call(current, segment)) return undefined
      current = (current as Record<string, unknown>)[segment]
    }
  }
  return current
}

/** Extract an image url or base64 payload using optional custom dot-paths. */
export function extractCustomImage(
  payload: unknown,
  protocol?: CustomImageProtocol,
): { url?: string; b64_json?: string; mime_type?: string } | undefined {
  if (!protocol) return undefined
  if (protocol.responseB64Path) {
    const raw = readDotPath(payload, protocol.responseB64Path)
    if (typeof raw === 'string' && raw.length > 0) {
      const dataUrl = /^data:([^;,]+);base64,(.+)$/s.exec(raw)
      if (dataUrl) {
        return { b64_json: dataUrl[2]!, mime_type: dataUrl[1]! }
      }
      return { b64_json: raw }
    }
  }
  if (protocol.responseUrlPath) {
    const raw = readDotPath(payload, protocol.responseUrlPath)
    if (typeof raw === 'string' && raw.length > 0) {
      return { url: raw }
    }
  }
  return undefined
}

function containsToken(value: unknown, token: string): boolean {
  if (typeof value === 'string') return value.includes(token)
  if (Array.isArray(value)) return value.some(item => containsToken(item, token))
  if (isPlainObject(value)) return Object.values(value).some(entry => containsToken(entry, token))
  return false
}

/** True when a channel declares at least one non-empty custom image protocol field. */
export function hasCustomImageProtocol(protocol?: CustomImageProtocol): protocol is CustomImageProtocol {
  if (!protocol) return false
  try {
    return validateCustomImageProtocol(protocol) !== undefined
  } catch {
    return false
  }
}

/** Check whether a declarative image JSON body template references a placeholder token. */
export function customImageProtocolUsesToken(
  body: Record<string, unknown> | undefined,
  token: string,
): boolean {
  if (!body) return false
  return containsToken(body, token)
}

/** Editing on a custom-protocol image channel requires an explicit `editBody` template. */
export function customImageProtocolSupportsEditing(protocol?: CustomImageProtocol): boolean {
  return protocol?.editBody !== undefined
}
