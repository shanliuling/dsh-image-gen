export type FrameGrabCode = 'cross-origin' | 'load' | 'seek' | 'encode' | 'size'

export class FrameGrabFailure extends Error {
  readonly code: FrameGrabCode
  constructor(code: FrameGrabCode) {
    super('frame-grab:' + code)
    this.name = 'FrameGrabFailure'
    this.code = code
  }
}

/** Host image limit for a video frame. */
export const MAX_FRAME_BYTES = 10 * 1024 * 1024
/** Seeking to the very end often yields a blank frame. */
const TAIL_OFFSET_SECONDS = 0.06
const LOAD_TIMEOUT_MS = 15000
const SEEK_TIMEOUT_MS = 10000

export interface GrabbedFrame {
  blob: Blob
  width: number
  height: number
}

function settle(video: HTMLVideoElement, event: string, code: FrameGrabCode, ms: number, start: () => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer)
      video.removeEventListener(event, onDone)
      video.removeEventListener('error', onFail)
    }
    const onDone = () => { finish(); resolve() }
    const onFail = () => { finish(); reject(new FrameGrabFailure(code)) }
    const timer = setTimeout(onFail, ms)
    video.addEventListener(event, onDone)
    video.addEventListener('error', onFail)
    start()
  })
}

/** An unplayed or unmounted player starts at zero. Only an explicit tail request seeks to the end. */
export function frameTime(mode: 'current' | 'tail', currentTime?: number): number | undefined {
  if (mode === 'tail') return undefined
  return currentTime !== undefined && Number.isFinite(currentTime) && currentTime >= 0 ? currentTime : 0
}

/** Decode one frame of a same-origin video. Without `at`, the last decodable frame is taken. */
export async function grabVideoFrame(url: string, at?: number): Promise<GrabbedFrame> {
  const target = new URL(url, location.href)
  if (target.origin !== location.origin) throw new FrameGrabFailure('cross-origin')
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  try {
    await settle(video, 'loadeddata', 'load', LOAD_TIMEOUT_MS, () => { video.src = target.href })
    const tail = Number.isFinite(video.duration) ? Math.max(0, video.duration - TAIL_OFFSET_SECONDS) : 0
    const time = at !== undefined && at >= 0 ? Math.min(at, tail || at) : tail
    if (time > 0) await settle(video, 'seeked', 'seek', SEEK_TIMEOUT_MS, () => { video.currentTime = time })
    const width = video.videoWidth
    const height = video.videoHeight
    if (!width || !height) throw new FrameGrabFailure('load')
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new FrameGrabFailure('encode')
    context.drawImage(video, 0, 0, width, height)
    const blob = await new Promise<Blob | null>(done => { canvas.toBlob(done, 'image/jpeg', 0.92) })
    if (!blob) throw new FrameGrabFailure('encode')
    if (blob.size > MAX_FRAME_BYTES) throw new FrameGrabFailure('size')
    return { blob, width, height }
  } finally {
    video.removeAttribute('src')
    video.load()
  }
}
