// Where a built ROM's bytes go. `include_gfx!` and `include_audio!` each leave a
// record of what their data takes (runtime/src/romsize.rs), and the level data
// section's header gives its own size: see design/US-032.md.
import { readSection } from './datasection.ts'

const MAGIC = [0x50, 0x45, 0x43, 0x54, 0x53, 0x49, 0x5a, 0x45] // "PECTSIZE"
const RECORD = 20
const VERSION = 1
const [GRAPHICS, MUSIC] = [1, 2]

/** Bytes of a ROM by what they hold; `code` is everything that is not one of the others. */
export interface RomBreakdown {
  graphics: number
  levels: number
  music: number
  code: number
}

/** Null for a ROM with no size record: one built with older crates, or not from the studio. */
export function romBreakdown(rom: Uint8Array): RomBreakdown | null {
  const view = new DataView(rom.buffer, rom.byteOffset, rom.byteLength)
  const sizes = new Map<number, number>()
  for (let at = 0; at + RECORD <= rom.length; at += 4) {
    if (MAGIC.every((byte, i) => rom[at + i] === byte) && view.getUint32(at + 8, true) === VERSION) sizes.set(view.getUint32(at + 12, true), view.getUint32(at + 16, true))
  }
  if (!sizes.size) return null
  const graphics = sizes.get(GRAPHICS) ?? 0
  const music = sizes.get(MUSIC) ?? 0
  const levels = readSection(rom)?.capacity ?? 0
  return { graphics, levels, music, code: Math.max(0, rom.length - graphics - levels - music) }
}
