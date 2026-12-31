/**
 * Per-provider output parameter capabilities (aspect ratios, quality tiers)
 * and the ratio→wire-size mappings, aligned with vendor docs as of 2026-09:
 *
 * - google (gemini-3.1-flash-image): 14 ratios incl. extremes, 512/1K/2K/4K.
 *   We expose the 10 common ratios; extreme strips (1:4/4:1/1:8/8:1) and the
 *   Flash-only 512 tier stay out (512 breaks when the user switches to a pro
 *   model, and tiny outputs have no real use case here).
 * - openai (gpt-image-2 series, default gpt-image-2.6-flare): any WIDTHxHEIGHT
 *   with 16-divisible edges, ratio within 1:3–3:1, ≤3840x2160; quality
 *   low/medium/high/auto.
 * - seedream: size is either a tier string or exact pixels from the official
 *   tier×ratio table — 1K/1.5K/2K on 5.0 pro/flash (the default since the
 *   2026-11-24 retirement of 5.0/5.0 lite), 2K/3K/4K on the earlier models.
 * - dashscope: qwen-image takes free pixels within 512*512–2048*2048, while
 *   wan2.7-image starts at 768*768 and ends at 2048*2048, ratio 1:8–8:1; no
 *   quality parameter. Studio offers 512 / 1K / 2K for Qwen and drops the
 *   sub-minimum 512 tier for Wan 2.7; 1K keeps the historical mid size and
 *   `standard` is accepted as that same tier.
 * - xai (grok-imagine-image-2.0): NO size parameter at all — aspect_ratio (15
 *   values incl. auto) + resolution 1k/2k.
 * - zhipu (glm-image): 7 recommended sizes (32-divisible, ≤2^22 px); quality
 *   hd only (standard exists on cogview-4, hd works on both).
 * - chatgpt-sub (gpt-image-2.6-flare): the private Codex route accepts the
 *   same size/quality request fields as the public Image API, but may return
 *   different effective dimensions/quality. Treat these options as requests.
 * - grok-sub (grok-imagine-image-2.0): aspect_ratio + resolution 1k/2k.
 * - google-sub (gemini-3.1-flash-image): 10 ratios + imageSize 1K/2K/4K (we expose
 *   standard/HD → default/4K).
 */
import { isDashScopeWan27ImageModel, type CloudImageProvider, type StudioOption, type SubscriptionProvider } from './shared.js'
import { ratioLabel } from './ratio-labels.js'

function ratioOption(value: string): StudioOption {
  return { value, label: ratioLabel(value, 'zh') }
}

/** 16-divisible pixel sizes for the OpenAI-shape free-size contract. */
const OPENAI_SIZE_TABLE: Record<string, string> = {
  '1:1': '1024x1024',
  '3:2': '1536x1024',
  '2:3': '1024x1536',
  '4:3': '1152x864',
  '3:4': '864x1152',
  '16:9': '1536x864',
  '9:16': '864x1536',
}

/** Official Seedream 5.0 tier × ratio table (volcengine docs 82379/1824121). */
const SEEDREAM_SIZE_TABLE: Record<string, Record<string, string>> = {
  '1:1': { '2K': '2048x2048', '3K': '3072x3072', '4K': '4096x4096' },
  '4:3': { '2K': '2304x1728', '3K': '3456x2592', '4K': '4704x3520' },
  '3:4': { '2K': '1728x2304', '3K': '2592x3456', '4K': '3520x4704' },
  '16:9': { '2K': '2848x1600', '3K': '4096x2304', '4K': '5504x3040' },
  '9:16': { '2K': '1600x2848', '3K': '2304x4096', '4K': '3040x5504' },
  '3:2': { '2K': '2496x1664', '3K': '3744x2496', '4K': '4992x3328' },
  '2:3': { '2K': '1664x2496', '3K': '2496x3744', '4K': '3328x4992' },
  '21:9': { '2K': '3136x1344', '3K': '4704x2016', '4K': '6240x2656' },
}

/**
 * Seedream 5.0 pro / flash and 5.5 tier × ratio table (Ark docs, seedream-5-0-pro):
 * these models take 1K / 1.5K / 2K only, within 921600–4624220 pixels.
 */
const SEEDREAM_PRO_SIZE_TABLE: Record<string, Record<string, string>> = {
  '1:1': { '1K': '1024x1024', '1.5K': '1536x1536', '2K': '2048x2048' },
  '4:3': { '1K': '1152x864', '1.5K': '1792x1344', '2K': '2368x1776' },
  '3:4': { '1K': '864x1152', '1.5K': '1344x1792', '2K': '1776x2368' },
  '16:9': { '1K': '1424x800', '1.5K': '2048x1152', '2K': '2816x1584' },
  '9:16': { '1K': '800x1424', '1.5K': '1152x2048', '2K': '1584x2816' },
  '3:2': { '1K': '1248x832', '1.5K': '1872x1248', '2K': '2496x1664' },
  '2:3': { '1K': '832x1248', '1.5K': '1248x1872', '2K': '1664x2496' },
  '21:9': { '1K': '1568x672', '1.5K': '2352x1008', '2K': '3136x1344' },
}

/**
 * qwen-image-3.0 pixel sizes within the documented 512*512–2048*2048 area.
 * 1K is the historical single size the workbench used to send for every
 * request. 512 and 2K are the same ratios at the low and high ends of that
 * area, with a long edge of at most 2048.
 */
const DASHSCOPE_SIZE_TABLE: Record<string, Record<string, string>> = {
  '1:1': { '512': '512x512', '1K': '1024x1024', '2K': '2048x2048' },
  '3:2': { '512': '768x512', '1K': '1536x1024', '2K': '2046x1364' },
  '2:3': { '512': '512x768', '1K': '1024x1536', '2K': '1364x2046' },
  '4:3': { '512': '640x480', '1K': '1152x864', '2K': '2048x1536' },
  '3:4': { '512': '480x640', '1K': '864x1152', '2K': '1536x2048' },
  '4:5': { '512': '512x640', '1K': '1024x1280', '2K': '1600x2000' },
  '5:4': { '512': '640x512', '1K': '1280x1024', '2K': '2000x1600' },
  '16:9': { '512': '720x405', '1K': '1664x928', '2K': '2048x1152' },
  '9:16': { '512': '405x720', '1K': '928x1664', '2K': '1152x2048' },
  '21:9': { '512': '896x384', '1K': '1568x672', '2K': '2016x864' },
}

const DASHSCOPE_TIERS = ['512', '1K', '2K'] as const

/** Historical workbench value for the single mid size; it is the 1K tier. */
function dashscopeTier(quality: string): string {
  return quality === 'standard' ? '1K' : quality
}

/** glm-image recommended sizes (32-divisible, ≤2^22 px). */
const ZHIPU_SIZE_TABLE: Record<string, string> = {
  '1:1': '1280x1280',
  '3:2': '1568x1056',
  '2:3': '1056x1568',
  '4:3': '1472x1088',
  '3:4': '1088x1472',
  '16:9': '1728x960',
  '9:16': '960x1728',
}

export interface ProviderCapability {
  ratioOptions: StudioOption[]
  qualityOptions: StudioOption[]
  defaultRatio: string
  defaultQuality: string
  /**
   * Resolve the wire `size` for providers that speak pixel dimensions
   * (openai/seedream/dashscope/zhipu/chatgpt-sub). Returns undefined when the
   * channel takes no size (ratio `auto`) so the vendor default applies.
   */
  sizeFor?(ratio: string, quality: string): string | undefined
}

function capability(
  ratios: string[],
  qualities: StudioOption[],
  defaultRatio: string,
  defaultQuality: string,
  sizeFor?: ProviderCapability['sizeFor'],
): ProviderCapability {
  return { ratioOptions: ratios.map(ratioOption), qualityOptions: qualities, defaultRatio, defaultQuality, ...(sizeFor === undefined ? {} : { sizeFor }) }
}

const AUTO = { value: 'auto', label: '自动' }
const STANDARD = { value: 'standard', label: '标准（推荐）' }

export const CLOUD_CAPABILITIES: Record<Exclude<CloudImageProvider, 'openai-compat'>, ProviderCapability> = {
  google: capability(
    ['1:1', '3:2', '2:3', '4:3', '3:4', '4:5', '5:4', '16:9', '9:16', '21:9'],
    ['1K', '2K', '4K'].map(value => ({ value, label: value })),
    '1:1',
    '1K',
  ),
  openai: capability(
    Object.keys(OPENAI_SIZE_TABLE),
    [AUTO, ...['low', 'medium', 'high'].map(value => ({ value, label: value }))],
    '1:1',
    'auto',
    ratio => OPENAI_SIZE_TABLE[ratio] ?? '1024x1024',
  ),
  seedream: capability(
    ['auto', ...Object.keys(SEEDREAM_SIZE_TABLE)],
    ['2K', '3K', '4K'].map(value => ({ value, label: value })),
    'auto',
    '2K',
    // `auto` forwards the bare tier and lets the model pick the ratio from the
    // prompt (documented Seedream behavior); an explicit ratio pins pixels.
    (ratio, quality) => ratio === 'auto' ? quality : (SEEDREAM_SIZE_TABLE[ratio]?.[quality] ?? quality),
  ),
  dashscope: capability(
    Object.keys(DASHSCOPE_SIZE_TABLE),
    DASHSCOPE_TIERS.map(value => ({ value, label: value })),
    '1:1',
    '1K',
    (ratio, quality) => DASHSCOPE_SIZE_TABLE[ratio]?.[dashscopeTier(quality)] ?? DASHSCOPE_SIZE_TABLE[ratio]?.['1K'] ?? '1024x1024',
  ),
  'qwen-token-plan': capability(
    Object.keys(DASHSCOPE_SIZE_TABLE),
    DASHSCOPE_TIERS.map(value => ({ value, label: value })),
    '1:1',
    '1K',
    (ratio, quality) => DASHSCOPE_SIZE_TABLE[ratio]?.[dashscopeTier(quality)] ?? DASHSCOPE_SIZE_TABLE[ratio]?.['1K'] ?? '1024x1024',
  ),
  xai: capability(
    ['auto', '1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16', '21:9'],
    [{ value: '1k', label: '1K' }, { value: '2k', label: '2K' }],
    'auto',
    '1k',
  ),
  zhipu: capability(
    Object.keys(ZHIPU_SIZE_TABLE),
    [{ value: 'hd', label: '高清' }],
    '1:1',
    'hd',
    ratio => ZHIPU_SIZE_TABLE[ratio] ?? '1280x1280',
  ),
}

/** Seedream 5.0 pro / flash and 5.5: a different tier set from the earlier Seedream models. */
const SEEDREAM_PRO_CAPABILITY = capability(
  ['auto', ...Object.keys(SEEDREAM_PRO_SIZE_TABLE)],
  ['1K', '1.5K', '2K'].map(value => ({ value, label: value })),
  'auto',
  '2K',
  (ratio, quality) => ratio === 'auto' ? quality : (SEEDREAM_PRO_SIZE_TABLE[ratio]?.[quality] ?? quality),
)

/** Qwen Image 3.0 (including the Token Plan Pro model) keeps the 512 tier and offers ratios through 21:9. */
const DASHSCOPE_QWEN30_CAPABILITY = CLOUD_CAPABILITIES['qwen-token-plan']

/** Wan 2.7 starts at 768*768, so the Qwen-only 512 tier is outside its contract. */
const DASHSCOPE_WAN27_CAPABILITY = capability(
  Object.keys(DASHSCOPE_SIZE_TABLE),
  ['1K', '2K'].map(value => ({ value, label: value })),
  '1:1',
  '1K',
  (ratio, quality) => DASHSCOPE_SIZE_TABLE[ratio]?.[quality === '2K' ? '2K' : '1K'] ?? DASHSCOPE_SIZE_TABLE[ratio]?.['1K'] ?? '1024x1024',
)

/** The pickers of a cloud row for the model it runs. */
export function cloudCapability(provider: Exclude<CloudImageProvider, 'openai-compat'>, model: string): ProviderCapability {
  if (provider === 'seedream' && /seedream-5-(?:0-(?:pro|flash)(?:$|-)|5(?:-\d+)?$)/.test(model)) return SEEDREAM_PRO_CAPABILITY
  if (provider === 'qwen-token-plan') return isDashScopeWan27ImageModel(model) ? DASHSCOPE_WAN27_CAPABILITY : DASHSCOPE_QWEN30_CAPABILITY
  if (provider === 'dashscope' && isDashScopeWan27ImageModel(model)) return DASHSCOPE_WAN27_CAPABILITY
  return CLOUD_CAPABILITIES[provider]
}

export const SUBSCRIPTION_CAPABILITIES: Record<SubscriptionProvider, ProviderCapability> = {
  'chatgpt-sub': capability(
    ['auto', ...Object.keys(OPENAI_SIZE_TABLE)],
    [AUTO, ...['low', 'medium', 'high', 'xhigh', 'max'].map(value => ({ value, label: value }))],
    'auto',
    'auto',
    ratio => ratio === 'auto' ? undefined : (OPENAI_SIZE_TABLE[ratio] ?? '1024x1024'),
  ),
  'grok-sub': capability(
    ['auto', '1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16', '21:9'],
    [{ value: '1k', label: '1K' }, { value: '2k', label: '2K' }],
    'auto',
    '1k',
  ),
  'google-sub': capability(
    ['auto', '1:1', '3:2', '2:3', '4:3', '3:4', '4:5', '5:4', '16:9', '9:16', '21:9'],
    [STANDARD, { value: 'hd', label: '高清（4K）' }],
    'auto',
    'standard',
  ),
}
