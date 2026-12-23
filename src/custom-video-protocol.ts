/**
 * Declarative JSON request/response template engine for custom async HTTP video APIs.
 * Browser-safe: must not import Node built-ins because both Host and Client bundles import it.
 */

export interface CustomVideoProtocol {
  submitPath?: string
  sizeMap?: Record<string, string>
  submitBody?: Record<string, unknown>
  taskIdPath?: string
  pollMethod?: 'GET' | 'POST'
  pollPath?: string
  pollBody?: Record<string, unknown>
  statusPath?: string
  errorPath?: string
  videoUrlPath?: string
  downloadPath?: string
}

export interface CustomVideoTemplateVars {
  model: string
  prompt: string
  size?: string
  ratio?: string
  width?: number
  height?: number
  seconds?: number
  secondsText?: string
  firstFrame?: string
  lastFrame?: string
  reference?: string
  images?: readonly string[]
}

const ALLOWED_KEYS = new Set([
  'submitPath',
  'sizeMap',
  'submitBody',
  'taskIdPath',
  'pollMethod',
  'pollPath',
  'pollBody',
  'statusPath',
  'errorPath',
  'videoUrlPath',
  'downloadPath',
])

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const SUBMIT_PATH_RE = /^[A-Za-z0-9._/-]{1,128}$/
const ID_PATH_REMAINDER_RE = /^[A-Za-z0-9._/-]{0,128}$/
const DOT_PATH_RE = /^[A-Za-z0-9_.-]{1,128}$/
const MAX_BODY_BYTES = 16_384
const MAX_BODY_DEPTH = 10

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function assertSafeTree(value: unknown, depth: number): void {
  if (depth > MAX_BODY_DEPTH) throw new Error('Custom video protocol JSON exceeds maximum nesting depth (10)')
  if (Array.isArray(value)) {
    for (const item of value) assertSafeTree(item, depth + 1)
    return
  }
  if (!isPlainObject(value)) return
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) throw new Error(`Custom video protocol JSON forbids key "${key}"`)
    assertSafeTree(value[key], depth + 1)
  }
}

function validateSubmitPath(raw: unknown, field: string): string | undefined {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw !== 'string') throw new Error(`Custom video protocol field "${field}" must be a string`)
  const normalized = raw.trim().replace(/^\/+/, '')
  if (normalized.length === 0) return undefined
  if (
    !SUBMIT_PATH_RE.test(normalized)
    || normalized.includes('..')
    || normalized.includes('://')
    || normalized.includes('?')
    || normalized.includes('#')
    || normalized.includes('{{')
  ) {
    throw new Error(`Custom video protocol field "${field}" must be a safe relative path without "..", query, scheme, or placeholders`)
  }
  return normalized
}

function validateIdPath(raw: unknown, field: string): string | undefined {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw !== 'string') throw new Error(`Custom video protocol field "${field}" must be a string`)
  const normalized = raw.trim().replace(/^\/+/, '')
  if (normalized.length === 0) return undefined
  if (
    normalized.length > 128
    || normalized.includes('..')
    || normalized.includes('://')
    || normalized.includes('?')
    || normalized.includes('#')
  ) {
    throw new Error(`Custom video protocol field "${field}" must be a safe relative path`)
  }
  const remainder = normalized.replaceAll('{{id}}', '')
  if (remainder.includes('{{') || remainder.includes('}}') || !ID_PATH_REMAINDER_RE.test(remainder)) {
    throw new Error(`Custom video protocol field "${field}" may only use the {{id}} placeholder`)
  }
  return normalized
}

function validateDotPath(raw: unknown, field: string): string | undefined {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw !== 'string') throw new Error(`Custom video protocol field "${field}" must be a string`)
  const trimmed = raw.trim()
  if (trimmed.length === 0) return undefined
  if (!DOT_PATH_RE.test(trimmed)) {
    throw new Error(`Custom video protocol field "${field}" must be a valid dot-separated path`)
  }
  const segments = trimmed.split('.')
  if (segments.some(seg => seg.length === 0 || FORBIDDEN_KEYS.has(seg))) {
    throw new Error(`Custom video protocol field "${field}" contains an empty or forbidden segment`)
  }
  return trimmed
}

function validatePollMethod(raw: unknown): 'GET' | 'POST' | undefined {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw !== 'string') throw new Error('Custom video protocol field "pollMethod" must be "GET" or "POST"')
  const upper = raw.trim().toUpperCase()
  if (upper.length === 0) return undefined
  if (upper !== 'GET' && upper !== 'POST') {
    throw new Error('Custom video protocol field "pollMethod" must be "GET" or "POST"')
  }
  return upper
}

function validateBodyTemplate(raw: unknown, field: string): Record<string, unknown> | undefined {
  if (raw === undefined || raw === null) return undefined
  if (!isPlainObject(raw)) throw new Error(`Custom video protocol field "${field}" must be a JSON object`)
  if (Object.keys(raw).length === 0) return undefined
  assertSafeTree(raw, 0)
  const serialized = JSON.stringify(raw)
  if (serialized.length > MAX_BODY_BYTES) {
    throw new Error(`Custom video protocol field "${field}" exceeds maximum size (${String(MAX_BODY_BYTES)} bytes)`)
  }
  return JSON.parse(serialized) as Record<string, unknown>
}

const RATIO_KEY_RE = /^\d+:\d+$/
const PIXEL_SIZE_RE = /^(\d{2,5})x(\d{2,5})$/i
const CONTROL_CHAR_RE = /[\r\n\0-\x1f]/

function validateSizeMap(raw: unknown): Record<string, string> | undefined {
  if (raw === undefined || raw === null) return undefined
  if (!isPlainObject(raw)) throw new Error('Custom video protocol field "sizeMap" must be a JSON object')
  const entries = Object.entries(raw)
  if (entries.length === 0) return undefined
  if (entries.length > 20) throw new Error('Custom video protocol field "sizeMap" may define at most 20 ratios')
  const out: Record<string, string> = {}
  for (const [ratio, valueRaw] of entries) {
    const cleanRatio = ratio.trim()
    if (FORBIDDEN_KEYS.has(cleanRatio) || !RATIO_KEY_RE.test(cleanRatio)) {
      throw new Error(`Custom video protocol sizeMap ratio key "${ratio}" must look like "16:9"`)
    }
    if (typeof valueRaw !== 'string') {
      throw new Error(`Custom video protocol sizeMap["${cleanRatio}"] must be a string`)
    }
    const cleanVal = valueRaw.trim()
    if (
      cleanVal.length === 0
      || cleanVal.length > 64
      || cleanVal.includes('{{')
      || cleanVal.includes('}}')
      || CONTROL_CHAR_RE.test(cleanVal)
    ) {
      throw new Error(`Custom video protocol sizeMap["${cleanRatio}"] must be a safe non-empty string (1-64 chars) without placeholders`)
    }
    const pixelMatch = PIXEL_SIZE_RE.exec(cleanVal)
    out[cleanRatio] = pixelMatch ? `${pixelMatch[1]!}x${pixelMatch[2]!}` : cleanVal
  }
  return Object.keys(out).length === 0 ? undefined : out
}

/** Validate and normalize a declarative custom async video protocol object. */
export function validateCustomVideoProtocol(raw: unknown): CustomVideoProtocol | undefined {
  if (raw === undefined || raw === null) return undefined
  if (!isPlainObject(raw)) throw new Error('Custom video protocol must be a JSON object')
  const keys = Object.keys(raw)
  if (keys.length === 0) return undefined
  for (const key of keys) {
    if (!ALLOWED_KEYS.has(key)) {
      throw new Error(`Custom video protocol contains unsupported key "${key}"`)
    }
  }
  const submitPath = validateSubmitPath(raw.submitPath, 'submitPath')
  const sizeMap = validateSizeMap(raw.sizeMap)
  const submitBody = validateBodyTemplate(raw.submitBody, 'submitBody')
  const taskIdPath = validateDotPath(raw.taskIdPath, 'taskIdPath')
  const pollMethod = validatePollMethod(raw.pollMethod)
  const pollPath = validateIdPath(raw.pollPath, 'pollPath')
  const pollBody = validateBodyTemplate(raw.pollBody, 'pollBody')
  const statusPath = validateDotPath(raw.statusPath, 'statusPath')
  const errorPath = validateDotPath(raw.errorPath, 'errorPath')
  const videoUrlPath = validateDotPath(raw.videoUrlPath, 'videoUrlPath')
  const downloadPath = validateIdPath(raw.downloadPath, 'downloadPath')

  const result: CustomVideoProtocol = {
    ...(submitPath !== undefined ? { submitPath } : {}),
    ...(sizeMap !== undefined ? { sizeMap } : {}),
    ...(submitBody !== undefined ? { submitBody } : {}),
    ...(taskIdPath !== undefined ? { taskIdPath } : {}),
    ...(pollMethod !== undefined ? { pollMethod } : {}),
    ...(pollPath !== undefined ? { pollPath } : {}),
    ...(pollBody !== undefined ? { pollBody } : {}),
    ...(statusPath !== undefined ? { statusPath } : {}),
    ...(errorPath !== undefined ? { errorPath } : {}),
    ...(videoUrlPath !== undefined ? { videoUrlPath } : {}),
    ...(downloadPath !== undefined ? { downloadPath } : {}),
  }
  return Object.keys(result).length === 0 ? undefined : result
}

function resolveExactToken(token: string, vars: CustomVideoTemplateVars): { matched: boolean; value: unknown } {
  switch (token) {
    case '{{model}}': return { matched: true, value: vars.model.length > 0 ? vars.model : undefined }
    case '{{prompt}}': return { matched: true, value: vars.prompt }
    case '{{size}}': return { matched: true, value: vars.size && vars.size.length > 0 ? vars.size : undefined }
    case '{{ratio}}': return { matched: true, value: vars.ratio && vars.ratio.length > 0 ? vars.ratio : undefined }
    case '{{width}}': return { matched: true, value: vars.width }
    case '{{height}}': return { matched: true, value: vars.height }
    case '{{seconds}}': return { matched: true, value: vars.seconds }
    case '{{seconds_str}}': return { matched: true, value: vars.secondsText && vars.secondsText.length > 0 ? vars.secondsText : undefined }
    case '{{firstFrame}}':
    case '{{first_frame}}': return { matched: true, value: vars.firstFrame && vars.firstFrame.length > 0 ? vars.firstFrame : undefined }
    case '{{lastFrame}}':
    case '{{last_frame}}': return { matched: true, value: vars.lastFrame && vars.lastFrame.length > 0 ? vars.lastFrame : undefined }
    case '{{reference}}': return { matched: true, value: vars.reference && vars.reference.length > 0 ? vars.reference : undefined }
    case '{{images}}': return { matched: true, value: vars.images && vars.images.length > 0 ? [...vars.images] : undefined }
    default: return { matched: false, value: undefined }
  }
}

function interpolateScalars(text: string, vars: CustomVideoTemplateVars): string {
  return text.replace(/\{\{(model|prompt|size|ratio|width|height|seconds|seconds_str)\}\}/g, (_match, key: string) => {
    switch (key) {
      case 'model': return vars.model
      case 'prompt': return vars.prompt
      case 'size': return vars.size ?? ''
      case 'ratio': return vars.ratio ?? ''
      case 'width': return vars.width !== undefined ? String(vars.width) : ''
      case 'height': return vars.height !== undefined ? String(vars.height) : ''
      case 'seconds': return vars.seconds !== undefined ? String(vars.seconds) : ''
      case 'seconds_str': return vars.secondsText ?? ''
      default: return ''
    }
  })
}

function renderValue(value: unknown, vars: CustomVideoTemplateVars): unknown {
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

/** Render a validated video submit JSON body template with typed placeholders. */
export function renderCustomVideoBody(
  template: Record<string, unknown>,
  vars: CustomVideoTemplateVars,
): Record<string, unknown> {
  return renderValue(template, vars) as Record<string, unknown>
}

function renderPollValue(value: unknown, id: string): unknown {
  if (typeof value === 'string') {
    return value === '{{id}}' ? id : value.replaceAll('{{id}}', id)
  }
  if (Array.isArray(value)) {
    return value.map(item => renderPollValue(item, id))
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(key)) continue
      out[key] = renderPollValue(entry, id)
    }
    return out
  }
  return value
}

/** Render a validated video poll POST JSON body template replacing `{{id}}`. */
export function renderCustomVideoPollBody(
  template: Record<string, unknown>,
  id: string,
): Record<string, unknown> {
  return renderPollValue(template, id) as Record<string, unknown>
}

/** Resolve a validated relative video endpoint path against baseURL without leaving its origin. */
export function customVideoEndpoint(baseURL: string, relativePath: string, id?: string): string {
  let base: URL
  try {
    base = new URL(baseURL.trim())
  } catch {
    throw new Error('Video endpoint must be an absolute URL')
  }
  const host = base.hostname.toLowerCase()
  const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
  if (base.protocol !== 'https:' && !(base.protocol === 'http:' && isLoopback)) {
    throw new Error('Custom video API requires HTTPS (HTTP is allowed only for localhost/127.0.0.1)')
  }
  if (base.username || base.password) {
    throw new Error('Custom video API base URL must not contain embedded credentials')
  }
  const cleanPath = id === undefined
    ? validateSubmitPath(relativePath, 'path')
    : validateIdPath(relativePath, 'path')
  if (!cleanPath) throw new Error('Custom video endpoint path must not be empty')
  if (cleanPath.includes('{{id}}') && (!id || id.length === 0)) {
    throw new Error('Custom video endpoint path requires a non-empty task id')
  }
  const substituted = id === undefined ? cleanPath : cleanPath.replaceAll('{{id}}', encodeURIComponent(id))
  const normalizedBase = base.href.endsWith('/') ? base.href : `${base.href}/`
  const resolved = new URL(substituted, normalizedBase)
  if (resolved.origin !== base.origin) {
    throw new Error('Custom video endpoint path must stay on the same origin as baseURL')
  }
  return resolved.toString()
}

/** Walk a dot-separated path safely without accessing prototype properties. */
export function readSafeDotPath(root: unknown, dotPath: string): unknown {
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

function collectTemplateStrings(value: unknown, out: string[]): void {
  if (typeof value === 'string') {
    out.push(value)
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) collectTemplateStrings(item, out)
    return
  }
  if (isPlainObject(value)) {
    for (const entry of Object.values(value)) collectTemplateStrings(entry, out)
  }
}

/**
 * Derive frame and reference-image capabilities directly from a declarative
 * custom video submit body so the workbench and validation stay in sync.
 */
export function customVideoProtocolCapabilities(
  protocol?: CustomVideoProtocol,
): { frames: 'none' | 'first' | 'first-last'; reference: boolean } | undefined {
  if (!protocol?.submitBody) return undefined
  const strings: string[] = []
  collectTemplateStrings(protocol.submitBody, strings)
  const has = (token: string) => strings.includes(token)
  const hasImages = has('{{images}}')
  const hasFirst = has('{{firstFrame}}') || has('{{first_frame}}') || hasImages
  const hasLast = has('{{lastFrame}}') || has('{{last_frame}}') || hasImages
  const hasReference = has('{{reference}}') || hasImages
  const frames: 'none' | 'first' | 'first-last' = hasFirst && hasLast ? 'first-last' : hasFirst ? 'first' : 'none'
  if (frames === 'none' && !hasReference) return undefined
  return { frames, reference: hasReference }
}
