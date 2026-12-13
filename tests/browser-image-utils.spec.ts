import { expect, it } from 'vitest'
import { createZipBlob } from '../src/client/browser-image-utils.js'

it('marks UTF-8 archive member names in local and central headers', async () => {
  const blob = createZipBlob([{ name: '小红书.png', data: new Uint8Array([1, 2, 3]) }])
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  expect(view.getUint32(0, true)).toBe(0x04034b50)
  expect(view.getUint16(6, true) & 0x0800).toBe(0x0800)
  let central = -1
  for (let index = 0; index + 4 < bytes.length; index++) {
    if (view.getUint32(index, true) === 0x02014b50) {
      central = index
      break
    }
  }
  expect(central).toBeGreaterThan(0)
  expect(view.getUint16(central + 8, true) & 0x0800).toBe(0x0800)
})
