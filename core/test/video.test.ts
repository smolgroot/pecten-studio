import { describe, expect, it } from 'vitest'
import { OBJ_TILES, TileIndex, VIDEO_SIZE, bgLayers, colour15, describeSource, display, mapCell, objEntries, objOwner, renderBg, tilePalettes, renderObj, renderTiles, rgbOf, splitVideo, tileColours } from '../src/video.ts'
import type { LiveView } from '../src/inspect.ts'

/** Empty video memory, and helpers to write it as a game would. */
function blank() {
  const bytes = new Uint8Array(VIDEO_SIZE)
  const video = splitVideo(bytes)
  const w16 = (b: Uint8Array, at: number, v: number) => ((b[at] = v & 255), (b[at + 1] = v >> 8))
  return { video, w16 }
}

describe('video memory', () => {
  it('refuses a copy of the wrong size, saying the core is old', () => {
    expect(() => splitVideo(new Uint8Array(10))).toThrow(/emulator core is older/)
  })

  it('reads colours as BGR555 and shows them at full brightness', () => {
    const { video, w16 } = blank()
    w16(video.palette, 2, 0x001f)
    w16(video.palette, 512 + 4, 0x7c00)
    expect(colour15(video, 1)).toBe(0x1f)
    expect(rgbOf(colour15(video, 1))).toEqual([255, 0, 0])
    expect(rgbOf(colour15(video, 258))).toEqual([0, 0, 255])
  })

  it('reads the display mode, the layers switched on and each layer’s settings', () => {
    const { video, w16 } = blank()
    w16(video.io, 0, 0x1000 | 0x0400 | 0x0100 | 0x40)
    // BG2: priority 1, tiles at block 1, map at screen block 30, 8 bits, 512 by 256.
    w16(video.io, 0x0c, 1 | (1 << 2) | 0x80 | (30 << 8) | (1 << 14))
    w16(video.io, 0x18, 300)
    w16(video.io, 0x1a, 0x1ff)
    expect(display(video)).toEqual({ mode: 0, obj1d: true, bgOn: [true, false, true, false], objOn: true })
    const bg2 = bgLayers(video)[2]!
    expect(bg2).toMatchObject({ on: true, priority: 1, tileBase: 0x4000, mapBase: 30 * 0x800, bpp8: true, width: 512, height: 256, scrollX: 300, scrollY: 511, note: null })
    w16(video.io, 0, 3)
    expect(bgLayers(video)[2]!.note).toMatch(/bitmap/)
  })

  it('reads map cells across screen blocks, and draws them', () => {
    const { video, w16 } = blank()
    w16(video.io, 0x08, (4 << 8) | (1 << 14)) // BG0, 512 by 256, map at block 4
    const bg0 = bgLayers(video)[0]!
    // Second screen block, cell (1, 2): tile 5, palette 3, flipped across.
    w16(video.vram, 5 * 0x800 + (2 * 32 + 1) * 2, 5 | 0x400 | (3 << 12))
    expect(mapCell(video, bg0, 256 + 8, 16)).toEqual({ tile: 5, palette: 3, hflip: true, vflip: false })
    // Tile 5: its left column colour 1 of bank 3.
    for (let y = 0; y < 8; y++) video.vram[5 * 32 + y * 4] = 1
    w16(video.palette, (3 * 16 + 1) * 2, 0x03e0)
    const picture = renderBg(video, bg0)
    // Flipped across, the column shows on the right of the cell.
    const at = (x: number, y: number) => Array.from(picture.subarray((y * 512 + x) * 4, (y * 512 + x) * 4 + 4))
    expect(at(256 + 8 + 7, 16)).toEqual([0, 255, 0, 255])
    expect(at(256 + 8, 16)).toEqual([0, 0, 0, 0])
  })

  it('draws sprite tiles in their palette bank', () => {
    const { video, w16 } = blank()
    video.vram[OBJ_TILES] = 0x21
    w16(video.palette, 512 + (2 * 16 + 1) * 2, 0x7fff)
    const { rgba, width, height } = renderTiles(video, 'obj', false, 2)
    expect([width, height]).toEqual([256, 256])
    expect(Array.from(rgba.subarray(0, 4))).toEqual([255, 255, 255, 255])
  })

  it('reads the 128 sprites: size, place off the screen, flips, hidden ones', () => {
    const { video, w16 } = blank()
    // Sprite 0: 16 by 32 (tall, size 2), at x -8, y 150, tile 12, palette 4, flipped up and down.
    w16(video.oam, 0, 150 | (2 << 14))
    w16(video.oam, 2, (512 - 8) | 0x2000 | (2 << 14))
    w16(video.oam, 4, 12 | (4 << 12) | (2 << 10))
    // Sprite 1: switched off.
    w16(video.oam, 8, 0x200)
    const [a, b] = objEntries(video)
    expect(a).toMatchObject({ shown: true, x: -8, y: 150, width: 16, height: 32, tile: 12, palette: 4, priority: 2, vflip: true, hflip: false })
    expect(b!.shown).toBe(false)
    w16(video.oam, 0, 200)
    expect(objEntries(video)[0]!.y).toBe(-56)
  })

  it('draws a sprite from its tiles, laid out 1D or 2D', () => {
    const { video, w16 } = blank()
    w16(video.oam, 0, 2 << 14) // 8 by 16
    w16(video.oam, 2, 0)
    w16(video.oam, 4, 3)
    w16(video.palette, 512 + 2, 0x001f)
    // Tile 4 filled with colour 1: in 1D it is the sprite's lower half; in 2D that is tile 35.
    video.vram.fill(0x11, OBJ_TILES + 4 * 32, OBJ_TILES + 5 * 32)
    w16(video.io, 0, 0x40)
    const obj = objEntries(video)[0]!
    const oneD = renderObj(video, obj)
    expect(Array.from(oneD.subarray(8 * 8 * 4, 8 * 8 * 4 + 4))).toEqual([255, 0, 0, 255])
    w16(video.io, 0, 0)
    const twoD = renderObj(video, obj)
    expect(twoD[8 * 8 * 4 + 3]).toBe(0)
  })
})

describe('palettes as used', () => {
  it('gives each tile the bank its map cell or sprite draws it with', () => {
    const { video, w16 } = blank()
    w16(video.io, 0, 0x1000 | 0x0100 | 0x40)
    w16(video.io, 0x08, 4 << 8)
    w16(video.vram, 4 * 0x800 + 2, 7 | (5 << 12)) // cell 1 draws tile 7 in bank 5
    w16(video.oam, 0, 1 << 14) // 16 by 8 sprite: tiles 2 and 3, bank 9
    w16(video.oam, 4, 2 | (9 << 12))
    const bg = tilePalettes(video, 'bg')
    expect(bg[7]).toBe(5)
    expect(bg[0]).toBe(0) // the rest of the map is tile 0, bank 0
    expect(bg[8]).toBe(-1)
    const obj = tilePalettes(video, 'obj')
    expect([obj[2], obj[3], obj[4]]).toEqual([9, 9, -1])
  })
})

describe('where a tile came from', () => {
  /** A 16 by 8 picture: a left tile with a red pixel at its top-left, a right tile left empty. */
  const picture = () => {
    const rgba = new Uint8Array(16 * 8 * 4)
    rgba.set([255, 0, 0, 255], 0)
    for (let y = 0; y < 8; y++) rgba.set([10, 20, 250, 255], (y * 16 + 1) * 4)
    return { width: 16, height: 8, rgba }
  }

  it('finds a VRAM tile by its colours, whatever palette bank holds them, and flipped', () => {
    const index = new TileIndex()
    index.add('tileset Bricks', 'assets/bricks.png', picture())
    expect(index.size).toBe(4) // one tile, four ways round; the empty one is left out
    const { video, w16 } = blank()
    video.vram[0] = 0x21 // pixel 0 colour 1, pixel 1 colour 2
    for (let y = 1; y < 8; y++) video.vram[y * 4] = 0x20
    w16(video.palette, (7 * 16 + 1) * 2, 0x1f)
    w16(video.palette, (7 * 16 + 2) * 2, (10 >> 3) | ((20 >> 3) << 5) | ((250 >> 3) << 10))
    expect(index.find(tileColours(video, 0, false, 7, false))).toMatchObject({ label: 'tileset Bricks', tile: 0, hflip: false, vflip: false })
    const flipped = index.find(tileColours(video, 0, false, 7, false, true, false))
    expect(describeSource(flipped)).toBe('tile 0 of tileset Bricks, flipped across')
    expect(index.find(tileColours(video, 0, false, 6, false))).toBeNull()
    expect(describeSource(null)).toMatch(/not found/)
  })

  it('names the frame of a sprite sheet', () => {
    const index = new TileIndex()
    const sheet = picture()
    // The red pixel moved to the right tile: frame 1 of 8 by 8 frames.
    sheet.rgba.set([0, 0, 0, 0], 0)
    sheet.rgba.set([255, 0, 0, 255], 8 * 4)
    index.add('sprite Coin', 'assets/coin.png', sheet, { width: 8, height: 8 })
    const colours = new Int32Array(64).fill(-1)
    colours[0] = 0x1f
    expect(describeSource(index.find(colours))).toBe('frame 1 of sprite Coin')
  })

  it('names the entity a sprite is drawn over', () => {
    const view = {
      state: 'running', frame: 1, room: 'entry', camera: { x: 100, y: 0 }, note: null, playerEditWaiting: false,
      rows: [
        { kind: 'player', x: 110, y: 50, w: 8, h: 16, vx: 0, vy: 0, onGround: true, hitWall: false, hitCeiling: false },
        { kind: 'entity', index: 3, type: 'coin', room: 'entry', x: 204, y: 40, vx: 0, vy: 0, home: null, facesLeft: false, hitbox: { x: -4, y: -8, w: 8, h: 8 }, properties: [] },
      ],
    } as LiveView
    const obj = (x: number, y: number) => ({ index: 0, shown: true, x, y, width: 8, height: 8, tile: 0, palette: 0, priority: 0, bpp8: false, hflip: false, vflip: false, affine: false })
    expect(objOwner(view, obj(100, 32))).toBe('entity coin #3')
    expect(objOwner(view, obj(10, 52))).toBe('the player')
    expect(objOwner(view, obj(200, 100))).toBeNull()
  })
})
