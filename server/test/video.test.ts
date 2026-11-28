// VRAM, palette and OAM viewers (US-024) on the sample's dev ROM: what the viewers
// read from the running game, and how much of it traces back to the project.
import { existsSync, readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { PNG } from 'pngjs'
import { beforeAll, describe, expect, it } from 'vitest'
import { TileIndex, bgLayers, display, indexSection, mapCell, objEntries, objOwner, objTileOffset, readDebugMap, readLive, splitVideo, tileColours, tilePalettes } from '@pecten-studio/core'
import type { LiveTarget } from '@pecten-studio/core'

const REPO = fileURLToPath(new URL('../..', import.meta.url))
const SAMPLE = path.join(REPO, 'sample')
const ROM = path.join(SAMPLE, 'dist/sample-dev.gba')
const CORE = path.join(REPO, 'app/public/wasm/pecten.js')
const ready = existsSync(ROM) && existsSync(CORE)

interface Emulator extends LiveTarget {
  step_frame(): Uint8Array
  set_pressed_keys(keys: number): void
  read_video(): Uint8Array
  free(): void
}
type Core = { default: (o: { module_or_path: Uint8Array }) => Promise<unknown>; WasmEmulator: new (rom: Uint8Array, intro: boolean) => Emulator }
let core: Core

const doc = (rel: string) => JSON.parse(readFileSync(path.join(SAMPLE, 'studio', rel), 'utf8')) as Record<string, any>
const png = (rel: string) => {
  const p = PNG.sync.read(readFileSync(path.join(SAMPLE, rel)))
  return { width: p.width, height: p.height, rgba: p.data }
}

/** The index the Play panel builds: the tilesets, the rooms' backgrounds and the sprite sheets. */
function projectIndex(): TileIndex {
  const index = new TileIndex()
  const tileset = doc('tilesets/tiles.json')
  index.add(`tileset ${tileset.name}`, tileset.image, png(tileset.image))
  for (const room of ['entry', 'shaft']) for (const bg of doc(`rooms/${room}.json`).backgrounds ?? []) index.add('background', bg.image, png(bg.image))
  for (const id of ['coin', 'diamond', 'digits', 'hero', 'sentry-bot']) {
    const sprite = doc(`sprites/${id}.json`)
    if (sprite.image.endsWith('.png')) index.add(`sprite ${sprite.name}`, sprite.image, png(sprite.image), sprite.frame)
  }
  return index
}

beforeAll(async () => {
  if (!ready) return
  core = (await import(pathToFileURL(CORE).href)) as Core
  await core.default({ module_or_path: await readFile(CORE.replace(/\.js$/, '_bg.wasm')) })
})

describe.skipIf(!ready)('video memory of the sample', () => {
  it('shows its layers and sprites, and traces them back to the project', () => {
    const bytes = new Uint8Array(readFileSync(ROM))
    const emulator = new core.WasmEmulator(bytes, false)
    for (let f = 0; f < 180; f++) {
      emulator.set_pressed_keys(f > 60 ? 16 : 0)
      emulator.step_frame()
    }
    const video = splitVideo(emulator.read_video())
    expect(display(video).mode).toBe(0)
    const layers = bgLayers(video).filter((bg) => bg.on)
    expect(layers.length).toBeGreaterThan(0)

    // Every cell on the screen of every layer: the ones not left blank should be found.
    const index = projectIndex()
    let drawn = 0
    let found = 0
    for (const bg of layers)
      for (let y = 0; y < 160; y += 8)
        for (let x = 0; x < 240; x += 8) {
          const cell = mapCell(video, bg, (x + bg.scrollX) % bg.width, (y + bg.scrollY) % bg.height)
          const colours = tileColours(video, bg.tileBase + cell.tile * (bg.bpp8 ? 64 : 32), bg.bpp8, cell.palette, false, cell.hflip, cell.vflip)
          if (colours.every((c) => c < 0)) continue
          drawn++
          if (index.find(colours)) found++
        }
    expect(drawn).toBeGreaterThan(100)
    expect(found / drawn, `${found} of ${drawn} background cells found`).toBeGreaterThan(0.95)

    // The Tiles view, as used: the background tiles the maps draw are found in their own bank.
    const used = tilePalettes(video, 'bg')
    let usedTiles = 0
    let usedFound = 0
    used.forEach((bank, n) => {
      if (bank < 0) return
      const colours = tileColours(video, n * 32, false, bank, false)
      if (colours.every((c) => c < 0)) return
      usedTiles++
      if (index.find(colours)) usedFound++
    })
    expect(usedTiles).toBeGreaterThan(10)
    expect(usedFound / usedTiles, `${usedFound} of ${usedTiles} tiles in use found`).toBeGreaterThan(0.95)

    // The sprites: each shown one's first tile is a sprite sheet's, and the player's is the hero.
    const shown = objEntries(video).filter((o) => o.shown)
    expect(shown.length).toBeGreaterThan(3)
    const map = readDebugMap(bytes)
    if (!map || !('map' in map)) throw new Error('the sample has no debug map')
    const view = readLive(emulator, map.map, indexSection(bytes))
    let traced = 0
    let hero = false
    for (const obj of shown) {
      const source = index.find(tileColours(video, objTileOffset(video, obj, obj.hflip ? obj.width / 8 - 1 : 0, obj.vflip ? obj.height / 8 - 1 : 0), obj.bpp8, obj.palette, true, obj.hflip, obj.vflip))
      if (source?.label.startsWith('sprite ')) traced++
      if (objOwner(view, obj) === 'the player' && source?.label === 'sprite Hero') hero = true
    }
    expect(traced / shown.length, `${traced} of ${shown.length} sprites traced`).toBeGreaterThan(0.8)
    expect(hero).toBe(true)
    emulator.free()
  })
})
