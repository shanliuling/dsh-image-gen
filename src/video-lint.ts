import type { VideoStudioInput } from './shared.js'
import type { DurationRange } from './video-plan.js'

export type VideoLintCode = 'dialogue' | 'short' | 'cut' | 'limit'

export interface VideoLintIssue {
  /** Zero-based shot index. Absent for an issue about the whole clip. */
  shot?: number
  code: VideoLintCode
  /** Estimated spoken seconds for `dialogue`. */
  spoken?: number
  /** Seconds the shot has, or the model maximum for `limit`. */
  seconds?: number
}

/** Rough delivery speed: about 4.5 Chinese characters or 2.6 English words per second. */
const CJK_PER_SECOND = 4.5
const WORDS_PER_SECOND = 2.6
const MIN_SHOT_CHARS = 12
const QUOTED = /[「“"]([^」”"]{1,400})[」”"]/g
const HARD_CUT = /硬切|切到|切至|切换|切镜|\bcut\b/i

function speechSeconds(text: string): number {
  let spoken = ''
  for (const match of text.matchAll(QUOTED)) spoken += ' ' + match[1]
  if (!spoken.trim()) return 0
  const cjk = (spoken.match(/[\u4e00-\u9fff]/g) ?? []).length
  const words = (spoken.replace(/[\u4e00-\u9fff]/g, ' ').match(/[A-Za-z0-9']+/g) ?? []).length
  return cjk / CJK_PER_SECOND + words / WORDS_PER_SECOND
}

/** Advisory storyboard checks. It never blocks a generation. */
export function lintStoryboard(input: VideoStudioInput, range: DurationRange): VideoLintIssue[] {
  const issues: VideoLintIssue[] = []
  const shots = input.shots
  if (!shots) {
    const seconds = Number(input.seconds ?? 0)
    const spoken = speechSeconds(input.prompt)
    if (seconds > 0 && spoken > seconds) issues.push({ code: 'dialogue', spoken: Math.ceil(spoken), seconds })
    if (range.known && seconds === range.max) issues.push({ code: 'limit', seconds })
    return issues
  }
  shots.forEach((text, shot) => {
    const seconds = input.shotSeconds?.[shot] ?? 0
    if (text.trim().length < MIN_SHOT_CHARS) issues.push({ shot, code: 'short' })
    const spoken = speechSeconds(text)
    if (seconds > 0 && spoken > seconds) issues.push({ shot, code: 'dialogue', spoken: Math.ceil(spoken), seconds })
    if (shot > 0 && HARD_CUT.test(text) && !(input.shotFrames?.[shot] ?? input.firstFrame)) issues.push({ shot, code: 'cut' })
    if (range.known && seconds === range.max) issues.push({ shot, code: 'limit', seconds })
  })
  return issues
}
