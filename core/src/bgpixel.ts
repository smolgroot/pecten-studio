// Background pixelizer: turns a picture into a background the build accepts. A sprite
// has one palette; a background gives every 8 × 8 tile one of up to 16 palettes of 15
// colours, so the colours are fitted tile by tile. Each step works on plain RGBA so the
// studio, tests and tools can use them one by one: frame, adjust, smooth, fit palettes.
import { MAX_BG_TILES, backgroundCost } from './budget.ts'
import type { ArtResult } from './budget.ts'
import { fromBgr555, toBgr555 } from './gba.ts'
import { BAYER, buildPalette, colourDistance } from './pixelart.ts'
import type { PixelDither, PixelImage, Swatch } from './pixelart.ts'

type Rgb = [number, number, number]

/** How the picture is made to fill the size: cropped, letterboxed, or stretched out of shape. */
export type BgFraming = 'fill' | 'fit' | 'stretch'
/** Screen pixels a block of the result covers. Only these divide a tile, so a block never crosses a tile border. */
export type BgPixelSize = 1 | 2 | 4 | 8
export const BG_PIXEL_SIZES: readonly BgPixelSize[] = [1, 2, 4, 8]

/** The sizes a GBA text background can be, with the screen first. */
export const BG_SIZES: ReadonlyArray<{ label: string; width: number; height: number }> = [
  { label: 'Screen', width: 240, height: 160 },
  { label: '256 × 256', width: 256, height: 256 },
  { label: '512 × 256', width: 512, height: 256 },
  { label: '256 × 512', width: 256, height: 512 },
  { label: '512 × 512', width: 512, height: 512 },
]
/** The largest side a background can have. */
export const BG_MAX_SIZE = 512

export interface BgPixelOptions {
  width: number
  height: number
  framing: BgFraming
  /** `#rrggbb` of the bars in `fit`. */
  fill: string
  /** −1 to 1: where the crop sits across and down in `fill`; 0 is the middle. */
  panX: number
  panY: number
  /** 1 to 4: how far `fill` zooms into the picture. */
  zoom: number
  pixel: BgPixelSize
  /** −100 to 100 each; 0 leaves the picture as it is. */
  brightness: number
  contrast: number
  saturation: number
  /** 0 to 100: evens out noise in flat areas and keeps edges. */
  smoothing: number
  /** Most palettes the result may need, 1 to 16. */
  palettes: number
  /** Colours in each palette, 1 to 15. */
  colours: number
  dither: PixelDither
  /** Most different tiles the result may have, 1 to 1024: the most alike are merged until it fits. */
  tiles: number
}

export const DEFAULT_BGPIXEL: BgPixelOptions = {
  width: 240,
  height: 160,
  framing: 'fill',
  fill: '#000000',
  panX: 0,
  panY: 0,
  zoom: 1,
  pixel: 2,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  smoothing: 30,
  palettes: 8,
  colours: 15,
  dither: 'none',
  tiles: MAX_BG_TILES,
}

export interface BgPixelResult extends PixelImage {
  /** The palettes the colours were fitted to, each `#rrggbb`. */
  palettes: string[][]
  /** The palette of each 8 × 8 tile, left to right, top to bottom. */
  tilePalettes: number[]
  /** What the build makes of the result. */
  cost: ArtResult
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const toHex = ([r, g, b]: Rgb) => `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`
function parseHex(hex: string): Rgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  const v = m ? parseInt(m[1]!, 16) : 0
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
}
const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b

/** A custom size made fit for a background: whole tiles, from one tile to {@link BG_MAX_SIZE}. */
export function bgSize(width: number, height: number): { width: number; height: number } {
  const side = (v: number) => clamp(Math.round((Number.isFinite(v) ? v : 8) / 8) * 8, 8, BG_MAX_SIZE)
  return { width: side(width), height: side(height) }
}

// ---------------------------------------------------------------------------------------
// Framing

export interface FrameOptions {
  width: number
  height: number
  framing: BgFraming
  fill: string
  panX: number
  panY: number
  zoom: number
}

/** Which source pixels, with what weight, make up each target pixel along one side. Area average when shrinking. */
function weights(start: number, length: number, target: number, limit: number): Array<Array<[number, number]>> {
  const out: Array<Array<[number, number]>> = []
  const step = length / target
  for (let d = 0; d < target; d++) {
    let a = start + d * step
    let b = a + step
    // Growing: one source pixel's worth around the centre, so the picture is not blurred to nothing.
    if (b - a < 1) {
      const mid = (a + b) / 2
      a = mid - 0.5
      b = mid + 0.5
    }
    a = clamp(a, 0, limit)
    b = clamp(b, 0, limit)
    const list: Array<[number, number]> = []
    for (let i = Math.floor(a); i < Math.ceil(b) && i < limit; i++) {
      const w = Math.min(b, i + 1) - Math.max(a, i)
      if (w > 0) list.push([i, w])
    }
    if (!list.length) list.push([clamp(Math.floor(a), 0, limit - 1), 1])
    out.push(list)
  }
  return out
}

/**
 * Draws the picture into a `width` × `height` image: `fill` covers it and crops what is
 * left over (where, by `panX` and `panY`, and how close, by `zoom`), `fit` shows it whole
 * with bars of `fill` colour, `stretch` covers it out of shape. Transparent parts of the
 * picture show the fill colour; the result is opaque.
 */
export function frame(source: PixelImage, options: FrameOptions): PixelImage {
  const { width: W, height: H } = options
  const { width: sw, height: sh, rgba: src } = source
  const bg = parseHex(options.fill)
  const out: PixelImage = { width: W, height: H, rgba: new Uint8ClampedArray(W * H * 4) }
  for (let i = 0; i < W * H; i++) out.rgba.set([bg[0], bg[1], bg[2], 255], i * 4)
  if (!sw || !sh || !W || !H) return out

  // The part of the source shown, and the part of the target it goes into.
  let sx = 0, sy = 0, cw = sw, ch = sh
  let dx = 0, dy = 0, dw = W, dh = H
  if (options.framing === 'fill') {
    const zoom = clamp(options.zoom, 1, 4)
    const scale = Math.max(W / sw, H / sh) * zoom
    cw = Math.min(sw, W / scale)
    ch = Math.min(sh, H / scale)
    sx = ((sw - cw) * (clamp(options.panX, -1, 1) + 1)) / 2
    sy = ((sh - ch) * (clamp(options.panY, -1, 1) + 1)) / 2
  } else if (options.framing === 'fit') {
    const scale = Math.min(W / sw, H / sh)
    dw = clamp(Math.round(sw * scale), 1, W)
    dh = clamp(Math.round(sh * scale), 1, H)
    dx = Math.floor((W - dw) / 2)
    dy = Math.floor((H - dh) / 2)
  }

  const across = weights(sx, cw, dw, sw)
  const down = weights(sy, ch, dh, sh)
  // Across first, into rows of premultiplied colour, then down.
  const rows = new Float32Array(sh * dw * 4)
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < dw; x++) {
      let r = 0, g = 0, b = 0, a = 0, t = 0
      for (const [i, w] of across[x]!) {
        const s = (y * sw + i) * 4
        const alpha = (src[s + 3]! / 255) * w
        r += src[s]! * alpha; g += src[s + 1]! * alpha; b += src[s + 2]! * alpha; a += alpha; t += w
      }
      const o = (y * dw + x) * 4
      rows[o] = r / t; rows[o + 1] = g / t; rows[o + 2] = b / t; rows[o + 3] = a / t
    }
  }
  for (let y = 0; y < dh; y++) {
    const list = down[y]!
    for (let x = 0; x < dw; x++) {
      let r = 0, g = 0, b = 0, a = 0, t = 0
      for (const [i, w] of list) {
        const s = (i * dw + x) * 4
        r += rows[s]! * w; g += rows[s + 1]! * w; b += rows[s + 2]! * w; a += rows[s + 3]! * w; t += w
      }
      r /= t; g /= t; b /= t; a /= t
      const o = ((y + dy) * W + x + dx) * 4
      out.rgba[o] = r + bg[0] * (1 - a)
      out.rgba[o + 1] = g + bg[1] * (1 - a)
      out.rgba[o + 2] = b + bg[2] * (1 - a)
    }
  }
  return out
}

// ---------------------------------------------------------------------------------------
// Adjustments

export interface AdjustOptions {
  brightness: number
  contrast: number
  saturation: number
}

/** Brightness, contrast and saturation, each −100 to 100, in that order. −100 contrast is flat grey, −100 saturation is greys. */
export function adjust(image: PixelImage, options: AdjustOptions): PixelImage {
  const out: PixelImage = { width: image.width, height: image.height, rgba: new Uint8ClampedArray(image.rgba) }
  const lift = clamp(options.brightness, -100, 100) * 1.28
  const c = clamp(options.contrast, -100, 100) / 100
  const gain = c >= 0 ? 1 + c * 2 : 1 + c
  const sat = 1 + clamp(options.saturation, -100, 100) / 100
  if (!lift && gain === 1 && sat === 1) return out
  const px = out.rgba
  const src = image.rgba
  for (let i = 0; i < px.length; i += 4) {
    let r = src[i]! + lift, g = src[i + 1]! + lift, b = src[i + 2]! + lift
    r = (r - 128) * gain + 128; g = (g - 128) * gain + 128; b = (b - 128) * gain + 128
    const l = luma(r, g, b)
    px[i] = l + (r - l) * sat; px[i + 1] = l + (g - l) * sat; px[i + 2] = l + (b - l) * sat
  }
  return out
}

/**
 * Evens out noise and keeps edges: each pixel becomes the average of itself and the
 * neighbours (3 × 3) whose colour is close to its own. The higher `amount` (0 to 100), the
 * further apart colours may be and the more times it runs. Fewer stray colours in a
 * tile is what lets its palette fit.
 */
export function smooth(image: PixelImage, amount: number): PixelImage {
  const strength = clamp(amount, 0, 100)
  let current: PixelImage = { width: image.width, height: image.height, rgba: new Uint8ClampedArray(image.rgba) }
  if (!strength) return current
  const { width: w, height: h } = image
  const limit = (12 + strength * 0.9) ** 2
  const passes = Math.ceil(strength / 34)
  for (let pass = 0; pass < passes; pass++) {
    const src = current.rgba
    const dst = new Uint8ClampedArray(src)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4
        const r0 = src[o]!, g0 = src[o + 1]!, b0 = src[o + 2]!
        let r = 0, g = 0, b = 0, n = 0
        for (let ny = Math.max(0, y - 1); ny <= Math.min(h - 1, y + 1); ny++) {
          for (let nx = Math.max(0, x - 1); nx <= Math.min(w - 1, x + 1); nx++) {
            const s = (ny * w + nx) * 4
            const d = (src[s]! - r0) ** 2 + (src[s + 1]! - g0) ** 2 + (src[s + 2]! - b0) ** 2
            if (d > limit) continue
            r += src[s]!; g += src[s + 1]!; b += src[s + 2]!; n++
          }
        }
        dst[o] = r / n; dst[o + 1] = g / n; dst[o + 2] = b / n
      }
    }
    current = { width: w, height: h, rgba: dst }
  }
  return current
}

/** Each pixel drawn as an `n` × `n` block. */
export function enlarge(image: PixelImage, n: number): PixelImage {
  if (n === 1) return image
  const w = image.width * n, h = image.height * n
  const out = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    const sy = Math.floor(y / n)
    for (let x = 0; x < w; x++) {
      const s = (sy * image.width + Math.floor(x / n)) * 4
      out.set(image.rgba.subarray(s, s + 4), (y * w + x) * 4)
    }
  }
  return { width: w, height: h, rgba: out }
}

// ---------------------------------------------------------------------------------------
// Palettes tile by tile

export interface TilePaletteOptions {
  /** Palettes to fit, 1 to 16. */
  palettes: number
  /** Colours in each, 1 to 15. */
  colours: number
  dither: PixelDither
  /** Side of a tile in the image's pixels: 8, or 8 / pixel size for an image to be enlarged. */
  tile?: number
  /** Most different tiles, as the build counts them. Left out, there is no limit. */
  tiles?: number
}

export interface TilePaletteResult extends PixelImage {
  palettes: string[][]
  tilePalettes: number[]
}

/** A small seeded generator, so the same picture always gives the same result. */
function random(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A palette's colours on the GBA's grid, each once. */
function onGrid(colours: Rgb[]): Rgb[] {
  const words = new Set(colours.map(([r, g, b]) => toBgr555(clamp(Math.round(r), 0, 255), clamp(Math.round(g), 0, 255), clamp(Math.round(b), 0, 255))))
  return [...words].map((word) => fromBgr555(word))
}

/**
 * Fits the picture to at most `palettes` palettes of `colours` GBA colours, each tile
 * drawn with one of them, so that the build packs it into no more. Palettes are seeded
 * from tiles far apart in colour, tiles and palettes are settled in turn, then the
 * tiles are packed as the build packs them (see `settle`). Dither only ever picks
 * colours of the tile's palette. Width and height must be whole tiles. The result is
 * opaque, and the palettes returned are the ones the build will make.
 */
export function fitTilePalettes(image: PixelImage, options: TilePaletteOptions): TilePaletteResult {
  const { width: w, height: h, rgba: src } = image
  const size = options.tile ?? 8
  const cols = Math.floor(w / size)
  const rows = Math.floor(h / size)
  const count = cols * rows
  const colours = clamp(Math.round(options.colours), 1, 15)
  const k = clamp(Math.round(options.palettes), 1, Math.max(1, Math.min(16, count)))

  // Each tile's colours on the grid, with counts, and its mean colour.
  const swatches: Swatch[][] = []
  const means: Rgb[] = []
  for (let t = 0; t < count; t++) {
    const left = (t % cols) * size, top = Math.floor(t / cols) * size
    const seen = new Map<number, number>()
    let r = 0, g = 0, b = 0
    for (let y = top; y < top + size; y++) {
      for (let x = left; x < left + size; x++) {
        const i = (y * w + x) * 4
        r += src[i]!; g += src[i + 1]!; b += src[i + 2]!
        const word = toBgr555(src[i]!, src[i + 1]!, src[i + 2]!)
        seen.set(word, (seen.get(word) ?? 0) + 1)
      }
    }
    const n = size * size
    means.push([r / n, g / n, b / n])
    swatches.push([...seen].map(([word, c]) => ({ rgb: fromBgr555(word), count: c })))
  }

  // Seeds: k-means++ over the tiles' means.
  const next = random(count * 31 + k)
  const seeds: number[] = [Math.floor(next() * count)]
  const near = means.map((m) => colourDistance(means[seeds[0]!]!, ...m))
  while (seeds.length < k) {
    const total = near.reduce((a, b) => a + b, 0)
    let pick = 0
    if (total > 0) {
      let target = next() * total
      for (pick = 0; pick < count - 1 && (target -= near[pick]!) > 0; pick++);
    } else {
      pick = seeds.length % count
    }
    seeds.push(pick)
    means.forEach((m, t) => { near[t] = Math.min(near[t]!, colourDistance(means[pick]!, ...m)) })
  }
  const assign = new Int32Array(count)
  means.forEach((m, t) => {
    let best = 0, bestD = Infinity
    seeds.forEach((s, p) => {
      const d = colourDistance(means[s]!, ...m)
      if (d < bestD) { bestD = d; best = p }
    })
    assign[t] = best
  })

  // How badly a palette draws a tile: each colour by its nearest.
  const error = (tile: Swatch[], palette: Rgb[]) => {
    let sum = 0
    for (const { rgb: [r, g, b], count } of tile) {
      let best = Infinity
      for (const c of palette) {
        const d = 2 * (c[0] - r) ** 2 + 4 * (c[1] - g) ** 2 + 3 * (c[2] - b) ** 2
        if (d < best) best = d
      }
      sum += best * count
    }
    return sum
  }
  const build = (): Rgb[][] =>
    Array.from({ length: k }, (_, p) => {
      const merged = new Map<number, number>()
      for (let t = 0; t < count; t++) {
        if (assign[t] !== p) continue
        for (const s of swatches[t]!) {
          const word = toBgr555(...s.rgb)
          merged.set(word, (merged.get(word) ?? 0) + s.count)
        }
      }
      return onGrid(buildPalette([...merged].map(([word, c]) => ({ rgb: fromBgr555(word), count: c })), colours))
    })

  let palettes = build()
  const reassign = () => {
    const errors = new Float64Array(count)
    for (let t = 0; t < count; t++) {
      let best = assign[t]!, bestE = Infinity
      palettes.forEach((palette, p) => {
        if (!palette.length) return
        const e = error(swatches[t]!, palette)
        if (e < bestE) { bestE = e; best = p }
      })
      assign[t] = best
      errors[t] = bestE
    }
    // A palette no tile chose takes the tile drawn worst.
    for (let p = 0; p < k; p++) {
      if (assign.includes(p)) continue
      let worst = 0
      for (let t = 1; t < count; t++) if (errors[t]! > errors[worst]!) worst = t
      assign[worst] = p
      errors[worst] = 0
    }
  }
  for (let round = 0; round < 4; round++) {
    reassign()
    palettes = build()
  }
  palettes = palettes.map((p) => (p.length ? p : [[0, 0, 0]]))

  const nearestIn = (palette: Rgb[], r: number, g: number, b: number): Rgb => {
    let best = palette[0]!, bestD = Infinity
    for (const c of palette) {
      const d = colourDistance(c, r, g, b)
      if (d < bestD) { bestD = d; best = c }
    }
    return best
  }
  const nudge = (x: number, y: number, n: number) => (BAYER[(y & 3) * 4 + (x & 3)]! / 16 - 0.47) * Math.min(48, 160 / Math.cbrt(n))
  const spreadError = (rows: Float32Array[], x: number, er: number, eg: number, eb: number) => {
    const add = (row: Float32Array, at: number, f: number) => {
      const o = (at + 1) * 3
      row[o]! += er * f; row[o + 1]! += eg * f; row[o + 2]! += eb * f
    }
    add(rows[0]!, x + 1, 7 / 16)
    add(rows[1]!, x - 1, 3 / 16)
    add(rows[1]!, x, 5 / 16)
    add(rows[1]!, x + 1, 1 / 16)
  }

  // Each tile drawn from its palette, diffusion running across the picture.
  const draw = (assign: Int32Array, palettes: Rgb[][]): Uint8ClampedArray => {
    const out = new Uint8ClampedArray(w * h * 4)
    const cache = new Map<number, Rgb>()
    const errors = options.dither === 'diffusion' ? [new Float32Array((w + 2) * 3), new Float32Array((w + 2) * 3)] : null
    for (let y = 0; y < rows * size; y++) {
      if (errors) { errors[0]!.set(errors[1]!); errors[1]!.fill(0) }
      for (let x = 0; x < cols * size; x++) {
        const i = (y * w + x) * 4
        const p = assign[Math.floor(y / size) * cols + Math.floor(x / size)]!
        let r = src[i]!, g = src[i + 1]!, b = src[i + 2]!
        if (errors) {
          const e = errors[0]!, at = (x + 1) * 3
          r += e[at]!; g += e[at + 1]!; b += e[at + 2]!
        } else if (options.dither === 'ordered') {
          const t = nudge(x, y, palettes[p]!.length)
          r += t; g += t; b += t
        }
        const word = toBgr555(clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255))
        const key = word * 16 + p
        let c = cache.get(key)
        if (!c) {
          c = nearestIn(palettes[p]!, ...fromBgr555(word))
          cache.set(key, c)
        }
        if (errors) spreadError(errors, x, r - c[0], g - c[1], b - c[2])
        out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = 255
      }
    }
    return out
  }
  const errorOf = (out: Uint8ClampedArray) => {
    let sum = 0
    for (let i = 0; i < out.length; i += 4) sum += colourDistance([out[i]!, out[i + 1]!, out[i + 2]!], src[i]!, src[i + 1]!, src[i + 2]!)
    return sum
  }

  // The build mixes the fitted palettes as it packs (see `settle`). The palettes it ends
  // with are a better start for the next try: tiles move to the one that draws them
  // best, the palettes are fitted to their tiles again, and the build packs again.
  let best: { out: Uint8ClampedArray; palettes: number[][]; tilePalettes: number[]; error: number } | null = null
  for (let round = 0; round < 4; round++) {
    const out = draw(assign, palettes)
    const settled = settle(out, src, w, cols, rows, size, colours, k, options.dither, nearestIn, nudge, spreadError)
    const error = errorOf(out)
    if (!best || error < best.error) best = { out, ...settled, error }
    if (round === 3) break
    palettes = settled.palettes.map((p) => p.map((word) => fromBgr555(word)))
    while (palettes.length < k) palettes.push([])
    reassign()
    palettes = build().map((p, i) => (p.length ? p : palettes[i]!.length ? palettes[i]! : [[0, 0, 0]]))
  }
  let { out, palettes: packed, tilePalettes } = best!

  // Too many different tiles: copy the most alike over each other, pack again (keeping
  // tiles as they are where they fit) and count as the build will. Packing can tell two
  // copies apart (they may land in different palettes), so the target tightens by what
  // is still over.
  if (options.tiles !== undefined) {
    const limit = Math.max(1, Math.round(options.tiles))
    let count = distinctTiles(out, w, cols, rows, size, packed, tilePalettes)
    let target = limit
    for (let tries = 0; count > limit && tries < 8; tries++) {
      mergeTiles(out, w, cols, rows, size, target)
      ;({ palettes: packed, tilePalettes } = settle(out, src, w, cols, rows, size, colours, k, options.dither, nearestIn, nudge, spreadError, true))
      count = distinctTiles(out, w, cols, rows, size, packed, tilePalettes)
      target = Math.max(1, target - (count - limit))
    }
  }
  return { width: w, height: h, rgba: out, palettes: packed.map((p) => p.map((word) => toHex(fromBgr555(word)))), tilePalettes }
}

/** Different tiles as the build counts a background's: by palette and the colour index of each pixel. */
function distinctTiles(out: Uint8ClampedArray, w: number, cols: number, rows: number, size: number, palettes: number[][], tilePalettes: number[]): number {
  const seen = new Set<string>()
  for (let t = 0; t < cols * rows; t++) {
    const p = tilePalettes[t]!
    const palette = palettes[p]!
    const left = (t % cols) * size, top = Math.floor(t / cols) * size
    let key = `${p}:`
    for (let y = top; y < top + size; y++) for (let x = left; x < left + size; x++) {
      const i = (y * w + x) * 4
      key += String.fromCharCode(65 + palette.indexOf(toBgr555(out[i]!, out[i + 1]!, out[i + 2]!)))
    }
    seen.add(key)
  }
  return seen.size
}

/**
 * Leaves at most `limit` different tiles by drawing each tile that goes as a copy of the
 * one most like it. The tiles that appear least are merged first, and a merged pair
 * keeps the one that appears more. Neighbours are looked for among tiles close in mean
 * colour, not all of them, so a large picture stays quick. Changes `out` in place.
 */
export function mergeTiles(out: Uint8ClampedArray, w: number, cols: number, rows: number, size: number, limit: number): number {
  const n = size * size * 3
  const groups = new Map<string, { data: Uint8Array; count: number; members: number[] }>()
  for (let t = 0; t < cols * rows; t++) {
    const left = (t % cols) * size, top = Math.floor(t / cols) * size
    const data = new Uint8Array(n)
    let o = 0
    for (let y = top; y < top + size; y++) for (let x = left; x < left + size; x++) {
      const i = (y * w + x) * 4
      data[o++] = out[i]!; data[o++] = out[i + 1]!; data[o++] = out[i + 2]!
    }
    const key = String.fromCharCode(...data)
    const group = groups.get(key)
    if (group) { group.count++; group.members.push(t) } else groups.set(key, { data, count: 1, members: [t] })
  }
  let list = [...groups.values()]
  const distance = (a: Uint8Array, b: Uint8Array) => {
    let sum = 0
    for (let i = 0; i < n; i += 3) sum += 2 * (a[i]! - b[i]!) ** 2 + 4 * (a[i + 1]! - b[i + 1]!) ** 2 + 3 * (a[i + 2]! - b[i + 2]!) ** 2
    return sum
  }
  const WINDOW = 8
  while (list.length > Math.max(1, limit)) {
    // Mean colour of each tile, and the tiles in order of each channel and of brightness.
    const features = list.map((g) => {
      let r = 0, gr = 0, b = 0
      for (let i = 0; i < n; i += 3) { r += g.data[i]!; gr += g.data[i + 1]!; b += g.data[i + 2]! }
      return [r, gr, b, 0.299 * r + 0.587 * gr + 0.114 * b]
    })
    const pairs: Array<{ a: number; b: number; cost: number }> = []
    const best = new Map<number, { b: number; cost: number }>()
    for (let f = 0; f < 4; f++) {
      const order = list.map((_, i) => i).sort((x, y) => features[x]![f]! - features[y]![f]!)
      for (let at = 0; at < order.length; at++) {
        const a = order[at]!
        for (let step = 1; step <= WINDOW && at + step < order.length; step++) {
          const b = order[at + step]!
          const cost = distance(list[a]!.data, list[b]!.data) * Math.min(list[a]!.count, list[b]!.count)
          for (const [x, y] of [[a, b], [b, a]] as const) {
            const known = best.get(x)
            if (!known || cost < known.cost) best.set(x, { b: y, cost })
          }
        }
      }
    }
    for (const [a, { b, cost }] of best) if (a < b || best.get(b)?.b !== a) pairs.push({ a, b, cost })
    pairs.sort((x, y) => x.cost - y.cost)
    // A quarter at a time, so the next round looks again at what the merges left.
    const merges = Math.min(list.length - limit, Math.max(1, Math.ceil(list.length / 4)))
    const used = new Set<number>()
    const dropped = new Set<number>()
    for (const { a, b } of pairs) {
      if (dropped.size >= merges) break
      // A tile takes part in one merge a round, so the next round looks again at what is left.
      if (used.has(a) || used.has(b)) continue
      const [keep, drop] = list[a]!.count >= list[b]!.count ? [a, b] : [b, a]
      list[keep]!.count += list[drop]!.count
      list[keep]!.members.push(...list[drop]!.members)
      used.add(a)
      used.add(b)
      dropped.add(drop)
    }
    list = list.filter((_, i) => !dropped.has(i))
  }
  for (const group of list) {
    for (const t of group.members) {
      const left = (t % cols) * size, top = Math.floor(t / cols) * size
      let o = 0
      for (let y = top; y < top + size; y++) for (let x = left; x < left + size; x++) {
        const i = (y * w + x) * 4
        out[i] = group.data[o++]!; out[i + 1] = group.data[o++]!; out[i + 2] = group.data[o++]!
      }
    }
  }
  return list.length
}

/**
 * The build does not keep the fitted palettes: it packs tiles again, in order, each into
 * the palette that needs the fewest colours added (`pack` in budget.ts). Left alone, that
 * mixes the fitted palettes, fills them with the same colours many times over, and runs
 * out. So the packing is followed here tile by tile, exactly as the build will do it.
 * Each tile is drawn as fitted, or from a palette already there (with room for some of
 * its own colours), whichever is closest once every colour it adds to a palette is
 * counted against it. A tile is never drawn so that it opens a palette past `limit` or
 * fills one past `colours`. What comes out packs into the palettes returned, and the
 * build counts the same.
 */
function settle(
  out: Uint8ClampedArray,
  src: Uint8ClampedArray,
  w: number,
  cols: number,
  rows: number,
  size: number,
  colours: number,
  limit: number,
  dither: PixelDither,
  nearestIn: (palette: Rgb[], r: number, g: number, b: number) => Rgb,
  nudge: (x: number, y: number, n: number) => number,
  spreadError: (rows: Float32Array[], x: number, er: number, eg: number, eb: number) => void,
  keep = false,
): { palettes: number[][]; tilePalettes: number[] } {
  const BUILD_COLOURS = 15
  const palettes: number[][] = []
  const tilePalettes: number[] = []

  const coloursOf = (pixels: Uint8ClampedArray, stride: number, left: number, top: number): number[] => {
    const seen = new Set<number>()
    for (let y = top; y < top + size; y++) for (let x = left; x < left + size; x++) {
      const i = (y * stride + x) * 4
      seen.add(toBgr555(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!))
    }
    return [...seen]
  }
  /** Where the build puts a tile of these colours: a palette, `palettes.length` for a new one, or -1 if it would stop. */
  const buildPick = (set: number[]): number => {
    let best = -1, bestMissing = Infinity
    palettes.forEach((palette, p) => {
      const missing = set.filter((c) => !palette.includes(c)).length
      if (palette.length + missing <= BUILD_COLOURS && missing < bestMissing) { best = p; bestMissing = missing }
    })
    if (best >= 0) return best
    return palettes.length < 16 ? palettes.length : -1
  }
  /** The tile drawn again from `allowed`, into a scratch tile. Diffusion stays inside the tile. */
  const redraw = (left: number, top: number, allowed: Rgb[], dithered = true): { pixels: Uint8ClampedArray; error: number } => {
    const pixels = new Uint8ClampedArray(size * size * 4)
    const errors = dithered && dither === 'diffusion' ? [new Float32Array((size + 2) * 3), new Float32Array((size + 2) * 3)] : null
    let error = 0
    for (let y = 0; y < size; y++) {
      if (errors) { errors[0]!.set(errors[1]!); errors[1]!.fill(0) }
      for (let x = 0; x < size; x++) {
        const i = ((top + y) * w + left + x) * 4
        const r0 = src[i]!, g0 = src[i + 1]!, b0 = src[i + 2]!
        let r = r0, g = g0, b = b0
        if (errors) {
          const e = errors[0]!, at = (x + 1) * 3
          r += e[at]!; g += e[at + 1]!; b += e[at + 2]!
        } else if (dithered && dither === 'ordered') {
          const t = nudge(left + x, top + y, allowed.length)
          r += t; g += t; b += t
        }
        const c = nearestIn(allowed, ...fromBgr555(toBgr555(clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255))))
        if (errors) spreadError(errors, x, r - c[0], g - c[1], b - c[2])
        error += colourDistance(c, r0, g0, b0)
        pixels.set([c[0], c[1], c[2], 255], (y * size + x) * 4)
      }
    }
    return { pixels, error }
  }
  /** Whether the build would take a tile of these colours without going past either limit. */
  const fits = (set: number[]): number => {
    const p = buildPick(set)
    if (p < 0 || p >= limit) return -1
    const palette = palettes[p] ?? []
    const total = palette.length + set.filter((c) => !palette.includes(c)).length
    return total <= colours ? p : -1
  }

  // What a colour added to a palette is worth in drawing error: palettes fill up, and a
  // colour already in one is free to every later tile. Fewer palettes, dearer colours.
  // Tuned on noisy gradients at 1, 4, 8 and 16 palettes.
  const cost = (800 / limit) * size * size
  for (let t = 0; t < cols * rows; t++) {
    const left = (t % cols) * size, top = Math.floor(t / cols) * size
    const added = (set: number[], pick: number) => (pick === palettes.length ? set.length : set.filter((c) => !palettes[pick]!.includes(c)).length)
    const natural = coloursOf(out, w, left, top)
    let best: { pixels: Uint8ClampedArray | null; set: number[]; pick: number; score: number } | null = null
    const naturalPick = fits(natural)
    if (naturalPick >= 0) {
      let error = 0
      for (let y = top; y < top + size; y++) for (let x = left; x < left + size; x++) {
        const i = (y * w + x) * 4
        error += colourDistance([out[i]!, out[i + 1]!, out[i + 2]!], src[i]!, src[i + 1]!, src[i + 2]!)
      }
      best = { pixels: null, set: natural, pick: naturalPick, score: error + cost * added(natural, naturalPick) }
    }
    // After merging, a tile that fits stays as it is, so copies stay copies.
    if (keep && best) {
      if (best.pick === palettes.length) palettes.push([])
      for (const c of best.set) if (!palettes[best.pick]!.includes(c)) palettes[best.pick]!.push(c)
      tilePalettes.push(best.pick)
      continue
    }
    // The tile drawn from each palette there is, alone or with as many of its own colours
    // as still fit. Candidates are scored from the tile's distinct colours, which is exact
    // without dither; only the best are drawn pixel by pixel.
    const own = natural.map((word) => ({ word, count: 0 }))
    const shades = new Map<number, number>()
    for (let y = top; y < top + size; y++) for (let x = left; x < left + size; x++) {
      const i = (y * w + x) * 4
      const entry = own.find((o) => o.word === toBgr555(out[i]!, out[i + 1]!, out[i + 2]!))
      if (entry) entry.count++
      const word = toBgr555(src[i]!, src[i + 1]!, src[i + 2]!)
      shades.set(word, (shades.get(word) ?? 0) + 1)
    }
    own.sort((a, b) => b.count - a.count)
    const tileShades = [...shades].map(([word, count]) => ({ rgb: fromBgr555(word), count }))
    const score = (words: number[]): { set: number[]; error: number } => {
      const allowed = words.map((word) => fromBgr555(word))
      const used = new Set<number>()
      let error = 0
      for (const { rgb: [r, g, b], count } of tileShades) {
        let bi = 0, bd = Infinity
        for (let c = 0; c < allowed.length; c++) {
          const a = allowed[c]!
          const d = 2 * (a[0] - r) ** 2 + 4 * (a[1] - g) ** 2 + 3 * (a[2] - b) ** 2
          if (d < bd) { bd = d; bi = c }
        }
        used.add(words[bi]!)
        error += bd * count
      }
      return { set: [...used], error }
    }
    const candidates: Array<{ words: number[]; set: number[]; pick: number; score: number }> = []
    const consider = (words: number[]) => {
      const { set, error } = score(words)
      const pick = fits(set)
      if (pick >= 0) candidates.push({ words, set, pick, score: error + cost * added(set, pick) })
      return error
    }
    // Every palette as it is, then the closest few with room for some of the tile's own colours.
    const closest = palettes.map((palette, p) => ({ palette, error: consider(palette), p })).sort((a, b) => a.error - b.error)
    for (const { palette } of closest.slice(0, 3)) {
      const room = colours - palette.length
      const extra = own.filter((o) => !palette.includes(o.word)).slice(0, Math.max(0, room)).map((o) => o.word)
      if (extra.length) consider([...palette, ...extra])
    }
    candidates.sort((a, b) => a.score - b.score)
    for (const candidate of candidates.slice(0, dither === 'none' ? 1 : 3)) {
      if (dither === 'none' && best && candidate.score >= best.score) break
      const drawn = redraw(left, top, candidate.words.map((word) => fromBgr555(word)))
      const set = coloursOf(drawn.pixels, size, 0, 0)
      const pick = fits(set)
      if (pick < 0) continue
      const score = drawn.error + cost * added(set, pick)
      if (!best || score < best.score) best = { pixels: drawn.pixels, set, pick, score }
    }
    if (!best) {
      // Dither can bring in a colour the scoring did not: draw from a palette's own
      // colours without it. The build always takes such a tile, as one palette is
      // missing none of them.
      const words = palettes.find((palette) => fits(palette) >= 0) ?? palettes[0]!
      const drawn = redraw(left, top, words.map((word) => fromBgr555(word)), false)
      const set = coloursOf(drawn.pixels, size, 0, 0)
      best = { pixels: drawn.pixels, set, pick: fits(set), score: 0 }
    }
    if (best.pixels) for (let y = 0; y < size; y++) out.set(best.pixels.subarray(y * size * 4, (y + 1) * size * 4), ((top + y) * w + left) * 4)
    if (best.pick === palettes.length) palettes.push([])
    for (const c of best.set) if (!palettes[best.pick]!.includes(c)) palettes[best.pick]!.push(c)
    tilePalettes.push(best.pick)
  }
  return { palettes, tilePalettes }
}

// ---------------------------------------------------------------------------------------
// The whole conversion

/** Frame, adjust, smooth, fit palettes tile by tile, and enlarge to the pixel size. */
export function pixelizeBackground(source: PixelImage, options: BgPixelOptions): BgPixelResult {
  const { width, height } = bgSize(options.width, options.height)
  const n: BgPixelSize = BG_PIXEL_SIZES.includes(options.pixel) ? options.pixel : 1
  const framed = frame(source, { ...options, width: width / n, height: height / n })
  const smoothed = smooth(adjust(framed, options), options.smoothing)
  const fitted = fitTilePalettes(smoothed, { palettes: options.palettes, colours: options.colours, dither: options.dither, tile: 8 / n, tiles: options.tiles })
  const image = enlarge(fitted, n)
  return { ...image, palettes: fitted.palettes, tilePalettes: fitted.tilePalettes, cost: backgroundCost(image.rgba, width, height) }
}
