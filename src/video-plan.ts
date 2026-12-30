import { VIDEO_RATIOS, type VideoProvider, type VideoStudioInput, type VideoStudioTask } from './shared.js'
import { supportsVideoReference as capabilityReference, videoCapability } from './video-capabilities.js'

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
  return capabilityReference(provider, model)
}

export function durationRange(provider?: VideoProvider, model = ''): DurationRange {
  const duration = videoCapability(provider, model)?.duration
  return duration ? { ...duration, known: true } : { min: 1, max: 99, step: 1, known: false }
}

export function acceptsDuration(range: DurationRange, seconds: number) {
  return Number.isInteger(seconds) && seconds >= range.min && seconds <= range.max && (seconds - range.min) % range.step === 0
}

/** Unknown models have a local input limit, not a declared list of supported lengths. */
export function clipDurations(range: DurationRange, current?: number) {
  const values = Array.from({ length: Math.floor((range.max - range.min) / range.step) + 1 }, (_, i) => range.min + i * range.step)
  const common = new Set([4, 5, 6, 8, 10, 12, 15, current])
  if (range.known) {
    common.add(range.min)
    common.add(range.max)
  }
  const presets = values.filter(t => common.has(t))
  return { presets, options: range.known ? values : presets, custom: range.known ? [] : values.filter(t => !common.has(t)) }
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

/** The first frame that applies to one shot: its own slot, else the shared one. */
export function shotFrame(input: VideoStudioInput, i: number) {
  return input.shotFrames?.[i] ?? input.firstFrame
}

export function sameShot(before: VideoStudioInput, after: VideoStudioInput, i: number) {
  return before.provider === after.provider && before.channel === after.channel && before.size === after.size
    && before.reference?.attachmentId === after.reference?.attachmentId
    && shotFrame(before, i)?.attachmentId === shotFrame(after, i)?.attachmentId
    && before.lastFrame?.attachmentId === after.lastFrame?.attachmentId
    && before.prompt === after.prompt && before.shots?.[i] === after.shots?.[i] && before.shotSeconds?.[i] === after.shotSeconds?.[i]
}
