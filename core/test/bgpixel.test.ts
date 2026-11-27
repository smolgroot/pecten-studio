import { describe, expect, it } from 'vitest'
import {
  BG_PIXEL_SIZES, BG_SIZES, DEFAULT_BGPIXEL, adjust, backgroundCost, bgSize, countColours, fitTilePalettes, frame, fromBgr555, pixelizeBackground, smooth, toBgr555,
} from '../src/index.ts'
import type { BgPixelOptions, PixelImage } from '../src/index.ts'
import { mergeTiles } from '../src/index.ts'

/** A picture filled by `at(x, y)`, which gives RGB. */
function picture(width: number, height: number, at: (x: number, y: number) => [number, number, number]): PixelImage {
  const rgba = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rgba.set([...at(x, y), 255], (y * width + x) * 4)
  return { width, height, rgba }
}
const pixel = (image: PixelImage, x: number, y: number) => Array.from(image.rgba.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 3))
const meanLuma = (image: PixelImage) => {
  let sum = 0
  for (let i = 0; i < image.rgba.length; i += 4) sum += 0.299 * image.rgba[i]! + 0.587 * image.rgba[i + 1]! + 0.114 * image.rgba[i + 2]!
  return sum / (image.width * image.height)
}

/** Seeded noise, so a failing picture can be made again. */
function random(seed: number): () => number {
  let s = seed
  return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
}
/** A stand-in for a photo: soft colour waves under noise, different for every seed. */
function photo(width: number, height: number, seed: number): PixelImage {
  const next = random(seed)
  const f = [next() * 8, next() * 8, next() * 8, next() * 4]
  return picture(width, height, (x, y) => {
    const u = x / width, v = y / height
    return [
      128 + 100 * Math.sin(u * f[0]! + v * 3) + (next() - 0.5) * 70,
      128 + 100 * Math.sin(v * f[1]! + u * f[3]!) + (next() - 0.5) * 70,
      128 + 100 * Math.cos((u + v) * f[2]!) + (next() - 0.5) * 70,
    ]
  })
}
/** A noisy left-to-right gradient. */
const gradient = (width: number, height: number) => {
  const next = random(3)
  return picture(width, height, (x, y) => [(x / width) * 255 + (next() - 0.5) * 40, (y / height) * 200 + (next() - 0.5) * 40, 90 + (next() - 0.5) * 40])
}

const options = (patch: Partial<BgPixelOptions>): BgPixelOptions => ({ ...DEFAULT_BGPIXEL, ...patch })

describe('background sizes', () => {
  it('offers the screen and the four background sizes', () => {
    expect(BG_SIZES.map((s) => `${s.width}x${s.height}`)).toEqual(['240x160', '256x256', '512x256', '256x512', '512x512'])
  })

  it('rounds a custom size to whole tiles, from one tile to 512', () => {
    expect(bgSize(100, 61)).toEqual({ width: 104, height: 64 })
    expect(bgSize(0, -20)).toEqual({ width: 8, height: 8 })
    expect(bgSize(2000, 515)).toEqual({ width: 512, height: 512 })
    expect(bgSize(Number.NaN, 24)).toEqual({ width: 8, height: 24 })
  })
})

describe('framing', () => {
  // Red on the left half, blue on the right, twice as wide as it is high.
  const halves = picture(64, 32, (x) => (x < 32 ? [255, 0, 0] : [0, 0, 255]))
  const base = { width: 16, height: 16, framing: 'fill' as const, fill: '#00ff00', panX: 0, panY: 0, zoom: 1 }

  it('fill crops to the size, and the pan chooses which part shows', () => {
    const left = frame(halves, { ...base, panX: -1 })
    const right = frame(halves, { ...base, panX: 1 })
    expect(pixel(left, 8, 8)).toEqual([255, 0, 0])
    expect(pixel(left, 15, 0)).toEqual([255, 0, 0])
    expect(pixel(right, 0, 15)).toEqual([0, 0, 255])
  })

  it('fill keeps the picture’s shape: a circle stays round', () => {
    const disc = picture(80, 40, (x, y) => (Math.hypot(x - 40, y - 20) < 16 ? [255, 255, 255] : [0, 0, 0]))
    const framed = frame(disc, { ...base, width: 40, height: 40 })
    const across = [...Array(40).keys()].filter((x) => pixel(framed, x, 20)[0]! > 128).length
    const down = [...Array(40).keys()].filter((y) => pixel(framed, 20, y)[0]! > 128).length
    expect(Math.abs(across - down)).toBeLessThanOrEqual(1)
  })

  it('zoom 2 shows half as much', () => {
    // Stripes 8 pixels wide: at zoom 2 on a 32-wide crop of a 64-wide picture, each stripe is 8 wide on screen.
    const stripes = picture(64, 64, (x) => (Math.floor(x / 8) % 2 ? [255, 255, 255] : [0, 0, 0]))
    const at1 = frame(stripes, { ...base, width: 32, height: 32, zoom: 1 })
    const at2 = frame(stripes, { ...base, width: 32, height: 32, zoom: 2 })
    const edges = (image: PixelImage) => [...Array(31).keys()].filter((x) => (pixel(image, x, 16)[0]! > 128) !== (pixel(image, x + 1, 16)[0]! > 128)).length
    expect(edges(at1)).toBe(7)
    expect(edges(at2)).toBe(3)
  })

  it('fit letterboxes the picture with the chosen colour', () => {
    const framed = frame(halves, { ...base, framing: 'fit' })
    expect(pixel(framed, 8, 0)).toEqual([0, 255, 0])
    expect(pixel(framed, 8, 15)).toEqual([0, 255, 0])
    expect(pixel(framed, 2, 8)).toEqual([255, 0, 0])
    expect(pixel(framed, 13, 8)).toEqual([0, 0, 255])
  })

  it('stretch maps corner to corner, out of shape', () => {
    const corners = picture(30, 10, (x, y) => [x < 15 ? 255 : 0, y < 5 ? 255 : 0, 0])
    const framed = frame(corners, { ...base, framing: 'stretch' })
    expect(pixel(framed, 0, 0)).toEqual([255, 255, 0])
    expect(pixel(framed, 15, 0)).toEqual([0, 255, 0])
    expect(pixel(framed, 0, 15)).toEqual([255, 0, 0])
    expect(pixel(framed, 15, 15)).toEqual([0, 0, 0])
  })

  it('transparent parts show the fill colour, and the result is opaque', () => {
    const clear: PixelImage = { width: 4, height: 4, rgba: new Uint8ClampedArray(64) }
    const framed = frame(clear, { ...base, width: 8, height: 8 })
    expect(pixel(framed, 3, 3)).toEqual([0, 255, 0])
    expect(framed.rgba[3 * 4 + 3]).toBe(255)
  })
})

describe('pixel size', () => {
  it('offers only sizes that divide a tile', () => {
    expect(BG_PIXEL_SIZES).toEqual([1, 2, 4, 8])
  })

  it.each(BG_PIXEL_SIZES)('at %i, every block is one colour and no block crosses a tile border', (n) => {
    const result = pixelizeBackground(gradient(300, 200), options({ width: 64, height: 32, pixel: n, dither: 'diffusion' }))
    expect([result.width, result.height]).toEqual([64, 32])
    for (let by = 0; by < 32; by += n) {
      for (let bx = 0; bx < 64; bx += n) {
        const first = pixel(result, bx, by)
        for (let y = by; y < by + n; y++) for (let x = bx; x < bx + n; x++) expect(pixel(result, x, y)).toEqual(first)
      }
    }
    // 8 is a whole number of blocks, so a tile border is always a block border.
    expect(8 % n).toBe(0)
  })
})

describe('adjust', () => {
  const scene = photo(40, 30, 5)
  const none = { brightness: 0, contrast: 0, saturation: 0 }

  it('brightness raises the picture', () => {
    expect(meanLuma(adjust(scene, { ...none, brightness: 50 }))).toBeGreaterThan(meanLuma(scene) + 30)
    expect(meanLuma(adjust(scene, { ...none, brightness: -50 }))).toBeLessThan(meanLuma(scene) - 30)
  })

  it('saturation −100 gives greys', () => {
    const grey = adjust(scene, { ...none, saturation: -100 })
    for (let i = 0; i < grey.rgba.length; i += 4) {
      expect(Math.abs(grey.rgba[i]! - grey.rgba[i + 1]!)).toBeLessThanOrEqual(1)
      expect(Math.abs(grey.rgba[i + 1]! - grey.rgba[i + 2]!)).toBeLessThanOrEqual(1)
    }
  })

  it('contrast −100 gives one flat grey', () => {
    const flat = adjust(scene, { ...none, contrast: -100 })
    expect(countColours(flat.rgba)).toBe(1)
  })

  it('leaves the picture alone at zero', () => {
    expect(adjust(scene, none).rgba).toEqual(scene.rgba)
  })

  it('smoothing lowers the colour count of a noisy picture and keeps a hard edge', () => {
    const next = random(9)
    const noisy = picture(32, 32, (x) => (x < 16 ? [60, 90, 160] : [220, 200, 80]).map((c) => c + (next() - 0.5) * 30) as [number, number, number])
    const smoothed = smooth(noisy, 60)
    expect(countColours(smoothed.rgba)).toBeLessThan(countColours(noisy.rgba) / 2)
    // Either side of the edge is still its own colour.
    expect(pixel(smoothed, 15, 16)[2]).toBeGreaterThan(130)
    expect(pixel(smoothed, 16, 16)[2]).toBeLessThan(110)
  })
})

describe('palettes tile by tile', () => {
  /** Every 8 × 8 tile's colours are in the palette it is given, and every colour is a GBA colour. */
  function expectTilesInPalettes(result: { width: number; height: number; rgba: Uint8ClampedArray; palettes: string[][]; tilePalettes: number[] }) {
    const cols = result.width / 8
    expect(result.tilePalettes).toHaveLength(cols * (result.height / 8))
    const wrong: string[] = []
    result.tilePalettes.forEach((p, tile) => {
      const palette = new Set(result.palettes[p])
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const [r, g, b] = pixel(result, (tile % cols) * 8 + x, Math.floor(tile / cols) * 8 + y) as [number, number, number]
          const hex = `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`
          if (fromBgr555(toBgr555(r, g, b)).join() !== [r, g, b].join()) wrong.push(`tile ${tile}: ${hex} is not a GBA colour`)
          if (!palette.has(hex)) wrong.push(`tile ${tile}: ${hex} is not in palette ${p}`)
        }
      }
    })
    expect(wrong.slice(0, 5)).toEqual([])
  }

  const pictures = { gradient: gradient(64, 48), photo: photo(64, 48, 11) }
  for (const [name, image] of Object.entries(pictures)) {
    for (const palettes of [1, 4, 16]) {
      for (const colours of [4, 15]) {
        for (const dither of ['none', 'ordered', 'diffusion'] as const) {
          it(`${name}, ${palettes} palettes of ${colours}, ${dither} dither: each tile in one palette, the build needs no more`, () => {
            const result = fitTilePalettes(image, { palettes, colours, dither })
            expectTilesInPalettes(result)
            expect(result.palettes.length).toBeLessThanOrEqual(palettes)
            for (const palette of result.palettes) expect(palette.length).toBeLessThanOrEqual(colours)
            const cost = backgroundCost(result.rgba, result.width, result.height)
            if ('error' in cost) throw new Error(cost.error)
            expect(cost.palettes).toBeLessThanOrEqual(palettes)
            // The palettes returned are the ones the build makes.
            expect(cost.palettes).toBe(Math.max(1, result.palettes.length))
          })
        }
      }
    }
  }

  it('more palettes draw a photo closer', () => {
    const image = photo(96, 64, 4)
    const error = (palettes: number) => {
      const result = fitTilePalettes(image, { palettes, colours: 15, dither: 'none' })
      let sum = 0
      for (let i = 0; i < image.rgba.length; i++) if (i % 4 !== 3) sum += (result.rgba[i]! - image.rgba[i]!) ** 2
      return sum
    }
    expect(error(16)).toBeLessThan(error(1))
  })

  it('gives the same result for the same picture', () => {
    const image = photo(48, 32, 2)
    const a = fitTilePalettes(image, { palettes: 6, colours: 12, dither: 'ordered' })
    const b = fitTilePalettes(image, { palettes: 6, colours: 12, dither: 'ordered' })
    expect(a.rgba).toEqual(b.rgba)
  })
})

describe('the whole conversion', () => {
  // Twenty pictures of different sizes and shapes, one test each so none runs long.
  it.each([...Array(20).keys()].map((i) => i + 1))('picture %i at the screen size and the default settings is a background the build accepts', (seed) => {
    const next = random(seed)
    const source = photo(Math.round(60 + next() * 500), Math.round(60 + next() * 400), seed)
    const result = pixelizeBackground(source, DEFAULT_BGPIXEL)
    expect([result.width, result.height]).toEqual([240, 160])
    const cost = backgroundCost(result.rgba, result.width, result.height)
    if ('error' in cost) throw new Error(cost.error)
    expect(cost.tiles).toBeLessThanOrEqual(1024)
    expect(cost.palettes).toBeLessThanOrEqual(16)
    expect(result.cost).toEqual(cost)
  })

  it('needs no more palettes than asked for at any preset size', () => {
    const source = photo(400, 300, 8)
    for (const { width, height } of BG_SIZES) {
      const result = pixelizeBackground(source, options({ width, height, pixel: 4, palettes: 5 }))
      const cost = result.cost
      if ('error' in cost) throw new Error(cost.error)
      expect(cost.palettes).toBeLessThanOrEqual(5)
    }
  })
})

describe('tile limit', () => {
  it('merges the most alike tiles: copies of near-identical tiles go first', () => {
    // Four 8 x 8 tiles: two nearly the same grey, one red, one blue.
    const image = picture(32, 8, (x) => [[100, 100, 100], [104, 100, 100], [255, 0, 0], [0, 0, 255]][Math.floor(x / 8)] as [number, number, number])
    const out = new Uint8ClampedArray(image.rgba)
    expect(mergeTiles(out, 32, 4, 1, 8, 3)).toBe(3)
    const after = { ...image, rgba: out }
    expect(pixel(after, 0, 0)).toEqual(pixel(after, 8, 0))
    expect(pixel(after, 16, 0)).toEqual([255, 0, 0])
    expect(pixel(after, 24, 0)).toEqual([0, 0, 255])
  })

  it.each([[240, 160, 1, 120], [240, 160, 2, 40], [128, 128, 1, 7]])('at %ix%i, pixel size %i, a limit of %i different tiles holds as the build counts them', (width, height, pixel, tiles) => {
    const result = pixelizeBackground(photo(300, 200, 21), options({ width, height, pixel: pixel as 1 | 2, tiles }))
    const cost = backgroundCost(result.rgba, result.width, result.height)
    if ('error' in cost) throw new Error(cost.error)
    expect(cost.tiles).toBeLessThanOrEqual(tiles)
    expect(cost.palettes).toBeLessThanOrEqual(DEFAULT_BGPIXEL.palettes)
    expect(result.cost).toEqual(cost)
  })

  it('leaves a picture under the limit as it was', () => {
    const source = photo(300, 200, 3)
    const free = pixelizeBackground(source, options({ tiles: 1024 }))
    const unlimited = pixelizeBackground(source, options({ tiles: 100_000 }))
    expect(free.rgba).toEqual(unlimited.rgba)
  })

  it.each(BG_SIZES.map((s) => [s.width, s.height]))('any picture at %ix%i and the default settings is a background the build accepts', (width, height) => {
    const result = pixelizeBackground(photo(500, 400, width + height), options({ width, height }))
    const cost = backgroundCost(result.rgba, result.width, result.height)
    if ('error' in cost) throw new Error(cost.error)
    expect(cost.tiles).toBeLessThanOrEqual(1024)
    expect(cost.palettes).toBeLessThanOrEqual(16)
  }, 30_000)
})
