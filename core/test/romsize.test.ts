// Where a ROM's bytes go, read from its size records and level data section (US-032).
import { describe, expect, it } from 'vitest'
import { romBreakdown } from '../src/romsize.ts'

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0))

/** A ROM of `size` bytes holding size records (kind, bytes) and, if given, a section of `section` bytes. */
function rom(size: number, records: [number, number][], section?: number): Uint8Array {
  const bytes = new Uint8Array(size)
  const view = new DataView(bytes.buffer)
  records.forEach(([kind, length], i) => {
    const at = 64 + i * 20
    bytes.set(ascii('PECTSIZE'), at)
    view.setUint32(at + 8, 1, true)
    view.setUint32(at + 12, kind, true)
    view.setUint32(at + 16, length, true)
  })
  if (section) {
    bytes.set(ascii('PECTDATA'), 256)
    view.setUint16(256 + 8, 1, true)
    view.setUint32(256 + 16, section, true)
  }
  return bytes
}

describe('romBreakdown', () => {
  it('splits the ROM into graphics, levels, music and the rest', () => {
    expect(romBreakdown(rom(10_000, [[1, 3000], [2, 2000]], 1000))).toEqual({ graphics: 3000, levels: 1000, music: 2000, code: 4000 })
  })

  it('counts nothing for what the game does not include', () => {
    expect(romBreakdown(rom(1000, [[1, 300]]))).toEqual({ graphics: 300, levels: 0, music: 0, code: 700 })
  })

  it('is null for a ROM without size records, such as one built with older crates', () => {
    expect(romBreakdown(rom(10_000, [], 1000))).toBeNull()
  })

  it('never gives code a negative size', () => {
    expect(romBreakdown(rom(1000, [[2, 5000]]))?.code).toBe(0)
  })
})
