// What a room's entities ask of the sprite hardware: sprites on screen and sprite
// tile memory. Counted from the documents and the sheets' sizes (see design/US-031.md).
import { TILE, docPath } from './schema.ts'
import type { Sprite } from './schema.ts'
import type { Documents, Problem } from './validate.ts'

/** Sprites the hardware draws at once. */
export const MAX_SPRITES = 128
/** Tiles of 4 bits a pixel in the 32 KB of sprite memory. */
export const MAX_SPRITE_TILES = 1024

/** Sizes in pixels of the sprite sheet images that could be read, by their path. */
export type SheetSizes = Record<string, { width: number; height: number }>

export interface RoomSpriteBudget {
  /** Placed entities whose type has a sprite: one hardware sprite each. */
  objects: number
  /** Tiles of every frame of the sheets those entities use, each sheet once. */
  tiles: number
  /** The sheets counted, by id. */
  sheets: { id: string; name: string; tiles: number }[]
  /** Names of sheets used whose tiles could not be counted: the image was not read. */
  unread: string[]
}

/** The tiles of all of a sheet's frames, as the build cuts them. */
function sheetTiles(sprite: Sprite, size: { width: number; height: number }): number {
  const { width, height } = sprite.frame
  const frames = Math.floor(size.width / width) * Math.floor(size.height / height)
  return frames * (width / TILE) * (height / TILE)
}

/** The sprite budget of one room, or `null` for a missing room. */
export function roomSpriteBudget(docs: Documents, roomId: string, sizes: SheetSizes): RoomSpriteBudget | null {
  const room = docs.rooms[roomId]
  if (!room) return null
  const spriteOf = new Map(docs.project?.entityTypes.map((t) => [t.id, t.sprite]))
  const used = room.entities.flatMap((e) => {
    const id = spriteOf.get(e.type)
    return id && docs.sprites[id] ? [id] : []
  })
  const sheets: RoomSpriteBudget['sheets'] = []
  const unread: string[] = []
  for (const id of [...new Set(used)].sort()) {
    const sprite = docs.sprites[id]!
    const size = sizes[sprite.image]
    if (size) sheets.push({ id, name: sprite.name, tiles: sheetTiles(sprite, size) })
    else unread.push(sprite.name)
  }
  return { objects: used.length, tiles: sheets.reduce((sum, s) => sum + s.tiles, 0), sheets, unread }
}

/**
 * Rooms whose entities ask for more than the hardware has. Warnings, not errors: the
 * build does not stop, and a large room may never show all its entities at once.
 */
export function spriteBudgetProblems(docs: Documents, sizes: SheetSizes): Problem[] {
  return Object.keys(docs.rooms).sort().flatMap((id) => {
    const { objects, tiles, sheets } = roomSpriteBudget(docs, id, sizes)!
    const messages: string[] = []
    if (objects > MAX_SPRITES) {
      messages.push(`its entities need ${objects} sprites; the GBA shows ${MAX_SPRITES} at once. Place fewer entities with a sprite, or make sure they are never all on screen`)
    }
    if (tiles > MAX_SPRITE_TILES) {
      const list = sheets.map((s) => `${s.name} ${s.tiles}`).join(', ')
      messages.push(`its entities' sprite sheets hold ${tiles} tiles (${list}); sprite memory holds ${MAX_SPRITE_TILES}. Use fewer different sprites in the room, or sheets with fewer or smaller frames`)
    }
    return messages.map((message): Problem => ({ severity: 'warning', file: docPath('room', id), message }))
  })
}
