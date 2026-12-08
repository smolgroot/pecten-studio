import { describe, expect, it } from 'vitest'
import { soundEffectSize, trackSize } from '../src/audiosize.ts'

const bytes = (...parts: Array<string | number[] | Uint8Array>) =>
  Uint8Array.from(parts.flatMap((p) => (typeof p === 'string' ? Array.from(p, (c) => c.charCodeAt(0)) : Array.from(p))))
const le16 = (n: number) => [n & 255, (n >> 8) & 255]
const le32 = (n: number) => [...le16(n & 0xffff), ...le16(n >>> 16)]
const chunk = (id: string, body: Uint8Array) => bytes(id, le32(body.length), body, body.length % 2 ? [0] : [])

const wav = (channels: number, bits: number, frames: number) =>
  chunk('RIFF', bytes('WAVE',
    chunk('fmt ', bytes(le16(1), le16(channels), le32(10512), le32((10512 * channels * bits) / 8), le16((channels * bits) / 8), le16(bits))),
    chunk('data', new Uint8Array((frames * channels * bits) / 8))))

describe('the size of a sound effect in the ROM', () => {
  it('is a byte a sample, whatever the bit depth', () => {
    expect(soundEffectSize(wav(1, 8, 1000))).toEqual({ bytes: 1000 })
    expect(soundEffectSize(wav(1, 16, 1000))).toEqual({ bytes: 1000 })
    expect(soundEffectSize(wav(2, 24, 1000))).toEqual({ bytes: 2000 })
  })

  it('says so when the file is not a WAV', () => {
    expect(soundEffectSize(bytes('not a sound at all'))).toEqual({ error: 'is not a WAV file' })
  })
})

const name = (n: number) => new Uint8Array(n)

/** An XM of one instrument a sample, with patterns of empty rows. */
function xm(channels: number, rows: number[], samples: Array<{ frames: number; bits: 8 | 16; loopStart?: number; loopLength?: number }>): Uint8Array {
  const header = bytes('Extended Module: ', name(20), [0x1a], name(20), le16(0x104),
    le32(276), le16(rows.length), le16(0), le16(channels), le16(rows.length), le16(samples.length), le16(1), le16(6), le16(125), name(256))
  const patterns = rows.map((n) => bytes(le32(9), [0], le16(n), le16(0)))
  const instruments = samples.map(({ frames, bits, loopStart = 0, loopLength = 0 }) => {
    const width = bits / 8
    const head = bytes(le32(263), name(22), [0], le16(1), le32(40))
    return bytes(head, name(263 - head.length), le32(frames * width), le32(loopStart * width), le32(loopLength * width), [64, 0, bits === 16 ? 0x10 : 0, 128, 0, 0], name(22), name(frames * width))
  })
  return bytes(header, ...patterns, ...instruments)
}

describe('the size of an XM track in the ROM', () => {
  it('is 8-bit samples and 20 bytes a pattern cell', () => {
    const file = xm(4, [64, 32], [{ frames: 20000, bits: 16 }, { frames: 700, bits: 8 }])
    // (64 + 32) rows x 4 channels x 20 bytes = 7680.
    expect(trackSize('xm', file)).toEqual({ bytes: 20000 + 700 + 7680 })
  })

  it('stops a looping sample at its loop end', () => {
    const file = xm(1, [1], [{ frames: 5000, bits: 16, loopStart: 1000, loopLength: 2000 }])
    expect(trackSize('xm', file)).toEqual({ bytes: 3000 + 20 })
  })

  it('says so when the file cannot be read', () => {
    expect(trackSize('xm', bytes('Extended Module: cut short'))).toEqual({ error: 'cannot be read as an XM file' })
  })
})

const be16 = (n: number) => [(n >> 8) & 255, n & 255]

/** A four-channel MOD; each sample as [length, repeat start, repeat length] in bytes. */
function mod(patterns: number, samples: Array<[number, number, number]>): Uint8Array {
  const headers = Array.from({ length: 31 }, (_, i) => {
    const [length, start, repeat] = samples[i] ?? [0, 0, 2]
    return bytes(name(22), be16(length / 2), [0, 64], be16(start / 2), be16(repeat / 2))
  })
  const order = Array.from({ length: 128 }, (_, i) => (i < patterns ? i : 0))
  return bytes(name(20), ...headers, [patterns, 0], order, 'M.K.', name(patterns * 64 * 4 * 4), name(samples.reduce((sum, s) => sum + s[0], 0)))
}

describe('the size of a MOD track in the ROM', () => {
  it('is its samples up to their loop ends and 64 rows a pattern', () => {
    // 3 patterns x 64 rows x 4 channels x 20 bytes = 15360. The second sample does not
    // repeat, and the build keeps only the two bytes of its one-word repeat.
    expect(trackSize('mod', mod(3, [[6000, 0, 6000], [8000, 0, 2]]))).toEqual({ bytes: 6000 + 2 + 15360 })
  })

  it('says so when the file is not a MOD', () => {
    expect(trackSize('mod', bytes('short'))).toEqual({ error: 'cannot be read as a MOD file' })
  })
})

const be32 = (n: number) => [...be16(n >>> 16), ...be16(n & 0xffff)]

/** A MIDI file of one track in which two channels play a note each, `ticks` long. */
function midi(format: number, ticks: number): Uint8Array {
  const delta = [0x80 | (ticks >> 7), ticks & 127]
  const events = bytes([0, 0x90, 60, 100, 0, 0x91, 48, 100], delta, [0x80, 60, 0, 0, 0x81, 48, 0, 0, 0xff, 0x2f, 0])
  return bytes('MThd', be32(6), be16(format), be16(1), be16(96), 'MTrk', be32(events.length), events)
}

/** A soundfont's sample headers, each as [start, end, loop end]. */
function sf2(samples: Array<[number, number, number]>): Uint8Array {
  const header = ([start, end, loopEnd]: [number, number, number]) => bytes(name(20), le32(start), le32(end), le32(start), le32(loopEnd), le32(22050), [60, 0], le16(0), le16(1))
  const shdr = chunk('shdr', bytes(...samples.map(header), header([0, 0, 0])))
  return chunk('RIFF', bytes('sfbk', chunk('LIST', bytes('pdta', shdr))))
}

describe('the size of a MIDI track in the ROM', () => {
  // 30000 frames cut at the loop end of 25000, and 10000 whole: used or not, all are stored.
  const font = sf2([[0, 30000, 25000], [30046, 40046, 40046]])

  it('is the whole soundfont and 20 bytes a tick of each channel', () => {
    expect(trackSize('midi', midi(0, 3840), font)).toEqual({ bytes: 35000 + 3840 * 2 * 20 })
  })

  it('says why a file the build cannot take has no size', () => {
    expect(trackSize('midi', midi(1, 3840), font)).toEqual({ error: 'is a format 1 MIDI file; the build takes only format 0, with everything on one track' })
    expect(trackSize('midi', midi(0, 3840), bytes('nothing'))).toEqual({ error: 'has a soundfont that cannot be read as an SF2 file' })
    expect(trackSize('midi', bytes('nothing'), font)).toEqual({ error: 'cannot be read as a MIDI file' })
  })
})
