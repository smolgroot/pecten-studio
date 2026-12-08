import { describe, expect, it } from 'vitest'
import { breakdownLine } from '../src/romsize.ts'

describe('the ROM size line in the Build panel', () => {
  it('gives the ROM size and each part with its share', () => {
    expect(breakdownLine('dev', { graphics: 25_600, levels: 5120, music: 51_200, code: 20_480 })).toBe(
      'dev ROM · 100.0 KB: graphics 25.0 KB (25%), levels 5.0 KB (5%), music and sound 50.0 KB (50%), code and other 20.0 KB (20%)',
    )
  })

  it('keeps small parts readable', () => {
    expect(breakdownLine('release', { graphics: 1536, levels: 0, music: 40, code: 3 * 1024 * 1024 })).toBe(
      'release ROM · 3.0 MB: graphics 1.5 KB (<1%), levels 0 B (0%), music and sound 40 B (<1%), code and other 3.0 MB (100%)',
    )
  })
})
