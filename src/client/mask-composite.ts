/** ImageData-compatible RGBA pixels. */
export interface RgbaImage {
  readonly width: number
  readonly height: number
  readonly data: Uint8ClampedArray
}

/** One byte per pixel; any nonzero value counts as painted. */
export interface MaskPlane {
  readonly width: number
  readonly height: number
  readonly data: Uint8Array
}

/** Default relative aspect-ratio tolerance. */
export const ASPECT_TOLERANCE = 0.02

/** Result of comparing an output image aspect ratio with its source. */
export type AspectCheck = { ok: true } | { ok: false; ratioError: number }

/** ratioError = |(result.w/result.h) / (original.w/original.h) - 1|; ok when ratioError <= tolerance. */
export function checkAspect(
  original: { width: number; height: number },
  result: { width: number; height: number },
  tolerance = ASPECT_TOLERANCE,
): AspectCheck {
  const ratioError = Math.abs(
    (result.width * original.height - result.height * original.width)
      / (result.height * original.width),
  )
  return ratioError <= tolerance ? { ok: true } : { ok: false, ratioError }
}

function intersection(f: Float64Array, q: number, p: number): number {
  return ((f[q]! + q * q) - (f[p]! + p * p)) / (2 * q - 2 * p)
}

function squaredDistance1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0
  v[0] = 0
  z[0] = -Infinity
  z[1] = Infinity
  for (let q = 1; q < n; q += 1) {
    let s = intersection(f, q, v[k]!)
    while (s <= z[k]!) {
      k -= 1
      s = intersection(f, q, v[k]!)
    }
    k += 1
    v[k] = q
    z[k] = s
    z[k + 1] = Infinity
  }
  k = 0
  for (let q = 0; q < n; q += 1) {
    while (z[k + 1]! < q) k += 1
    const x = q - v[k]!
    d[q] = x * x + f[v[k]!]!
  }
}

/** Exact Euclidean distance (px) from each pixel to the nearest painted pixel: 0 on painted pixels, Infinity everywhere when nothing is painted. */
export function maskDistance(mask: MaskPlane): Float32Array {
  const { width, height, data } = mask
  const count = width * height
  const distance = new Float32Array(count)
  let painted = false
  for (let i = 0; i < count; i += 1) {
    if (data[i] !== 0) {
      painted = true
      break
    }
  }
  if (!painted) return distance.fill(Infinity)

  const large = width * width + height * height + 1
  const squared = new Float64Array(count)
  for (let i = 0; i < count; i += 1) squared[i] = data[i] === 0 ? large : 0

  const length = Math.max(width, height)
  const f = new Float64Array(length)
  const d = new Float64Array(length)
  const v = new Int32Array(length)
  const z = new Float64Array(length + 1)

  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) f[y] = squared[y * width + x]!
    squaredDistance1d(f, height, d, v, z)
    for (let y = 0; y < height; y += 1) squared[y * width + x] = d[y]!
  }
  for (let y = 0; y < height; y += 1) {
    const row = y * width
    for (let x = 0; x < width; x += 1) f[x] = squared[row + x]!
    squaredDistance1d(f, width, d, v, z)
    for (let x = 0; x < width; x += 1) squared[row + x] = d[x]!
  }
  for (let i = 0; i < count; i += 1) distance[i] = Math.sqrt(squared[i]!)
  return distance
}

/** Fill unpainted holes fully enclosed by painted pixels, using 4-connectivity. */
export function fillMaskHoles(mask: MaskPlane): MaskPlane {
  const { width, height, data } = mask
  const count = width * height
  const filled = new Uint8Array(data)
  if (count === 0) return { width, height, data: filled }
  const outside = new Uint8Array(count)
  const stack: number[] = []
  const push = (index: number): void => {
    if (outside[index] !== 0 || data[index] !== 0) return
    outside[index] = 1
    stack.push(index)
  }
  for (let x = 0; x < width; x += 1) {
    push(x)
    push((height - 1) * width + x)
  }
  for (let y = 0; y < height; y += 1) {
    push(y * width)
    push(y * width + width - 1)
  }
  while (stack.length > 0) {
    const index = stack.pop()!
    const x = index % width
    const y = Math.floor(index / width)
    if (x > 0) push(index - 1)
    if (x + 1 < width) push(index + 1)
    if (y > 0) push(index - width)
    if (y + 1 < height) push(index + width)
  }
  for (let i = 0; i < count; i += 1) {
    if (data[i] === 0 && outside[i] === 0) filled[i] = 255
  }
  return { width, height, data: filled }
}

/** Mask growth and feather distances in pixels. */
export interface BlendRadii {
  grow: number
  feather: number
}

/** grow = max(3, round(0.01 * min(w,h))), feather = max(4, round(0.02 * min(w,h))). */
export function defaultBlendRadii(width: number, height: number): BlendRadii {
  const shortest = Math.min(width, height)
  return {
    grow: Math.max(3, Math.round(0.01 * shortest)),
    feather: Math.max(4, Math.round(0.02 * shortest)),
  }
}

/** alpha = 1 when d <= grow; (grow + feather - d) / feather when grow < d < grow + feather; 0 when d >= grow + feather (and for Infinity). feather === 0 means a hard edge: 1 when d <= grow else 0 (no division by zero). */
export function blendAlpha(distance: Float32Array, radii: BlendRadii): Float32Array {
  const alpha = new Float32Array(distance.length)
  for (let i = 0; i < distance.length; i += 1) {
    const d = distance[i]!
    if (d <= radii.grow) {
      alpha[i] = 1
    } else if (radii.feather === 0 || d >= radii.grow + radii.feather) {
      alpha[i] = 0
    } else {
      alpha[i] = (radii.grow + radii.feather - d) / radii.feather
    }
  }
  return alpha
}

/** Shift result colors inside the blend region so they meet the original at the boundary; returns a new image, alpha bytes untouched. */
export function matchBoundaryColor(original: RgbaImage, result: RgbaImage, distance: Float32Array, radii: BlendRadii): RgbaImage {
  if (original.width !== result.width || original.height !== result.height) {
    throw new Error('matchBoundaryColor image dimensions differ')
  }
  const { width, height } = original
  const pixels = width * height
  if (distance.length !== pixels) {
    throw new Error('matchBoundaryColor distance length does not match image dimensions')
  }
  const output = new Uint8ClampedArray(result.data)
  const edge = radii.grow + radii.feather
  const ring: number[] = []
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let index = 0; index < pixels; index += 1) {
    const d = distance[index]!
    if (d > edge && d <= edge + 3) ring.push(index)
    if (d < edge) {
      const x = index % width
      const y = Math.floor(index / width)
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
  if (ring.length === 0 || maxX < 0) return { width, height, data: output }

  const sampleCount = Math.min(256, ring.length)
  const samples: Array<{ x: number; y: number; diff: [number, number, number] }> = []
  for (let sampleIndex = 0; sampleIndex < sampleCount; sampleIndex += 1) {
    const ringIndex = ring.length === 1 ? 0 : Math.round(sampleIndex * (ring.length - 1) / (sampleCount - 1))
    const pixel = ring[ringIndex]!
    const centerX = pixel % width
    const centerY = Math.floor(pixel / width)
    const sums = [0, 0, 0]
    let count = 0
    const boxMinX = Math.max(0, centerX - 4)
    const boxMaxX = Math.min(width - 1, centerX + 4)
    const boxMinY = Math.max(0, centerY - 4)
    const boxMaxY = Math.min(height - 1, centerY + 4)
    for (let y = boxMinY; y <= boxMaxY; y += 1) {
      for (let x = boxMinX; x <= boxMaxX; x += 1) {
        const byte = (y * width + x) * 4
        for (let channel = 0; channel < 3; channel += 1) {
          sums[channel]! += original.data[byte + channel]! - result.data[byte + channel]!
        }
        count += 1
      }
    }
    samples.push({
      x: centerX,
      y: centerY,
      diff: [sums[0]! / count, sums[1]! / count, sums[2]! / count],
    })
  }

  const xs: number[] = []
  for (let x = minX; x < maxX; x += 4) xs.push(x)
  if (xs.length === 0 || xs[xs.length - 1] !== maxX) xs.push(maxX)
  const ys: number[] = []
  for (let y = minY; y < maxY; y += 4) ys.push(y)
  if (ys.length === 0 || ys[ys.length - 1] !== maxY) ys.push(maxY)

  const fieldAt = (x: number, y: number): [number, number, number] => {
    const sums = [0, 0, 0]
    let weightSum = 0
    for (const sample of samples) {
      const dx = x - sample.x
      const dy = y - sample.y
      const weight = 1 / Math.max(dx * dx + dy * dy, 1)
      weightSum += weight
      for (let channel = 0; channel < 3; channel += 1) sums[channel]! += weight * sample.diff[channel]!
    }
    return [sums[0]! / weightSum, sums[1]! / weightSum, sums[2]! / weightSum]
  }

  const gridWidth = xs.length
  const grid = new Float64Array(gridWidth * ys.length * 3)
  for (let gy = 0; gy < ys.length; gy += 1) {
    for (let gx = 0; gx < gridWidth; gx += 1) {
      const value = fieldAt(xs[gx]!, ys[gy]!)
      const index = (gy * gridWidth + gx) * 3
      grid[index] = value[0]
      grid[index + 1] = value[1]
      grid[index + 2] = value[2]
    }
  }

  for (let y = minY; y <= maxY; y += 1) {
    const gy = ys.length === 1 ? 0 : Math.min(ys.length - 2, Math.floor((y - minY) / 4))
    const gyNext = ys.length === 1 ? gy : gy + 1
    const y0 = ys[gy]!
    const yFraction = ys.length === 1 ? 0 : (y - y0) / (ys[gyNext]! - y0)
    for (let x = minX; x <= maxX; x += 1) {
      const pixel = y * width + x
      if (distance[pixel]! >= edge) continue
      const gx = gridWidth === 1 ? 0 : Math.min(gridWidth - 2, Math.floor((x - minX) / 4))
      const gxNext = gridWidth === 1 ? gx : gx + 1
      const x0 = xs[gx]!
      const xFraction = gridWidth === 1 ? 0 : (x - x0) / (xs[gxNext]! - x0)
      const topLeft = (gy * gridWidth + gx) * 3
      const topRight = (gy * gridWidth + gxNext) * 3
      const bottomLeft = (gyNext * gridWidth + gx) * 3
      const bottomRight = (gyNext * gridWidth + gxNext) * 3
      const byte = pixel * 4
      for (let channel = 0; channel < 3; channel += 1) {
        const top = grid[topLeft + channel]! * (1 - xFraction) + grid[topRight + channel]! * xFraction
        const bottom = grid[bottomLeft + channel]! * (1 - xFraction) + grid[bottomRight + channel]! * xFraction
        const field = top * (1 - yFraction) + bottom * yFraction
        output[byte + channel] = Math.min(255, Math.max(0, Math.round(result.data[byte + channel]! + field)))
      }
    }
  }
  return { width, height, data: output }
}

/** Returns new RGBA bytes. Where alpha === 0 the 4 original bytes are copied verbatim; elsewhere each of the 4 channels (RGB and A alike) = Math.round(a * result + (1 - a) * original). */
export function compositeMasked(original: RgbaImage, result: RgbaImage, alpha: Float32Array): Uint8ClampedArray {
  if (original.width !== result.width || original.height !== result.height) {
    throw new Error('compositeMasked image dimensions differ')
  }
  const pixels = original.width * original.height
  if (alpha.length !== pixels) {
    throw new Error('compositeMasked alpha length does not match image dimensions')
  }
  const output = new Uint8ClampedArray(pixels * 4)
  for (let byte = 0; byte < output.length; byte += 4) {
    const a = alpha[byte / 4]!
    if (a === 0) {
      output[byte] = original.data[byte]!
      output[byte + 1] = original.data[byte + 1]!
      output[byte + 2] = original.data[byte + 2]!
      output[byte + 3] = original.data[byte + 3]!
    } else {
      for (let channel = 0; channel < 4; channel += 1) {
        const index = byte + channel
        output[index] = Math.round(a * result.data[index]! + (1 - a) * original.data[index]!)
      }
    }
  }
  return output
}
