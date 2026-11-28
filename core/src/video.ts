// The GBA's video memory as a debugger shows it (US-024): palettes, tiles, the four
// background maps and the 128 sprites, read from one copy of the emulator's palette
// RAM, VRAM, OAM and display registers, and where a tile came from in the project.
import { rowBox } from './inspect.ts'
import type { LiveView } from './inspect.ts'

/** Bytes of each part of the emulator's `read_video`, in order. */
export const VIDEO_PALETTE = 0x400
export const VIDEO_VRAM = 0x18000
export const VIDEO_OAM = 0x400
export const VIDEO_IO = 0x60
export const VIDEO_SIZE = VIDEO_PALETTE + VIDEO_VRAM + VIDEO_OAM + VIDEO_IO

/** VRAM from here holds sprite tiles in the tiled modes 0 to 2. */
export const OBJ_TILES = 0x10000

export interface Video {
  palette: Uint8Array
  vram: Uint8Array
  oam: Uint8Array
  io: Uint8Array
}

/** Splits the emulator's `read_video` copy into its parts. */
export function splitVideo(bytes: Uint8Array): Video {
  if (bytes.length !== VIDEO_SIZE) throw new Error(`video memory is ${VIDEO_SIZE} bytes, not ${bytes.length}: the emulator core is older than the studio`)
  let at = 0
  const take = (n: number) => bytes.subarray(at, (at += n))
  return { palette: take(VIDEO_PALETTE), vram: take(VIDEO_VRAM), oam: take(VIDEO_OAM), io: take(VIDEO_IO) }
}

const u16 = (b: Uint8Array, at: number) => b[at]! | (b[at + 1]! << 8)

/** Colour `n` of the 512 (0 to 255 for backgrounds, 256 to 511 for sprites), as BGR555. */
export const colour15 = (video: Video, n: number): number => u16(video.palette, n * 2) & 0x7fff

/** BGR555 to 8-bit red, green, blue, as the screen shows it. */
export function rgbOf(c: number): [number, number, number] {
  const five = (v: number) => (v << 3) | (v >> 2)
  return [five(c & 31), five((c >> 5) & 31), five((c >> 10) & 31)]
}

/** The colour number an RGBA pixel of a PNG becomes on the GBA, or -1 for transparent: as codegen converts it. */
export const pngColour15 = (r: number, g: number, b: number, a: number): number => (a >= 128 ? (r >> 3) | ((g >> 3) << 5) | ((b >> 3) << 10) : -1)

/** The display mode and what is switched on. */
export interface Display {
  mode: number
  /** Sprite tiles laid out one after another (1D) rather than in a 32-tile-wide sheet. */
  obj1d: boolean
  bgOn: [boolean, boolean, boolean, boolean]
  objOn: boolean
}

export function display(video: Video): Display {
  const d = u16(video.io, 0)
  return { mode: d & 7, obj1d: !!(d & 0x40), bgOn: [0, 1, 2, 3].map((n) => !!(d & (0x100 << n))) as Display['bgOn'], objOn: !!(d & 0x1000) }
}

/** A background layer's settings, from its BGxCNT and scroll registers. */
export interface BgLayer {
  index: number
  on: boolean
  priority: number
  /** Byte offset of its tiles in VRAM. */
  tileBase: number
  /** Byte offset of its map in VRAM. */
  mapBase: number
  bpp8: boolean
  /** Size of its map in pixels. */
  width: number
  height: number
  scrollX: number
  scrollY: number
  /** Why it is not shown as a tiled map, when it cannot be: an affine or bitmap mode. */
  note: string | null
}

const TEXT_SIZES: [number, number][] = [[256, 256], [512, 256], [256, 512], [512, 512]]

export function bgLayers(video: Video): BgLayer[] {
  const shown = display(video)
  return [0, 1, 2, 3].map((index) => {
    const cnt = u16(video.io, 8 + index * 2)
    const [width, height] = TEXT_SIZES[cnt >> 14]!
    const tiled = shown.mode === 0 || (shown.mode === 1 && index < 2)
    return {
      index,
      on: shown.bgOn[index]!,
      priority: cnt & 3,
      tileBase: ((cnt >> 2) & 3) * 0x4000,
      mapBase: ((cnt >> 8) & 31) * 0x800,
      bpp8: !!(cnt & 0x80),
      width,
      height,
      scrollX: u16(video.io, 0x10 + index * 4) & 0x1ff,
      scrollY: u16(video.io, 0x12 + index * 4) & 0x1ff,
      note: tiled ? null : shown.mode > 2 ? `mode ${shown.mode} draws a bitmap, not tiles` : `in mode ${shown.mode} this layer is affine, which this view does not draw`,
    }
  })
}

/** One cell of a background map. */
export interface MapCell {
  tile: number
  palette: number
  hflip: boolean
  vflip: boolean
}

/** The cell of a text background at a map pixel. */
export function mapCell(video: Video, bg: BgLayer, x: number, y: number): MapCell {
  const cx = Math.floor(x / 8)
  const cy = Math.floor(y / 8)
  // Maps over 256 pixels are 32 by 32 screen blocks side by side, then below.
  let block = 0
  if (bg.width === 512 && cx >= 32) block += 1
  if (bg.height === 512 && cy >= 32) block += bg.width === 512 ? 2 : 1
  const entry = u16(video.vram, bg.mapBase + block * 0x800 + ((cy % 32) * 32 + (cx % 32)) * 2)
  return { tile: entry & 0x3ff, palette: entry >> 12, hflip: !!(entry & 0x400), vflip: !!(entry & 0x800) }
}

/**
 * Palette index (0 is transparent) of pixel `px`, `py` of a tile whose bytes start at
 * `offset` in VRAM.
 */
function tilePixel(vram: Uint8Array, offset: number, bpp8: boolean, px: number, py: number): number {
  if (bpp8) return vram[(offset + py * 8 + px) % VIDEO_VRAM]!
  const byte = vram[(offset + py * 4 + (px >> 1)) % VIDEO_VRAM]!
  return px & 1 ? byte >> 4 : byte & 15
}

/** Colour numbers of an 8 by 8 tile, -1 for transparent, flips applied. */
export function tileColours(video: Video, offset: number, bpp8: boolean, palette: number, obj: boolean, hflip = false, vflip = false): Int32Array {
  const out = new Int32Array(64)
  const base = obj ? 256 : 0
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const i = tilePixel(video.vram, offset, bpp8, hflip ? 7 - x : x, vflip ? 7 - y : y)
      out[y * 8 + x] = i === 0 ? -1 : colour15(video, base + (bpp8 ? i : palette * 16 + i))
    }
  return out
}

/** Paints colour numbers into an RGBA picture at `x`, `y`; transparent is left as it is. */
export function paintTile(rgba: Uint8ClampedArray | Uint8Array, width: number, x: number, y: number, colours: Int32Array): void {
  for (let ty = 0; ty < 8; ty++)
    for (let tx = 0; tx < 8; tx++) {
      const c = colours[ty * 8 + tx]!
      if (c < 0) continue
      const at = ((y + ty) * width + x + tx) * 4
      if (at < 0 || at >= rgba.length) continue
      const [r, g, b] = rgbOf(c)
      rgba[at] = r
      rgba[at + 1] = g
      rgba[at + 2] = b
      rgba[at + 3] = 255
    }
}

/** The whole map of a text background, as a picture of `bg.width` by `bg.height`. */
export function renderBg(video: Video, bg: BgLayer): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(bg.width * bg.height * 4)
  for (let y = 0; y < bg.height; y += 8)
    for (let x = 0; x < bg.width; x += 8) {
      const cell = mapCell(video, bg, x, y)
      paintTile(rgba, bg.width, x, y, tileColours(video, bg.tileBase + cell.tile * (bg.bpp8 ? 64 : 32), bg.bpp8, cell.palette, false, cell.hflip, cell.vflip))
    }
  return rgba
}

/** Which part of VRAM a tile sheet shows. */
export type TileArea = 'bg' | 'obj'

/** Tiles in an area, 32 a row: 2048 background tiles of 4 bits, or 1024 sprite tiles. */
export function tileCount(area: TileArea, bpp8: boolean): number {
  return ((area === 'bg' ? OBJ_TILES : VIDEO_VRAM - OBJ_TILES) / 32) >> (bpp8 ? 1 : 0)
}

/**
 * The palette bank each tile of an area is drawn with on this frame: by the map cells
 * of the background layers that are on, or by the sprites shown. -1 for a tile nothing
 * uses. Where several use one tile, the first wins.
 */
export function tilePalettes(video: Video, area: TileArea): Int8Array {
  const used = new Int8Array(tileCount(area, false)).fill(-1)
  if (area === 'bg') {
    for (const bg of bgLayers(video)) {
      if (!bg.on || bg.note || bg.bpp8) continue
      for (let y = 0; y < bg.height; y += 8)
        for (let x = 0; x < bg.width; x += 8) {
          const cell = mapCell(video, bg, x, y)
          const n = bg.tileBase / 32 + cell.tile
          if (n < used.length && used[n] === -1) used[n] = cell.palette
        }
    }
  } else {
    for (const obj of objEntries(video)) {
      if (!obj.shown || obj.bpp8) continue
      for (let ty = 0; ty < obj.height / 8; ty++)
        for (let tx = 0; tx < obj.width / 8; tx++) {
          const n = (objTileOffset(video, obj, tx, ty) - OBJ_TILES) / 32
          if (used[n] === -1) used[n] = obj.palette
        }
    }
  }
  return used
}

/**
 * An area of VRAM as tiles, 32 a row, in one palette bank, or each in the bank it is
 * used with (`tilePalettes`; bank 0 for unused ones). The bank is ignored at 8 bits a pixel.
 */
export function renderTiles(video: Video, area: TileArea, bpp8: boolean, palette: number | Int8Array): { rgba: Uint8ClampedArray; width: number; height: number } {
  const count = tileCount(area, bpp8)
  const width = 256
  const height = (count / 32) * 8
  const rgba = new Uint8ClampedArray(width * height * 4)
  const start = area === 'bg' ? 0 : OBJ_TILES
  const bank = (n: number) => (typeof palette === 'number' ? palette : Math.max(0, palette[n] ?? 0))
  for (let n = 0; n < count; n++) paintTile(rgba, width, (n % 32) * 8, Math.floor(n / 32) * 8, tileColours(video, start + n * (bpp8 ? 64 : 32), bpp8, bank(n), area === 'obj'))
  return { rgba, width, height }
}

const OBJ_SIZES: [number, number][][] = [
  [[8, 8], [16, 16], [32, 32], [64, 64]],
  [[16, 8], [32, 8], [32, 16], [64, 32]],
  [[8, 16], [8, 32], [16, 32], [32, 64]],
]

/** One of the 128 sprites in OAM. */
export interface ObjEntry {
  index: number
  /** Shown on the screen: not switched off (and not the unused shape). */
  shown: boolean
  /** Screen position of its top-left corner; it may start off the screen. */
  x: number
  y: number
  width: number
  height: number
  /** Its first tile, numbered in 32-byte steps from the start of sprite tiles. */
  tile: number
  palette: number
  priority: number
  bpp8: boolean
  hflip: boolean
  vflip: boolean
  affine: boolean
}

export function objEntries(video: Video): ObjEntry[] {
  const out: ObjEntry[] = []
  for (let index = 0; index < 128; index++) {
    const a0 = u16(video.oam, index * 8)
    const a1 = u16(video.oam, index * 8 + 2)
    const a2 = u16(video.oam, index * 8 + 4)
    const affine = !!(a0 & 0x100)
    const shape = a0 >> 14
    const [width, height] = shape === 3 ? [8, 8] : OBJ_SIZES[shape]![a1 >> 14]!
    const y = a0 & 0xff
    const x = a1 & 0x1ff
    out.push({
      index,
      shown: shape !== 3 && (affine || !(a0 & 0x200)),
      x: x >= 240 ? x - 512 : x,
      y: y >= 160 ? y - 256 : y,
      width,
      height,
      tile: a2 & 0x3ff,
      palette: a2 >> 12,
      priority: (a2 >> 10) & 3,
      bpp8: !!(a0 & 0x2000),
      hflip: !affine && !!(a1 & 0x1000),
      vflip: !affine && !!(a1 & 0x2000),
      affine,
    })
  }
  return out
}

/** VRAM offset of the tile at column `tx`, row `ty` of a sprite, before flips. */
export function objTileOffset(video: Video, obj: ObjEntry, tx: number, ty: number): number {
  const step = obj.bpp8 ? 2 : 1
  const row = display(video).obj1d ? (obj.width / 8) * step : 32
  return OBJ_TILES + ((obj.tile + ty * row + tx * step) & 0x3ff) * 32
}

/** A sprite drawn on its own, `obj.width` by `obj.height`, flips applied (affine ones unrotated). */
export function renderObj(video: Video, obj: ObjEntry): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(obj.width * obj.height * 4)
  const cols = obj.width / 8
  const rows = obj.height / 8
  for (let ty = 0; ty < rows; ty++)
    for (let tx = 0; tx < cols; tx++) {
      const sx = obj.hflip ? cols - 1 - tx : tx
      const sy = obj.vflip ? rows - 1 - ty : ty
      paintTile(rgba, obj.width, tx * 8, ty * 8, tileColours(video, objTileOffset(video, obj, sx, sy), obj.bpp8, obj.palette, true, obj.hflip, obj.vflip))
    }
  return rgba
}

/** The 512 colours as a picture 16 wide and 32 high, one pixel each: backgrounds, then sprites. */
export function renderPalettes(video: Video): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(512 * 4)
  for (let n = 0; n < 512; n++) {
    const [r, g, b] = rgbOf(colour15(video, n))
    rgba.set([r, g, b, 255], n * 4)
  }
  return rgba
}

// --- Where a tile came from -------------------------------------------------------

/** A tile of a project picture: which picture, its tile number in reading order, and the flip that matches. */
export interface TileSource {
  /** What the studio calls it: "tileset Placeholder tiles", "sprite Coin". */
  label: string
  image: string
  tile: number
  /** For a sprite sheet: the frame the tile is in, numbered as the sprite numbers them. */
  frame?: number
  hflip: boolean
  vflip: boolean
}

const keyOf = (colours: ArrayLike<number>) => Array.prototype.join.call(colours, ',')

/**
 * Tiles of the project's pictures by their colours, so a tile in VRAM can be traced
 * back. Colours, not palette numbers: the game may load a palette into any bank.
 */
export class TileIndex {
  private readonly byKey = new Map<string, TileSource>()

  /** Adds every 8 by 8 tile of an RGBA picture whose sides are multiples of 8. Tiles left whole transparent are skipped. */
  add(label: string, image: string, picture: { width: number; height: number; rgba: ArrayLike<number> }, frame?: { width: number; height: number }): void {
    const cols = Math.floor(picture.width / 8)
    const rows = Math.floor(picture.height / 8)
    const colours = new Int32Array(64)
    for (let ty = 0; ty < rows; ty++)
      for (let tx = 0; tx < cols; tx++) {
        let empty = true
        for (let y = 0; y < 8; y++)
          for (let x = 0; x < 8; x++) {
            const at = ((ty * 8 + y) * picture.width + tx * 8 + x) * 4
            const c = pngColour15(picture.rgba[at]!, picture.rgba[at + 1]!, picture.rgba[at + 2]!, picture.rgba[at + 3]!)
            colours[y * 8 + x] = c
            if (c >= 0) empty = false
          }
        if (empty) continue
        const tile = ty * cols + tx
        const frameAt = frame ? Math.floor((ty * 8) / frame.height) * Math.max(1, Math.floor(picture.width / frame.width)) + Math.floor((tx * 8) / frame.width) : undefined
        for (const [hflip, vflip] of [[false, false], [true, false], [false, true], [true, true]] as const) {
          // A tile is stored once; drawn flipped it shows these colours.
          const flipped = new Int32Array(64)
          for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) flipped[y * 8 + x] = colours[(vflip ? 7 - y : y) * 8 + (hflip ? 7 - x : x)]!
          const key = keyOf(flipped)
          if (!this.byKey.has(key)) this.byKey.set(key, { label, image, tile, ...(frameAt === undefined ? {} : { frame: frameAt }), hflip, vflip })
        }
      }
  }

  /** The project tile showing these colours (from `tileColours`), if there is one. */
  find(colours: Int32Array): TileSource | null {
    return this.byKey.get(keyOf(colours)) ?? null
  }

  get size(): number {
    return this.byKey.size
  }
}

/** "tile 12 of tileset Placeholder tiles, flipped across" for a hover line. */
export function describeSource(source: TileSource | null): string {
  if (!source) return 'not found in the project’s pictures'
  const flips = [source.hflip && 'across', source.vflip && 'up and down'].filter(Boolean).join(' and ')
  const where = source.frame === undefined ? `tile ${source.tile}` : `frame ${source.frame}`
  return `${where} of ${source.label}${flips ? `, flipped ${flips}` : ''}`
}

/** The live entity or player a sprite is drawn over, by its box on the screen: what the debug map knows of it. */
export function objOwner(view: LiveView, obj: ObjEntry): string | null {
  if (view.state !== 'running') return null
  let best: { name: string; overlap: number } | null = null
  for (const row of view.rows) {
    const [x, y, w, h] = rowBox(row)
    const sx = x - view.camera.x
    const sy = y - view.camera.y
    const ox = Math.min(sx + w, obj.x + obj.width) - Math.max(sx, obj.x)
    const oy = Math.min(sy + h, obj.y + obj.height) - Math.max(sy, obj.y)
    if (ox <= 0 || oy <= 0) continue
    const overlap = ox * oy
    const name = row.kind === 'player' ? 'the player' : `entity ${row.type} #${row.index}`
    if (!best || overlap > best.overlap) best = { name, overlap }
  }
  return best?.name ?? null
}
