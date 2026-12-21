import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { crc32 } from 'node:zlib'
import { describe, expect, it, vi } from 'vitest'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'

import { ZipStreamWriter, sanitizeName } from '../src/zip-stream.js'
import { serveZip } from '../src/zip-route.js'

class FakeResponse extends EventEmitter {
  chunks: Buffer[] = []
  status = 0
  headers: Record<string, string> = {}
  headersSent = false
  writableFinished = false
  destroyed: Error | undefined

  writeHead(status: number, headers: Record<string, string> = {}): this {
    this.status = status
    this.headers = headers
    this.headersSent = true
    return this
  }

  write(chunk: Buffer): boolean {
    this.chunks.push(Buffer.from(chunk))
    return true
  }

  end(chunk?: Buffer): void {
    if (chunk !== undefined) this.chunks.push(Buffer.from(chunk))
    this.writableFinished = true
  }

  destroy(error?: Error): void {
    this.destroyed = error
    this.emit('close')
  }

  body(): Buffer {
    return Buffer.concat(this.chunks)
  }
}

function attachment(id: string, bytes: number, mediaType: ImageAttachmentRef['mediaType'] = 'image/png'): ImageAttachmentRef {
  return {
    attachmentId: 'sha256:' + id.padEnd(64, '0') as ImageAttachmentRef['attachmentId'],
    mediaType,
    bytes,
    width: 64,
    height: 64,
  }
}

function formRequest(items: unknown[]): IncomingMessage {
  const body = new URLSearchParams({ items: JSON.stringify(items) }).toString()
  const stream = Readable.from([Buffer.from(body)]) as unknown as IncomingMessage
  Object.assign(stream, {
    method: 'POST',
    url: '/plugins/dsh-image-gen/zip',
    headers: { host: '127.0.0.1:8765', 'content-type': 'application/x-www-form-urlencoded' },
  })
  return stream
}

function endOfCentralDirectory(zip: Buffer): { entries: number; centralOffset: number; centralSize: number } {
  const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  expect(eocd).toBeGreaterThanOrEqual(0)
  return {
    entries: zip.readUInt16LE(eocd + 10),
    centralSize: zip.readUInt32LE(eocd + 12),
    centralOffset: zip.readUInt32LE(eocd + 16),
  }
}

function localEntries(zip: Buffer): { name: string; flags: number; nameBytes: number }[] {
  const entries: { name: string; flags: number; nameBytes: number }[] = []
  for (let offset = 0; offset < zip.length - 30;) {
    if (zip.readUInt32LE(offset) !== 0x04034b50) break
    const flags = zip.readUInt16LE(offset + 6)
    const size = zip.readUInt32LE(offset + 18)
    const nameBytes = zip.readUInt16LE(offset + 26)
    const extraBytes = zip.readUInt16LE(offset + 28)
    entries.push({
      name: zip.subarray(offset + 30, offset + 30 + nameBytes).toString('utf8'),
      flags,
      nameBytes,
    })
    offset += 30 + nameBytes + extraBytes + size
  }
  return entries
}

describe('zip export writer', () => {
  it('uses the attachment extension when the vault copy is gone', async () => {
    const res = new FakeResponse()
    const readImage = vi.fn(async () => ({ data: Buffer.from('jpeg-bytes'), mediaType: 'image/jpeg' as const }))
    await serveZip(formRequest([{ name: 'photo.png', attachment: attachment('abc', 100, 'image/jpeg'), originalKey: 'b'.repeat(64), originalMediaType: 'image/png' }]), res as unknown as ServerResponse, { readImage })
    const zip = res.body()
    const nameLength = zip.readUInt16LE(26)
    expect(zip.subarray(30, 30 + nameLength).toString()).toBe('photo.jpg')
    expect(readImage).toHaveBeenCalledTimes(1)
  })

  it('prefers the raw vault copy over the attachment bytes', async () => {
    const res = new FakeResponse()
    const readImage = vi.fn(async () => ({ data: Buffer.from('attachment-bytes'), mediaType: 'image/png' as const }))
    const readVault = vi.fn(async () => ({ data: new Uint8Array(Buffer.from('raw-bytes')), mediaType: 'image/png' as const }))
    await serveZip(formRequest([{ name: 'a.png', attachment: attachment('abc', 100), originalKey: 'b'.repeat(64), originalMediaType: 'image/png' }]), res as unknown as ServerResponse, { readImage, readVault })
    const zip = res.body()
    const nameLength = zip.readUInt16LE(26)
    const extraLength = zip.readUInt16LE(28)
    const dataStart = 30 + nameLength + extraLength
    const size = zip.readUInt32LE(18)
    expect(zip.subarray(dataStart, dataStart + size).toString()).toBe('raw-bytes')
    expect(readImage).not.toHaveBeenCalled()
    expect(readVault).toHaveBeenCalledWith('b'.repeat(64), 'image/png')
  })

  it('writes stored entries with correct CRC and an EOCD', async () => {
    const res = new FakeResponse()
    const writer = new ZipStreamWriter(res as unknown as ServerResponse)
    const data = Buffer.from('hello dsh-image-gen')
    await writer.add('a.png', data)
    await writer.add('b.png', Buffer.from('second'))
    await writer.finish()

    const zip = res.body()
    expect(zip.subarray(0, 4).toString('hex')).toBe('504b0304')
    const nameLength = zip.readUInt16LE(26)
    expect(zip.subarray(30, 30 + nameLength).toString()).toBe('a.png')
    expect(zip.readUInt32LE(14)).toBe(crc32(data))

    const end = endOfCentralDirectory(zip)
    expect(end.entries).toBe(2)
    expect(end.centralOffset + end.centralSize).toBeLessThanOrEqual(zip.length)
  })

  it('emits ZIP64 records when forced past the 32-bit limits', async () => {
    const res = new FakeResponse()
    const writer = new ZipStreamWriter(res as unknown as ServerResponse, { zip64: 'always' })
    const data = Buffer.from('zip64 payload')
    await writer.add('big.png', data)
    await writer.finish()

    const zip = res.body()
    expect(zip.readUInt16LE(4)).toBe(45)
    expect(zip.readUInt32LE(18)).toBe(0xffff_ffff)
    expect(zip.readUInt32LE(22)).toBe(0xffff_ffff)
    const nameLength = zip.readUInt16LE(26)
    const extraLength = zip.readUInt16LE(28)
    expect(extraLength).toBe(20)
    const extraAt = 30 + nameLength
    expect(zip.readUInt16LE(extraAt)).toBe(0x0001)
    expect(zip.readUInt16LE(extraAt + 2)).toBe(16)
    expect(Number(zip.readBigUInt64LE(extraAt + 4))).toBe(data.byteLength)
    expect(Number(zip.readBigUInt64LE(extraAt + 12))).toBe(data.byteLength)

    const end64 = zip.indexOf(Buffer.from([0x50, 0x4b, 0x06, 0x06]))
    const locator = zip.indexOf(Buffer.from([0x50, 0x4b, 0x06, 0x07]))
    expect(end64).toBeGreaterThan(0)
    expect(locator).toBe(end64 + 56)
    expect(Number(zip.readBigUInt64LE(end64 + 24))).toBe(1)
    expect(Number(zip.readBigUInt64LE(locator + 8))).toBe(end64)

    const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
    expect(zip.readUInt16LE(eocd + 10)).toBe(0xffff)
    expect(zip.readUInt32LE(eocd + 12)).toBe(0xffff_ffff)
    expect(zip.readUInt32LE(eocd + 16)).toBe(0xffff_ffff)

    const central = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]))
    expect(zip.readUInt16LE(central + 6)).toBe(45)
    expect(zip.readUInt32LE(central + 20)).toBe(0xffff_ffff)
    expect(zip.readUInt32LE(central + 24)).toBe(0xffff_ffff)
    expect(zip.readUInt16LE(central + 30)).toBe(28)
    expect(zip.readUInt32LE(central + 42)).toBe(0xffff_ffff)
  })

  it('keeps small archives on the ZIP32 layout', async () => {
    const res = new FakeResponse()
    const writer = new ZipStreamWriter(res as unknown as ServerResponse)
    await writer.add('small.png', Buffer.from('x'))
    await writer.finish()
    const zip = res.body()
    expect(zip.readUInt16LE(4)).toBe(20)
    expect(zip.readUInt16LE(28)).toBe(0)
    expect(zip.indexOf(Buffer.from([0x50, 0x4b, 0x06, 0x06]))).toBe(-1)
    expect(zip.readUInt16LE(zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06])) + 10)).toBe(1)
  })

  it('deduplicates repeated names', async () => {
    const res = new FakeResponse()
    const writer = new ZipStreamWriter(res as unknown as ServerResponse)
    await writer.add('same.png', Buffer.from('1'))
    await writer.add('same.png', Buffer.from('2'))
    await writer.finish()
    const zip = res.body()
    expect(zip.includes(Buffer.from('same-1.png'))).toBe(true)
  })

  it.each([
    ['猫咪.png', '猫咪.png'],
    ['a/b\\c.png', 'a_b_c.png'],
    ['con:te?st*.png', 'con_te_st_.png'],
    ['a\u0001\u0002b\u007f.png', 'a_b_.png'],
    ['  .  ', 'image'],
    ['con.png', '_con.png'],
    ['nul', '_nul'],
    ['Com1.txt', '_Com1.txt'],
    ['LPT³.png', '_LPT³.png'],
    ['COM¹.png', '_COM¹.png'],
  ])('sanitizes %j as %j', (input, expected) => {
    expect(sanitizeName(input)).toBe(expected)
  })

  it('caps names by UTF-8 bytes, keeps the extension, and does not split a surrogate pair', () => {
    const cjk = sanitizeName('猫'.repeat(90) + '.png')
    expect(cjk).toBe('猫'.repeat(78) + '.png')
    expect(Buffer.byteLength(cjk, 'utf8')).toBe(238)
    expect(cjk.endsWith('.png')).toBe(true)

    const fittingEmoji = sanitizeName('a'.repeat(232) + '😀' + 'b'.repeat(10) + '.png')
    expect(fittingEmoji).toBe('a'.repeat(232) + '😀.png')
    expect(Buffer.byteLength(fittingEmoji, 'utf8')).toBe(240)

    const splitBoundaryEmoji = sanitizeName('a'.repeat(233) + '😀' + 'b'.repeat(10) + '.png')
    expect(splitBoundaryEmoji).toBe('a'.repeat(233) + '.png')
    expect(Buffer.byteLength(splitBoundaryEmoji, 'utf8')).toBeLessThanOrEqual(240)
  })

  it('prefixes a device basename exposed by truncation', () => {
    const name = sanitizeName('CON' + ' '.repeat(233) + 'x.png')
    expect(name).toBe('_CON.png')
    expect(Buffer.byteLength(name, 'utf8')).toBeLessThanOrEqual(240)
  })

  it('drops spaces and dots exposed by truncation', () => {
    expect(sanitizeName('a'.repeat(239) + ' b')).toBe('a'.repeat(239))
    expect(sanitizeName('a'.repeat(234) + ' .' + 'b'.repeat(20) + '.png')).toBe('a'.repeat(234) + '.png')
  })

  it('maps lone surrogates to U+FFFD so distinct inputs cannot collide as entry bytes', () => {
    expect(sanitizeName('\ud800.png')).toBe('\ufffd.png')
    expect(sanitizeName('\udc00x.png')).toBe('\ufffdx.png')
    expect(sanitizeName('😀.png')).toBe('😀.png')
    const writer = new ZipStreamWriter(new FakeResponse() as unknown as ServerResponse)
    const names = ['\ud800.png', '\ud801.png'].map(name => (writer as unknown as { uniqueName(name: string): string }).uniqueName(name))
    expect(names).toEqual(['\ufffd.png', '\ufffd-1.png'])
  })

  it('writes UTF-8 Unicode entry names with the UTF-8 flag in local and central headers', async () => {
    const res = new FakeResponse()
    const writer = new ZipStreamWriter(res as unknown as ServerResponse)
    await writer.add('猫咪.png', Buffer.from('first'))
    await writer.add('猫咪.png', Buffer.from('second'))
    await writer.finish()

    const zip = res.body()
    expect(zip.readUInt16LE(6) & 0x0800).toBe(0x0800)
    const localNameLength = zip.readUInt16LE(26)
    expect(localNameLength).toBe(Buffer.byteLength('猫咪.png', 'utf8'))
    expect(localNameLength).toBeGreaterThan('猫咪.png'.length)
    expect(zip.subarray(30, 30 + localNameLength).toString('utf8')).toBe('猫咪.png')

    const central = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]))
    expect(central).toBeGreaterThan(0)
    expect(zip.readUInt16LE(central + 8) & 0x0800).toBe(0x0800)
    const centralNameLength = zip.readUInt16LE(central + 28)
    expect(zip.subarray(central + 46, central + 46 + centralNameLength).toString('utf8')).toBe('猫咪.png')
    expect(zip.includes(Buffer.from('猫咪-1.png', 'utf8'))).toBe(true)
  })

  it('keeps deduplicated maximum-length Unicode names within the UTF-8 byte cap', async () => {
    const res = new FakeResponse()
    const writer = new ZipStreamWriter(res as unknown as ServerResponse)
    const raw = '猫'.repeat(90) + '.png'
    await writer.add(raw, Buffer.from('first'))
    await writer.add(raw, Buffer.from('second'))
    await writer.finish()

    const names = localEntries(res.body()).map(entry => entry.name)
    expect(names).toEqual(['猫'.repeat(78) + '.png', '猫'.repeat(78) + '-1.png'])
    expect(names.map(name => Buffer.byteLength(name, 'utf8'))).toEqual([238, 240])
  })

  it('keeps the dedupe suffix when a maximum-length name has no extension', async () => {
    const res = new FakeResponse()
    const writer = new ZipStreamWriter(res as unknown as ServerResponse)
    const raw = 'a'.repeat(300)
    await writer.add(raw, Buffer.from('first'))
    await writer.add(raw, Buffer.from('second'))
    await writer.finish()

    const names = localEntries(res.body()).map(entry => entry.name)
    expect(names).toEqual(['a'.repeat(240), 'a'.repeat(238) + '-1'])
    expect(names.map(name => Buffer.byteLength(name, 'utf8'))).toEqual([240, 240])
  })
})

describe('zip export route', () => {
  it('exports images and verified video IDs together without accepting video paths or caller filenames', async () => {
    const res = new FakeResponse()
    const videoId = '51a0a4fb-56de-4561-b2ac-21f668e81a3b'
    const readVideo = vi.fn(async () => Buffer.from('mp4'))
    await serveZip(formRequest([
      { attachment: attachment('a', 1), name: 'a.png' }, { videoId, name: 'wrong.png' }, { videoId: '../private' },
    ]), res as unknown as ServerResponse, { readImage: async ref => ({ ref, data: Buffer.from('x') }), readVideo })
    expect(readVideo).toHaveBeenCalledTimes(1)
    expect(readVideo).toHaveBeenCalledWith(videoId)
    expect(localEntries(res.body()).map(entry => entry.name)).toEqual(['a.png', 'video-' + videoId + '.mp4'])
  })

  it('caps real archive bytes even when an original is underdeclared', async () => {
    const res = new FakeResponse()
    await serveZip(formRequest([{ attachment: attachment('a', 1), originalKey: 'b'.repeat(64) }]), res as unknown as ServerResponse, {
      readImage: vi.fn(), readVault: async () => ({ data: new Uint8Array(100), mediaType: 'image/png' }), maxArchiveBytes: 64,
    })
    expect(res.destroyed).toBeInstanceOf(Error)
    expect(res.body().length).toBeLessThanOrEqual(64)
    expect(res.writableFinished).toBe(false)
  })

  it('stops after a disconnect before the first attachment has been read', async () => {
    const res = new FakeResponse()
    let entered!: () => void, release!: () => void
    const started = new Promise<void>(resolve => { entered = resolve })
    const held = new Promise<void>(resolve => { release = resolve })
    const readImage = vi.fn(async (ref: ImageAttachmentRef) => { entered(); await held; return { ref, data: Buffer.from('bytes') } })
    const running = serveZip(formRequest([{ attachment: attachment('a', 1) }, { attachment: attachment('b', 1) }]), res as unknown as ServerResponse, { readImage })
    await started
    res.emit('close')
    release()
    await running
    expect(readImage).toHaveBeenCalledTimes(1)
    expect(res.body().length).toBe(0)
    expect(res.writableFinished).toBe(false)
  })

  it('accepts 2000 ordinary imported refs whose encoded form exceeds 1 MiB', async () => {
    const res = new FakeResponse()
    const ref = { ...attachment('a', 1, 'image/jpeg'), name: 'fixture-portrait.png', originalDimensions: { width: 2400, height: 3600 } }
    const items = Array.from({ length: 2000 }, () => ({ name: 'dsh-import-import-s.png', attachment: ref, originalKey: 'b'.repeat(64), originalMediaType: 'image/png' }))
    expect(Buffer.byteLength(new URLSearchParams({ items: JSON.stringify(items) }).toString())).toBeGreaterThan(1024 * 1024)
    await serveZip(formRequest(items), res as unknown as ServerResponse, { readImage: async ref => ({ ref, data: Buffer.from('x') }) })
    expect(res.status).toBe(200)
    expect(endOfCentralDirectory(res.body()).entries).toBe(2000)
  })
  it('streams a ZIP of the requested attachments', async () => {
    const res = new FakeResponse()
    const readImage = vi.fn(async (ref: ImageAttachmentRef) => ({ ref, data: Buffer.from('bytes:' + ref.attachmentId) }))
    await serveZip(formRequest([
      { name: 'one.png', attachment: attachment('a', 10) },
      { attachment: attachment('b', 11) },
    ]), res as unknown as ServerResponse, { readImage })

    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toBe('application/zip')
    expect(res.headers['content-disposition']).toContain('dsh-gallery-')
    const zip = res.body()
    expect(zip.subarray(0, 2).toString()).toBe('PK')
    expect(zip.includes(Buffer.from('one.png'))).toBe(true)
    expect(endOfCentralDirectory(zip).entries).toBe(2)
  })

  it('reports unreadable attachments in skipped.txt instead of failing', async () => {
    const res = new FakeResponse()
    const readImage = vi.fn(async (ref: ImageAttachmentRef) => {
      if (String(ref.attachmentId).endsWith('b' + '0'.repeat(63))) throw new Error('missing')
      return { ref, data: Buffer.from('ok') }
    })
    await serveZip(formRequest([
      { attachment: attachment('a', 2) },
      { attachment: attachment('b', 2) },
    ]), res as unknown as ServerResponse, { readImage })
    expect(res.status).toBe(200)
    const zip = res.body()
    expect(zip.includes(Buffer.from('skipped.txt'))).toBe(true)
    expect(endOfCentralDirectory(zip).entries).toBe(2)
  })

  it('rejects non-form and empty requests', async () => {
    const res = new FakeResponse()
    const req = formRequest([])
    ;(req as unknown as { headers: Record<string, string> }).headers['content-type'] = 'application/json'
    await serveZip(req, res as unknown as ServerResponse, { readImage: vi.fn() })
    expect(res.status).toBe(415)

    const empty = new FakeResponse()
    await serveZip(formRequest([]), empty as unknown as ServerResponse, { readImage: vi.fn() })
    expect(empty.status).toBe(400)
  })

  it('accepts selections declared past the ZIP32 4 GiB ceiling', async () => {
    const res = new FakeResponse()
    const readImage = vi.fn(async (ref: ImageAttachmentRef) => ({ ref, data: Buffer.from('x') }))
    await serveZip(formRequest([
      { attachment: attachment('a', 0xffff_ff00) },
    ]), res as unknown as ServerResponse, { readImage })
    expect(res.status).toBe(200)
    expect(endOfCentralDirectory(res.body()).entries).toBe(1)
  })

  it('rejects archives declared beyond the sanity ceiling', async () => {
    const res = new FakeResponse()
    await serveZip(formRequest([
      { attachment: attachment('a', 40 * 1024 ** 3) },
      { attachment: attachment('b', 40 * 1024 ** 3) },
    ]), res as unknown as ServerResponse, { readImage: vi.fn() })
    expect(res.status).toBe(413)
  })

  it('enforces the entry cap', async () => {
    const res = new FakeResponse()
    await serveZip(formRequest([
      { attachment: attachment('a', 1) },
      { attachment: attachment('b', 1) },
    ]), res as unknown as ServerResponse, { readImage: vi.fn(), maxEntries: 1 })
    expect(res.status).toBe(413)
  })
})
