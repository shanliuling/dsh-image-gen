/** The agent may propose only plain UI values. Never accept an endpoint,
 * credential, arbitrary JSON body, protocol template or channel identifier. */
export const parameterOptions = {
  editFormat: ['multipart', 'jsonImageUrlArray', 'formReferenceImages', 'siliconflowJson', 'openrouterJson'],
  editSizeMode: ['auto', 'selected'],
  outputFormat: ['jpeg', 'png'],
  background: ['opaque', 'transparent'],
  generationQuality: ['auto', 'low', 'medium', 'high', 'standard', 'hd'],
  resolution: ['480p', '720p', '1080p', '480P', '720P', '1080P'],
  googleNative: [true, false],
  watermark: [true, false],
  prompt_extend: [true, false],
} as const

export type Parameter = keyof typeof parameterOptions | 'model' | 'editModel' | 'seed'
export type ParameterChanges = Partial<Record<Parameter, string | number | boolean>>

export function allowedParameters(mode: 'image' | 'video', provider: string): Parameter[] {
  if (mode === 'video') return provider === 'dashscope' ? ['model', 'resolution', 'prompt_extend', 'seed'] : ['model']
  if (provider === 'openai-compat') return ['model', 'editModel', 'editFormat', 'editSizeMode', 'generationQuality']
  if (provider === 'seedream') return ['model', 'outputFormat', 'background', 'watermark']
  return provider === 'google' ? ['model', 'googleNative'] : ['model']
}

export function isModelId(value: unknown): value is string {
  return typeof value === 'string' && /^[\w][\w.:/-]{0,119}$/.test(value)
    && !/(?:^|[/:])(?:sk-|AIza|ghp_|Bearer)|:\/\/|\.{2}/i.test(value)
}

export function validParameter(key: string, value: unknown): boolean {
  if (key === 'model' || key === 'editModel') return isModelId(value)
  if (key === 'seed') return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 2147483647
  return Object.hasOwn(parameterOptions, key) && (parameterOptions[key as keyof typeof parameterOptions] as readonly unknown[]).includes(value)
}

export function parseUpdate(raw: unknown): { request: string; changes: ParameterChanges } {
  const { request, changes } = (raw ?? {}) as { request?: unknown; changes?: unknown }
  if (typeof request !== 'string' || !/^[a-f0-9-]{36}$/i.test(request) || typeof changes !== 'object' ||
    !changes || Array.isArray(changes) || !Object.keys(changes).length ||
    !Object.entries(changes).every(([k, v]) => validParameter(k, v))) throw new Error('Invalid parameter proposal')
  return { request, changes: changes as ParameterChanges }
}
