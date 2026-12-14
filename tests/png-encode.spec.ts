import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { encodeRgbaPng } from '../src/client/png-encode.js'

function pngChunks(bytes: Uint8Array): Array<{ type: string; data: Uint8Array }> {
  expect(Array.from(bytes.slice(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const chunks: Array<{ type: string; data: Uint8Array }> = []
  let offset = 8
  while (offset < bytes.length) {
    const length = view.getUint32(offset)
    const type = String.fromCharCode(...bytes.slice(offset + 4, offset + 8))
    chunks.push({ type, data: bytes.slice(offset + 8, offset + 8 + length) })
    offset += 12 + length
  }
  return chunks
}

describe('encodeRgbaPng', () => {
  it('writes RGBA bytes losslessly, including translucent pixels', async () => {
    const data = new Uint8ClampedArray([
      100, 200, 50, 77, 1, 2, 3, 0,
      255, 0, 128, 1, 9, 8, 7, 255,
    ])
    const encoded = await encodeRgbaPng({ width: 2, height: 2, data })
    const chunks = pngChunks(encoded)
    expect(chunks.map(chunk => chunk.type)).toEqual(['IHDR', 'IDAT', 'IEND'])

    const header = chunks[0]!.data
    const headerView = new DataView(header.buffer, header.byteOffset, header.byteLength)
    expect(headerView.getUint32(0)).toBe(2)
    expect(headerView.getUint32(4)).toBe(2)
    expect(Array.from(header.slice(8))).toEqual([8, 6, 0, 0, 0])

    const inflated = new Uint8Array(inflateSync(chunks[1]!.data))
    expect(inflated.length).toBe((2 * 4 + 1) * 2)
    for (let row = 0; row < 2; row += 1) {
      const rowStart = row * 9
      expect(inflated[rowStart]).toBe(0)
      expect(Array.from(inflated.slice(rowStart + 1, rowStart + 9))).toEqual(Array.from(data.slice(row * 8, row * 8 + 8)))
    }
  })

  it('rejects data whose length does not match the dimensions', async () => {
    await expect(encodeRgbaPng({ width: 2, height: 2, data: new Uint8ClampedArray(4) })).rejects.toThrow(/data length/)
  })
})
