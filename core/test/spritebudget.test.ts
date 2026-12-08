import { describe, expect, it } from 'vitest'
import { Room, Sprite, newProject, roomSpriteBudget, validateProject } from '../src/index.ts'
import type { Documents, SheetSizes } from '../src/index.ts'

const sprite = (name: string, image: string, size: number) => Sprite.parse({ version: 1, name, image, frame: { width: size, height: size }, anchor: { x: 0, y: 0 } })
const type = (id: string, spriteId?: string) => ({ id, name: id, colour: '#000000', sprite: spriteId, props: [], behaviours: [] })

/** A room of one screen placing entities of the given types. */
function project(entities: string[]): Documents {
  return {
    project: { ...newProject('T').project!, entityTypes: [type('walker', 'walker'), type('runner', 'walker'), type('coin', 'coin'), type('marker')] },
    tilesets: {},
    sprites: { walker: sprite('Walker', 'assets/walker.png', 16), coin: sprite('Coin', 'assets/coin.png', 8) },
    rooms: { r: Room.parse({ version: 1, name: 'R', width: 1, height: 1, tileset: 't', layers: [{ name: 'L', data: [600, 0] }], entities: entities.map((t) => ({ type: t, x: 0, y: 0 })) }) },
  }
}
// Six 16x16 frames of 4 tiles, and four 8x8 frames of 1.
const sheets: SheetSizes = { 'assets/walker.png': { width: 96, height: 16 }, 'assets/coin.png': { width: 32, height: 8 } }

describe('a room\'s sprite budget', () => {
  it('counts one sprite per entity that has one, and each sheet\'s tiles once', () => {
    const docs = project(['walker', 'walker', 'runner', 'coin', 'marker'])
    expect(roomSpriteBudget(docs, 'r', sheets)).toEqual({
      objects: 4,
      tiles: 24 + 4,
      sheets: [{ id: 'coin', name: 'Coin', tiles: 4 }, { id: 'walker', name: 'Walker', tiles: 24 }],
      unread: [],
    })
  })

  it('names a sheet whose size is not known, and still counts its entities', () => {
    expect(roomSpriteBudget(project(['walker', 'coin']), 'r', { 'assets/coin.png': sheets['assets/coin.png']! })).toMatchObject({ objects: 2, tiles: 4, unread: ['Walker'] })
  })

  it('has nothing for a room that is not there', () => {
    expect(roomSpriteBudget(project([]), 'missing', sheets)).toBeNull()
  })
})

describe('a room over a sprite limit', () => {
  const warnings = (docs: Documents, sizes: SheetSizes) => validateProject(docs, () => true, undefined, sizes).filter((p) => p.message.startsWith('its entities'))

  it('is warned about on the room: more than 128 sprites', () => {
    expect(warnings(project(new Array<string>(128).fill('coin')), sheets)).toEqual([])
    expect(warnings(project(new Array<string>(129).fill('coin')), sheets)).toEqual([
      { severity: 'warning', file: 'studio/rooms/r.json', message: 'its entities need 129 sprites; the GBA shows 128 at once. Place fewer entities with a sprite, or make sure they are never all on screen' },
    ])
  })

  it('is warned about on the room: more than 1024 sprite tiles', () => {
    // 255 frames of 4 tiles and the coin's 4 fill sprite memory; one more frame goes over.
    const walker = (frames: number): SheetSizes => ({ ...sheets, 'assets/walker.png': { width: frames * 16, height: 16 } })
    expect(warnings(project(['walker', 'coin']), walker(255))).toEqual([])
    expect(warnings(project(['walker', 'coin']), walker(256))).toEqual([
      { severity: 'warning', file: 'studio/rooms/r.json', message: 'its entities\' sprite sheets hold 1028 tiles (Coin 4, Walker 1024); sprite memory holds 1024. Use fewer different sprites in the room, or sheets with fewer or smaller frames' },
    ])
  })
})
