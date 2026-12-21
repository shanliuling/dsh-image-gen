import { VIDEO_RATIOS, type VideoProvider, type VideoStudioInput, type VideoStudioTask } from './shared.js'

export interface VideoPlan {
  id: string
  /** Stable chat event identity across saved versions. Older plans have no cardId. */
  cardId?: string
  revision: number
  model: string
  /** Endpoint and credential slot captured when the plan was saved. */
  sourceEndpoint?: string
  sourceKeyRef?: string
  input: VideoStudioInput
  task?: VideoStudioTask
  /** Indexes of unchanged, already rendered shots in a revision. */
  reuse?: number[]
}

export interface DurationRange { min: number; max: number; step: number; known: boolean }
export const MAX_SHOTS = 32

// A relay with an identical model name may use a different contract.
export function supportsVideoReference(provider?: VideoProvider, model = '') {
  return provider === 'google' && /^(?:models\/)?gemini-omni-(?:1\.1-flash|1\.2-flash)(?:-preview)?$/.test(model.trim().toLowerCase())
}

export function durationRange(provider?: VideoProvider, model = ''): DurationRange {
  const name = model.trim().toLowerCase()
  if (supportsVideoReference(provider, name)) {
    return { min: 3, max: 15, step: 1, known: true }
  }
  if (provider === 'seedream') {
    if (/seedance[-_.]?2[-_.]?[56](?:[-_.]|$)/.test(name)) return { min: 4, max: 30, step: 1, known: true }
    if (/seedance[-_.]?2[-_.]?0(?:[-_.]|$)/.test(name)) return { min: 4, max: 15, step: 1, known: true }
    if (/seedance[-_.]?1[-_.]?5(?:[-_.]|$)/.test(name)) return { min: 4, max: 12, step: 1, known: true }
    if (/seedance[-_.]?1[-_.]?0(?:[-_.]|$)/.test(name)) return { min: 2, max: 12, step: 1, known: true }
  }
  if (provider === 'dashscope') {
    if (/^wan3\.0-video(?:-prime)?(?:-\d{4}-\d{2}-\d{2})?$/.test(name)) return { min: 2, max: 30, step: 1, known: true }
    if (/^wan2\.[67]-t2v(?:-\d{4}-\d{2}-\d{2})?$/.test(name)) return { min: 2, max: 15, step: 1, known: true }
    if (name === 'wan2.5-t2v-preview') return { min: 5, max: 10, step: 5, known: true }
    if (/^(wan2\.2-t2v-plus|wanx2\.1-t2v-(plus|turbo))$/.test(name)) return { min: 5, max: 5, step: 1, known: true }
  }
  if (provider === 'kling') {
    if (/^kling[-_.]?4[-_.]?5(?:[-_.]|$)/.test(name)) return { min: 3, max: 45, step: 1, known: true }
    if (/^kling[-_.]?4[-_.]?0(?:[-_.]|$)/.test(name)) return { min: 3, max: 30, step: 1, known: true }
    if (/^kling[-_.]?3(?:[-_.]|$)/.test(name)) return { min: 3, max: 15, step: 1, known: true }
  }
  return { min: 1, max: 99, step: 1, known: false }
}

export function acceptsDuration(range: DurationRange, seconds: number) {
  return Number.isInteger(seconds) && seconds >= range.min && seconds <= range.max && (seconds - range.min) % range.step === 0
}

export function splitDuration(range: DurationRange, total: number, count = Math.ceil(total / range.max)): number[] | undefined {
  if (!Number.isInteger(count) || count < 1 || count > MAX_SHOTS || !Number.isInteger(total)
    || total < range.min * count || total > range.max * count || (total - range.min * count) % range.step) return
  const steps = (total - range.min * count) / range.step
  return Array.from({ length: count }, (_, i) => range.min + (Math.floor(steps / count) + Number(i < steps % count)) * range.step)
}

export function shiftDuration(range: DurationRange, values: number[], index: number, delta: number, locked: boolean) {
  const result = [...values]
  if (!acceptsDuration(range, result[index]! + delta)) return
  result[index]! += delta
  if (locked && values.length > 1) {
    const neighbor = [index + 1, index - 1].find(i => acceptsDuration(range, result[i]! - delta))
    if (neighbor === undefined) return
    result[neighbor]! -= delta
  }
  return result
}

export function validateTimings(range: DurationRange, shots?: string[], times?: number[], seconds?: string) {
  if (shots !== undefined && (!Array.isArray(shots) || shots.length < 2 || shots.length > MAX_SHOTS
    || shots.some(text => typeof text !== 'string' || !text.trim() || text.length > 2000))) {
    throw new Error('Expected 2–32 non-empty shots, up to 2000 characters each.')
  }
  if (times !== undefined && (!shots || seconds !== undefined || !Array.isArray(times) || times.length !== shots.length)) {
    throw new Error('Provide exactly one duration per shot, without seconds.')
  }
  if ((times ?? (seconds === undefined ? [] : [Number(seconds)])).some(t => !acceptsDuration(range, t))) {
    throw new Error(`Invalid clip duration. Use ${range.min}–${range.max}s in steps of ${range.step}s. Use plan_video for longer videos.`)
  }
}

export function inputError(input: VideoStudioInput, range: DurationRange) {
  if (typeof input.prompt !== 'string' || !input.prompt.trim() || input.prompt.length > 8000) return 'prompt'
  if (!VIDEO_RATIOS.some(size => size === input.size)) return 'ratio'
  // Gemini Omni accepts only these two aspect ratios.
  if (input.provider === 'google' && input.size !== '16:9' && input.size !== '9:16') return 'ratio'
  if (input.shots && (!Array.isArray(input.shots) || input.shots.some(s => typeof s !== 'string' || !s.trim() || s.length > 2000))) return 'shot'
  if (input.seconds !== undefined && (typeof input.seconds !== 'string' || !/^[1-9]\d?$/.test(input.seconds))) return 'time'
  try { validateTimings(range, input.shots, input.shotSeconds, input.seconds) } catch { return 'time' }
  if (input.shots && !input.shotSeconds) return 'time'
  return undefined
}

export function totalSeconds(input: VideoStudioInput) {
  return input.shotSeconds?.reduce((a, b) => a + b, 0) ?? Number(input.seconds ?? 0)
}

export function sameShot(before: VideoStudioInput, after: VideoStudioInput, i: number) {
  return before.provider === after.provider && before.channel === after.channel && before.size === after.size
    && before.reference?.attachmentId === after.reference?.attachmentId
    && before.prompt === after.prompt && before.shots?.[i] === after.shots?.[i] && before.shotSeconds?.[i] === after.shotSeconds?.[i]
}
