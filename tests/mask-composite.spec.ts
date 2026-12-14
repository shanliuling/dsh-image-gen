import { describe, expect, it } from 'vitest'
import {
  blendAlpha,
  checkAspect,
  compositeMasked,
  defaultBlendRadii,
  fillMaskHoles,
  maskDistance,
  matchBoundaryColor,
} from '../src/client/mask-composite.js'
import type { MaskPlane, RgbaImage } from '../src/client/mask-composite.js'

function mulberry32(seed: number): () => number {
  let state = seed
  return () => {
    state += 0x6d2b79f5
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function randomImage(width: number, height: number, random: () => number): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < data.length; i += 1) data[i] = Math.floor(random() * 256)
  return { width, height, data }
}

function makeMask(width: number, height: number, painted: (x: number, y: number) => boolean): MaskPlane {
  const data = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (painted(x, y)) data[y * width + x] = 255
    }
  }
  return { width, height, data }
}

function bytesAt(data: Uint8ClampedArray, pixel: number): number[] {
  return Array.from(data.slice(pixel * 4, pixel * 4 + 4))
}

describe('compositeMasked', () => {
  it('locks original bytes outside the mask and result bytes inside it', () => {
    const random = mulberry32(0xdecafbad)
    const original = randomImage(64, 48, random)
    const result = randomImage(64, 48, random)
    const mask = makeMask(64, 48, (x, y) => (x - 32) ** 2 + (y - 24) ** 2 <= 8 ** 2)
    const alpha = blendAlpha(mask, { feather: 4 })
    const output = compositeMasked(original, result, alpha)

    let feathered = 0
    let unpainted = 0
    for (let pixel = 0; pixel < 64 * 48; pixel += 1) {
      const a = alpha[pixel]!
      if (mask.data[pixel] === 0) {
        unpainted += 1
        expect(a).toBe(0)
        expect(bytesAt(output, pixel)).toEqual(bytesAt(original.data, pixel))
      }
      if (a === 1) expect(bytesAt(output, pixel)).toEqual(bytesAt(result.data, pixel))
      if (a > 0 && a < 1) feathered += 1
    }
    expect(unpainted).toBeGreaterThan(0)
    expect(feathered).toBeGreaterThan(0)
  })

  it('blends the alpha channel like RGB', () => {
    const original: RgbaImage = { width: 1, height: 1, data: new Uint8ClampedArray([0, 0, 0, 0]) }
    const result: RgbaImage = { width: 1, height: 1, data: new Uint8ClampedArray([200, 100, 50, 255]) }
    expect(Array.from(compositeMasked(original, result, new Float32Array([0.5])))).toEqual([100, 50, 25, 128])
  })

  it('throws for image dimension mismatches', () => {
    const original = randomImage(2, 2, mulberry32(1))
    const result = randomImage(3, 2, mulberry32(2))
    expect(() => compositeMasked(original, result, new Float32Array(4))).toThrow(/dimensions differ/)
  })
})

describe('maskDistance', () => {
  it('returns Infinity everywhere for an empty mask', () => {
    const mask: MaskPlane = { width: 9, height: 7, data: new Uint8Array(9 * 7) }
    const distance = maskDistance(mask)
    expect(Array.from(distance).every(value => value === Infinity)).toBe(true)

    const alpha = blendAlpha(mask, { feather: 4 })
    expect(Array.from(alpha).every(value => value === 0)).toBe(true)

    const original = randomImage(9, 7, mulberry32(3))
    const result = randomImage(9, 7, mulberry32(4))
    const output = compositeMasked(original, result, alpha)
    expect(Array.from(output)).toEqual(Array.from(original.data))
  })

  it('matches exact Euclidean distances for one painted pixel', () => {
    const mask = makeMask(11, 11, (x, y) => x === 5 && y === 5)
    const distance = maskDistance(mask)
    const at = (x: number, y: number) => distance[y * 11 + x]!
    expect(at(5, 5)).toBe(0)
    expect(at(8, 9)).toBe(5)
    expect(at(0, 0)).toBeCloseTo(Math.sqrt(50), 4)
  })

  it('matches brute force on a random sparse mask', () => {
    const width = 37
    const height = 23
    const random = mulberry32(0x5eed)
    const mask = makeMask(width, height, () => random() < 0.03)
    const painted: Array<[number, number]> = []
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (mask.data[y * width + x] !== 0) painted.push([x, y])
      }
    }
    expect(painted.length).toBeGreaterThan(0)

    const distance = maskDistance(mask)
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let nearest = Infinity
        for (const [px, py] of painted) {
          nearest = Math.min(nearest, (x - px) ** 2 + (y - py) ** 2)
        }
        expect(distance[y * width + x]!).toBeCloseTo(Math.sqrt(nearest), 4)
      }
    }
  })
})

describe('blendAlpha', () => {
  it('ramps inside the mask boundary and is exactly zero outside it', () => {
    const mask = makeMask(10, 1, x => x >= 3 && x <= 6)
    const alpha = blendAlpha(mask, { feather: 2 })
    expect(Array.from(alpha)).toEqual([0, 0, 0, 0.5, 1, 1, 0.5, 0, 0, 0])
  })

  it('multiplies the ramp by partial mask coverage', () => {
    const mask: MaskPlane = { width: 3, height: 1, data: new Uint8Array([0, 128, 0]) }
    const alpha = blendAlpha(mask, { feather: 2 })
    expect(alpha[1]).toBeCloseTo((128 / 255) * 0.5, 6)
  })

  it('uses a hard edge when feather is zero', () => {
    const mask: MaskPlane = { width: 3, height: 1, data: new Uint8Array([0, 255, 0]) }
    const alpha = blendAlpha(mask, { feather: 0 })
    expect(Array.from(alpha)).toEqual([0, 1, 0])
  })
})

describe('defaultBlendRadii', () => {
  it('scales with the shorter image side and keeps minimums', () => {
    expect(defaultBlendRadii(1024, 1536)).toEqual({ feather: 20 })
    expect(defaultBlendRadii(100, 100)).toEqual({ feather: 4 })
    expect(defaultBlendRadii(1254, 1254)).toEqual({ feather: 25 })
  })
})

describe('checkAspect', () => {
  it('accepts matching aspect ratios', () => {
    expect(checkAspect({ width: 1254, height: 1254 }, { width: 1024, height: 1024 })).toEqual({ ok: true })
    expect(checkAspect({ width: 1536, height: 1024 }, { width: 1536, height: 1024 })).toEqual({ ok: true })
  })

  it('rejects a changed aspect ratio with the relative ratio error', () => {
    const check = checkAspect({ width: 1024, height: 1536 }, { width: 1024, height: 1024 })
    expect(check.ok).toBe(false)
    if (!check.ok) expect(check.ratioError).toBeCloseTo(0.5, 6)
  })

  it('accepts a ratio exactly at an explicit tolerance', () => {
    expect(checkAspect({ width: 100, height: 100 }, { width: 102, height: 100 }, 0.02)).toEqual({ ok: true })
  })
})

describe('matchBoundaryColor', () => {
  const radii = { feather: 5 }
  const circleMask = () => makeMask(80, 60, (x, y) => (x - 40) ** 2 + (y - 30) ** 2 <= 12 ** 2)

  function solidImage(width: number, height: number, rgba: [number, number, number, number]): RgbaImage {
    const data = new Uint8ClampedArray(width * height * 4)
    for (let pixel = 0; pixel < width * height; pixel += 1) data.set(rgba, pixel * 4)
    return { width, height, data }
  }

  function gradientImages(): { original: RgbaImage; result: RgbaImage } {
    const original = solidImage(80, 60, [0, 0, 0, 255])
    const result = solidImage(80, 60, [0, 0, 0, 255])
    for (let y = 0; y < 60; y += 1) {
      for (let x = 0; x < 80; x += 1) {
        const byte = (y * 80 + x) * 4
        const value = x * 3
        original.data[byte] = value
        original.data[byte + 1] = value
        original.data[byte + 2] = value
        const lifted = Math.min(255, value + 20)
        result.data[byte] = lifted
        result.data[byte + 1] = lifted
        result.data[byte + 2] = lifted
      }
    }
    return { original, result }
  }

  it('removes a flat color offset inside the target and from the final composite', () => {
    const original = solidImage(80, 60, [100, 100, 100, 255])
    const result = solidImage(80, 60, [130, 130, 130, 255])
    const distance = maskDistance(circleMask())
    const corrected = matchBoundaryColor(original, result, distance, radii)
    for (let pixel = 0; pixel < 80 * 60; pixel += 1) {
      if (distance[pixel]! >= radii.feather) continue
      for (let channel = 0; channel < 3; channel += 1) {
        expect(Math.abs(corrected.data[pixel * 4 + channel]! - 100)).toBeLessThanOrEqual(1)
      }
    }
    const composited = compositeMasked(original, corrected, blendAlpha(circleMask(), radii))
    for (let pixel = 0; pixel < 80 * 60; pixel += 1) {
      for (let channel = 0; channel < 3; channel += 1) {
        expect(Math.abs(composited[pixel * 4 + channel]! - 100)).toBeLessThanOrEqual(1)
      }
    }
  })

  it('removes a constant offset from a gradient without flattening the gradient', () => {
    const { original, result } = gradientImages()
    const distance = maskDistance(circleMask())
    const corrected = matchBoundaryColor(original, result, distance, radii)
    for (let pixel = 0; pixel < 80 * 60; pixel += 1) {
      if (distance[pixel]! >= radii.feather) continue
      for (let channel = 0; channel < 3; channel += 1) {
        expect(Math.abs(corrected.data[pixel * 4 + channel]! - original.data[pixel * 4 + channel]!)).toBeLessThanOrEqual(2)
      }
    }
  })

  it('preserves high-frequency new content while applying the low-frequency correction', () => {
    const { original, result } = gradientImages()
    for (let cellY = 0; cellY < 6; cellY += 1) {
      for (let cellX = 0; cellX < 6; cellX += 1) {
        const value = (cellX + cellY) % 2 === 0 ? 40 : 200
        for (let dy = 0; dy < 2; dy += 1) {
          for (let dx = 0; dx < 2; dx += 1) {
            const x = 34 + cellX * 2 + dx
            const y = 24 + cellY * 2 + dy
            const byte = (y * 80 + x) * 4
            result.data[byte] = value
            result.data[byte + 1] = value
            result.data[byte + 2] = value
          }
        }
      }
    }
    const spread = (image: RgbaImage): number => {
      let min = 255
      let max = 0
      for (let y = 24; y < 36; y += 1) {
        for (let x = 34; x < 46; x += 1) {
          const value = image.data[(y * 80 + x) * 4]!
          min = Math.min(min, value)
          max = Math.max(max, value)
        }
      }
      return max - min
    }
    const before = spread(result)
    const corrected = matchBoundaryColor(original, result, maskDistance(circleMask()), radii)
    expect(Math.abs(spread(corrected) - before)).toBeLessThanOrEqual(2)
  })

  it('keeps alpha bytes and non-target pixels from the result image', () => {
    const original = solidImage(80, 60, [100, 100, 100, 255])
    const result = solidImage(80, 60, [130, 130, 130, 255])
    for (let pixel = 0; pixel < 80 * 60; pixel += 1) result.data[pixel * 4 + 3] = 90 + (pixel % 50)
    const distance = maskDistance(circleMask())
    const corrected = matchBoundaryColor(original, result, distance, radii)
    for (let pixel = 0; pixel < 80 * 60; pixel += 1) {
      expect(corrected.data[pixel * 4 + 3]).toBe(result.data[pixel * 4 + 3]!)
      if (distance[pixel]! >= radii.feather) {
        expect(bytesAt(corrected.data, pixel)).toEqual(bytesAt(result.data, pixel))
      }
    }
  })

  it('returns result colors unchanged when no boundary ring exists', () => {
    const original = solidImage(80, 60, [100, 100, 100, 255])
    const result = solidImage(80, 60, [130, 130, 130, 255])
    const distance = maskDistance({ width: 80, height: 60, data: new Uint8Array(80 * 60).fill(255) })
    const corrected = matchBoundaryColor(original, result, distance, radii)
    expect(Array.from(corrected.data)).toEqual(Array.from(result.data))
  })

  it('throws for dimension and distance length mismatches', () => {
    const original = randomImage(2, 2, mulberry32(11))
    const result = randomImage(3, 2, mulberry32(12))
    expect(() => matchBoundaryColor(original, result, new Float32Array(6), radii)).toThrow(/dimensions differ/)
    const sameSize = randomImage(2, 2, mulberry32(13))
    expect(() => matchBoundaryColor(original, sameSize, new Float32Array(3), radii)).toThrow(/distance length/)
  })
})

describe('fillMaskHoles', () => {
  it('fills the interior of a closed ring', () => {
    const mask = makeMask(7, 7, (x, y) => (x === 1 || x === 5 || y === 1 || y === 5) && x >= 1 && x <= 5 && y >= 1 && y <= 5)
    const before = Array.from(mask.data)
    const filled = fillMaskHoles(mask)
    expect(filled.data[3 * 7 + 3]).toBe(255)
    expect(Array.from(mask.data)).toEqual(before)
  })

  it('leaves a U-shaped interior open when its opening reaches the border', () => {
    const mask = makeMask(7, 7, (x, y) => (x === 1 && y >= 1 && y <= 5) || (x === 4 && y >= 1 && y <= 5) || (y === 5 && x >= 1 && x <= 4))
    const filled = fillMaskHoles(mask)
    expect(filled.data[3 * 7 + 2]).toBe(0)
  })

  it('keeps an empty mask empty', () => {
    const filled = fillMaskHoles({ width: 4, height: 3, data: new Uint8Array(12) })
    expect(Array.from(filled.data)).toEqual(Array.from(new Uint8Array(12)))
  })
})
