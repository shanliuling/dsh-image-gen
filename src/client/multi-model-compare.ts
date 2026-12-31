import { STUDIO_MAX_REFERENCES, studioModelForMode, studioModelOptionsForMode, studioProfileConfigured, studioProfileForModel, studioTargetKey, studioWorkflow, type StudioOption, type StudioProvider, type StudioProviderProfile } from '../shared.js'
import { PROVIDER_DEFAULT_QUALITY } from '../openai-output.js'

export interface ComparisonTarget {
  profile: StudioProviderProfile
  ratio: string
  quality: string
  adjusted: boolean
  resolution?: string
  generationQuality?: string
}

/** Comparison key: a ComfyUI workflow is picked by name, so each workflow is its own target. */
export function comparisonTargetKey(profile: Pick<StudioProviderProfile, 'provider' | 'channel' | 'model'>): string {
  return profile.provider === 'comfyui' ? `comfyui:${profile.model}` : studioTargetKey(profile.provider, profile.channel)
}

/** One comparison row per ComfyUI workflow usable in this mode; every other profile stays as it is. */
export function expandComparisonProfiles(profiles: readonly StudioProviderProfile[], mode: 'generate' | 'edit'): StudioProviderProfile[] {
  return profiles.flatMap(profile => profile.workflows === undefined
    ? [profile]
    : studioModelOptionsForMode(profile, mode).map(option => ({ ...profile, model: option.value })))
}

/**
 * Reference images every selected target accepts: DashScope takes up to 3,
 * a ComfyUI workflow exactly as many as it has {{image}} inputs.
 */
export function comparisonReferenceLimit(profiles: readonly StudioProviderProfile[]): number {
  let limit = STUDIO_MAX_REFERENCES
  for (const profile of profiles) {
    if (profile.provider === 'dashscope' || profile.provider === 'qwen-token-plan') limit = Math.min(limit, 3)
    const workflow = studioWorkflow(profile, profile.model)
    if (workflow !== undefined && workflow.images > 0) limit = Math.min(limit, workflow.images)
  }
  return limit
}

/**
 * All targets share the same references. An exact workflow count must fit
 * every other workflow and every provider's upper limit.
 */
export function comparisonReferencesCompatible(profiles: readonly StudioProviderProfile[]): boolean {
  const limit = comparisonReferenceLimit(profiles)
  return profiles.every(profile => (studioWorkflow(profile, profile.model)?.images ?? 0) <= limit)
}

/**
 * Start every comparison job. ComfyUI is one local server with a single
 * queue, so its jobs run one after another; cloud jobs all start at once.
 */
export function runComparisonJobs<T extends { profile: Pick<StudioProviderProfile, 'provider'> }, R>(
  targets: readonly T[],
  run: (target: T) => Promise<R>,
): Promise<Array<PromiseSettledResult<R>>> {
  let comfyQueue: Promise<unknown> = Promise.resolve()
  return Promise.allSettled(targets.map(target => {
    if (target.profile.provider !== 'comfyui') return run(target)
    const job = comfyQueue.then(() => run(target))
    comfyQueue = job.catch(() => undefined)
    return job
  }))
}

/** Map one shared output intent to settings accepted by every target model. */
export function buildComparisonTargets(
  profiles: readonly StudioProviderProfile[],
  selectedTargets: readonly string[],
  ratio: string,
  quality: string,
  output?: { resolution: string; generationQuality: string },
  mode: 'generate' | 'edit' = 'generate',
): ComparisonTarget[] {
  const selected = new Set(selectedTargets)
  return profiles
    .filter(profile => studioProfileConfigured(profile, mode) && selected.has(comparisonTargetKey(profile)))
    .map(profile => {
      const capabilities = studioProfileForModel(profile, studioModelForMode(profile, mode))
      if (profile.provider === 'comfyui') {
        // The workflow decides quality; the ratio only applies through {{width}}/{{height}}.
        const workflow = studioWorkflow(profile, profile.model)
        const ratioSupported = profile.ratioOptions.some(option => option.value === ratio)
        return {
          profile,
          ratio: ratioSupported ? ratio : profile.defaultRatio,
          quality: profile.defaultQuality,
          adjusted: workflow?.size !== true || !ratioSupported,
        }
      }
      const targetRatio = capabilities.ratioOptions.some(option => option.value === ratio) ? ratio : capabilities.defaultRatio
      const generationOptions = generationQualityOptions(profile)
      const qualityIntent = output === undefined ? quality
        : profile.provider === 'openai' || profile.provider === 'chatgpt-sub' || profile.provider === 'zhipu' ? output.generationQuality : output.resolution
      const targetQuality = capabilities.qualityOptions.some(option => option.value === qualityIntent) ? qualityIntent : capabilities.defaultQuality
      const resolutions = profile.resolutionOptions?.[targetRatio]
      const targetResolution = output && resolutions ? (resolutions.some(option => option.value === output.resolution) ? output.resolution : resolutions[0]?.value) : undefined
      const targetGenerationQuality = output && profile.provider === 'openai-compat' && generationOptions.length > 0
        ? (generationOptions.some(option => option.value === output.generationQuality) ? output.generationQuality : profile.defaultGenerationQuality ?? PROVIDER_DEFAULT_QUALITY) : undefined
      return {
        profile,
        ratio: targetRatio,
        quality: profile.provider === 'openai-compat' ? targetResolution ?? targetQuality : targetQuality,
        adjusted: targetRatio !== ratio || targetQuality !== qualityIntent
          || (targetResolution !== undefined && targetResolution !== output?.resolution)
          || (targetGenerationQuality !== undefined && targetGenerationQuality !== output?.generationQuality),
        ...(targetResolution === undefined ? {} : { resolution: targetResolution }),
        ...(targetGenerationQuality === undefined ? {} : { generationQuality: targetGenerationQuality }),
      }
    })
}

function generationQualityOptions(profile: StudioProviderProfile): StudioOption[] {
  return profile.generationQualityOptions ?? (['openai', 'chatgpt-sub', 'zhipu'].includes(profile.provider) ? profile.qualityOptions : [])
}

/** Keep pixel tiers separate from upstream quality values in comparison mode. */
export function comparisonOutputOptions(profiles: readonly StudioProviderProfile[], ratio: string, kind: 'resolution' | 'generationQuality', mode: 'generate' | 'edit' = 'generate'): StudioOption[] {
  const options = new Map<string, StudioOption>()
  for (const profile of profiles) {
    if (!studioProfileConfigured(profile, mode) || profile.provider === 'comfyui') continue
    const capabilities = studioProfileForModel(profile, studioModelForMode(profile, mode))
    const entries = kind === 'generationQuality' ? generationQualityOptions(profile)
      : profile.resolutionOptions ? profile.resolutionOptions[ratio] ?? profile.resolutionOptions[profile.defaultRatio] ?? []
      : ['chatgpt-sub', 'zhipu'].includes(profile.provider) ? [] : capabilities.qualityOptions
    for (const entry of entries) if (!options.has(entry.value)) options.set(entry.value, { value: entry.value, label: entry.value === PROVIDER_DEFAULT_QUALITY ? entry.label : entry.value })
  }
  return [...options.values()]
}

/** Start with two models, not every configured API, to avoid surprise spend. */
export function initialComparisonProviders(
  profiles: readonly StudioProviderProfile[],
  activeProvider: StudioProvider,
  activeChannel?: string,
  mode: 'generate' | 'edit' = 'generate',
  activeModel?: string,
): string[] {
  const configured = profiles.filter(profile => studioProfileConfigured(profile, mode))
  const active = configured.find(profile => studioTargetKey(profile.provider, profile.channel) === studioTargetKey(activeProvider, activeChannel)
    && (activeProvider !== 'comfyui' || profile.model === activeModel))
    ?? configured.find(profile => profile.provider === activeProvider)
  const activeKey = active === undefined ? undefined : comparisonTargetKey(active)
  const ordered = active === undefined
    ? configured
    : [active, ...configured.filter(profile => comparisonTargetKey(profile) !== activeKey)]
  const first = ordered[0]
  if (!first) return []
  const second = ordered.slice(1).find(row => mode !== 'edit' || comparisonReferencesCompatible([first, row]))
  return second ? [comparisonTargetKey(first), comparisonTargetKey(second)] : [comparisonTargetKey(first)]
}

const RATIO_SORT_ORDER = ['auto', '1:1', '3:2', '2:3', '4:3', '3:4', '4:5', '5:4', '16:9', '9:16', '21:9']
const QUALITY_SORT_ORDER = ['auto', 'standard', '512', '1k', '1K', '1.5K', '2k', '2K', '3K', '4K', 'low', 'medium', 'high', 'xhigh', 'max', 'hd']

/** Union of every configured profile's options, for the shared comparison pickers. */
export function comparisonOptionUnion(
  profiles: readonly StudioProviderProfile[],
  key: 'ratioOptions' | 'qualityOptions',
  mode: 'generate' | 'edit' = 'generate',
): StudioOption[] {
  const sortOrder = key === 'ratioOptions' ? RATIO_SORT_ORDER : QUALITY_SORT_ORDER
  const seen = new Map<string, StudioOption>()
  for (const profile of profiles) {
    // ComfyUI's single quality value is "whatever the workflow does", not a shared tier.
    if (!studioProfileConfigured(profile, mode) || (key === 'qualityOptions' && profile.provider === 'comfyui')) continue
    for (const option of profile[key]) if (!seen.has(option.value)) seen.set(option.value, option)
  }
  const rank = (value: string): number => {
    const index = sortOrder.indexOf(value)
    return index === -1 ? sortOrder.length : index
  }
  return [...seen.values()].sort((a, b) => rank(a.value) - rank(b.value))
}
