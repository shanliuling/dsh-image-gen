import type { RgbaImage } from './mask-composite.js'

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value & 1) !== 0 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[index] = value >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (let index = 0; index < bytes.length; index += 1) {
    crc = CRC_TABLE[(crc ^ bytes[index]!) & 0xff]! ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function ascii(type: string): Uint8Array {
  return new Uint8Array(Array.from(type, character => character.charCodeAt(0)))
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = ascii(type)
  const output = new Uint8Array(12 + data.length)
  const view = new DataView(output.buffer)
  view.setUint32(0, data.length)
  output.set(typeBytes, 4)
  output.set(data, 8)
  const crcInput = new Uint8Array(4 + data.length)
  crcInput.set(typeBytes, 0)
  crcInput.set(data, 4)
  view.setUint32(8 + data.length, crc32(crcInput))
  return output
}

function concatenate(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const length = parts.reduce((sum, part) => sum + part.length, 0)
  const output = new Uint8Array(length)
  let offset = 0
  for (const part of parts) {
    output.set(part, offset)
    offset += part.length
  }
  return output
}

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(new ArrayBuffer(bytes.length))
  copy.set(bytes)
  const stream = new Blob([copy]).stream().pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** Encode RGBA bytes directly as an 8-bit RGBA PNG, without Canvas2D premultiplied-alpha conversion. */
export async function encodeRgbaPng(image: RgbaImage): Promise<Uint8Array<ArrayBuffer>> {
  if (!Number.isInteger(image.width) || !Number.isInteger(image.height) || image.width <= 0 || image.height <= 0) {
    throw new Error('encodeRgbaPng dimensions must be positive integers')
  }
  if (image.data.length !== image.width * image.height * 4) {
    throw new Error('encodeRgbaPng data length does not match image dimensions')
  }

  const header = new Uint8Array(13)
  const headerView = new DataView(header.buffer)
  headerView.setUint32(0, image.width)
  headerView.setUint32(4, image.height)
  header[8] = 8
  header[9] = 6
  header[10] = 0
  header[11] = 0
  header[12] = 0

  const stride = image.width * 4
  const scanlines = new Uint8Array((stride + 1) * image.height)
  for (let y = 0; y < image.height; y += 1) {
    scanlines.set(image.data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1)
  }
  const compressed = await deflate(scanlines)
  return concatenate([
    PNG_SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', compressed),
    chunk('IEND', new Uint8Array(0)),
  ])
}
