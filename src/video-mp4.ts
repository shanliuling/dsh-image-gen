import { open, type FileHandle } from 'node:fs/promises'

export interface VideoInfo {
  width: number
  height: number
  seconds: number
}

// Read box headers at their file offsets. In particular, skip mdat even when
// the provider puts moov at the end of a large download.
async function read(file: FileHandle, offset: number, count: number): Promise<Buffer> {
  const bytes = Buffer.alloc(count)
  if ((await file.read(bytes, 0, count, offset)).bytesRead !== count) throw new Error('Truncated MP4')
  return bytes
}

interface Box { start: number; end: number; type: string }

async function boxes(file: FileHandle, parent: Box): Promise<Box[]> {
  const result: Box[] = []
  let pos = parent.start
  while (pos < parent.end) {
    if (result.length >= 4096 || parent.end - pos < 8) throw new Error('Invalid MP4 box table')
    const header = await read(file, pos, 8)
    const length = header.readUInt32BE()
    const start = pos + (length === 1 ? 16 : 8)
    const end = length === 0 ? parent.end : pos + (length === 1 ? Number((await read(file, pos + 8, 8)).readBigUInt64BE()) : length)
    if (end < start || end > parent.end) throw new Error('Truncated MP4 box')
    result.push({ start, end, type: header.toString('ascii', 4) })
    pos = end
  }
  return result
}

export async function videoInfo(path: string): Promise<VideoInfo> {
  const file = await open(path, 'r')
  try {
    const top = await boxes(file, { start: 0, end: (await file.stat()).size, type: '' })
    const moov = top.find(box => box.type === 'moov')
    if (!moov || !top.some(box => box.type === 'ftyp') || !top.some(box => box.type === 'mdat' && box.end > box.start)) throw new Error('Expected an MP4 video')
    const movie = await boxes(file, moov)
    const header = movie.find(box => box.type === 'mvhd')
    if (!header || header.end - header.start < 32) throw new Error('Missing MP4 movie header')
    const data = await read(file, header.start, 32)
    const movieDuration = data[0] === 1 ? Number(data.readBigUInt64BE(24)) / data.readUInt32BE(20) : data.readUInt32BE(16) / data.readUInt32BE(12)
    for (const track of movie.filter(box => box.type === 'trak').slice(0, 32)) {
      const children = await boxes(file, track)
      const tkhd = children.find(box => box.type === 'tkhd')
      const mdia = children.find(box => box.type === 'mdia')
      if (!tkhd || !mdia || tkhd.end - tkhd.start < 84) continue
      const mdiaChildren = await boxes(file, mdia)
      const handler = mdiaChildren.find(box => box.type === 'hdlr')
      if (!handler || handler.end - handler.start < 12 || (await read(file, handler.start + 8, 4)).toString() !== 'vide') continue
      const mediaHeader = mdiaChildren.find(box => box.type === 'mdhd')
      let trackDuration = movieDuration
      if (mediaHeader !== undefined) {
        const media = await read(file, mediaHeader.start, mediaHeader.end - mediaHeader.start)
        const timescale = media[0] === 1 ? media.readUInt32BE(20) : media.readUInt32BE(12)
        const durationTicks = media[0] === 1 ? Number(media.readBigUInt64BE(24)) : media.readUInt32BE(16)
        if (timescale > 0 && Number.isFinite(durationTicks)) trackDuration = durationTicks / timescale
      }
      const tail = await read(file, tkhd.end - 44, 44)
      const rotated = tail.readInt32BE(0) === 0 && tail.readInt32BE(4) !== 0
      const width = tail.readUInt16BE(rotated ? 40 : 36)
      const height = tail.readUInt16BE(rotated ? 36 : 40)
      if (width && height) return { width, height, seconds: Number.isFinite(trackDuration) ? Math.round(trackDuration * 1000) / 1000 : 0 }
    }
    throw new Error('Missing MP4 video track')
  } finally {
    await file.close()
  }
}

export function parameterWarnings(info: VideoInfo, size?: string, seconds?: string): string[] {
  const warnings: string[] = []
  if (seconds && (!info.seconds || Math.abs(Number(seconds) - info.seconds) > 0.1)) {
    warnings.push(info.seconds ? `Requested ${seconds}s, received ${info.seconds}s.` : 'The requested duration could not be verified.')
  }
  if (size) {
    const parts = /^(\d+)\s*([:xX×])\s*(\d+)$/.exec(size)
    if (!parts) warnings.push(`Could not verify the requested size ${size}.`)
    else {
      const w = Number(parts[1]), h = Number(parts[3])
      const matches = parts[2] === ':' ? Math.abs(info.width * h / (info.height * w) - 1) < 0.01 : info.width === w && info.height === h
      if (!matches) warnings.push(`Requested ${size}, received ${info.width}x${info.height}.`)
    }
  }
  return warnings
}
