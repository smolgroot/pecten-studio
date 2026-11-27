// Puts a saved picture in a room as a background, as one change of the room's history,
// so one Undo in the room takes it out again. The picture file stays.
import { withBackground } from '@pecten-studio/core'
import type { Background, BackgroundSlot } from '@pecten-studio/core'
import { useStudio } from './store.ts'

/** Sets `image` as a background of the room in `slot`; returns why not, or null when done. */
export function placeBackground(roomId: string, image: string, slot: BackgroundSlot, parallax: Background['parallax']): string | null {
  const { bundle, commit } = useStudio.getState()
  const room = bundle?.docs.rooms[roomId]
  if (!room) return `there is no room "${roomId}" any more`
  const next = withBackground(room, image, slot, parallax)
  if (next === room) return slot === 'add' ? `${room.name} has no free background: pick one to replace` : `${room.name} has no background ${slot + 1} to replace`
  commit('room', roomId, next)
  return null
}
