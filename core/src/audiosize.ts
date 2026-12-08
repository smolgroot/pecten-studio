// How much of the ROM each sound effect and music track takes, estimated from the files
// the way agb's converters (0.25) turn them into data.
import { MidiError, parseMidi } from './midi.ts'

/** A size in the ROM, or why the file could not be measured. */
export type AudioSize = { bytes: number } | { error: string }
/** Sizes as the server sends them with the project, by `audioSizeKey`. */
export type AudioSizes = Record<string, AudioSize>

/** A track or sound effect as far as its size goes: its files and, for a track, how they are read. */
interface Sound {
  file: string
  format?: string
  soundfont?: string
}

export const audioSizeKey = ({ file, format = 'wav', soundfont = '' }: Sound): string => `${format}:${file}:${soundfont}`

/** What all tracks and effects take together, and how many of them have no size to add. */
export function audioTotal(audio: { tracks: Sound[]; sfx: Sound[] }, sizes: AudioSizes): { bytes: number; unknown: number } {
  let bytes = 0
  let unknown = 0
  for (const item of [...audio.tracks, ...audio.sfx]) {
    const size = sizes[audioSizeKey(item)]
    if (size && 'bytes' in size) bytes += size.bytes
    else unknown++
  }
  return { bytes, unknown }
}

const view = (data: Uint8Array) => new DataView(data.buffer, data.byteOffset, data.byteLength)
const tag = (data: Uint8Array, at: number) => String.fromCharCode(...data.subarray(at, at + 4))

/** The bodies of the RIFF chunks laid end to end in `data` from `at`. */
function* chunks(data: Uint8Array, at: number): Generator<{ id: string; body: Uint8Array }> {
  while (at + 8 <= data.length) {
    const size = view(data).getUint32(at + 4, true)
    yield { id: tag(data, at), body: data.subarray(at + 8, at + 8 + size) }
    at += 8 + size + (size % 2)
  }
}

/** A sound effect is stored with one byte for each sample of each channel. */
export function soundEffectSize(wav: Uint8Array): AudioSize {
  if (tag(wav, 0) === 'RIFF' && tag(wav, 8) === 'WAVE') {
    let width = 0
    for (const { id, body } of chunks(wav, 12)) {
      if (id === 'fmt ' && body.length >= 16) width = view(body).getUint16(12, true) / view(body).getUint16(2, true)
      else if (id === 'data' && width > 0) return { bytes: Math.floor(body.length / width) }
    }
  }
  return { error: 'is not a WAV file' }
}

/** One cell of a tracker pattern: a note and two effects. */
const CELL = 20

/** The samples a conversion keeps: up to the loop end when there is a loop length. */
const kept = (frames: number, loopStart: number, loopLength: number) => (loopLength > 0 ? Math.min(frames, loopStart + loopLength) : frames)

/** A view of exactly these bytes, or a `RangeError` when the file stops before them. */
const need = (data: Uint8Array, at: number, length: number) => new DataView(data.buffer, data.byteOffset + at, length)

function xmSize(data: Uint8Array): number {
  if (tag(data, 0) !== 'Exte') throw new RangeError()
  const head = need(data, 60, 20)
  const orders = head.getUint16(4, true)
  const channels = head.getUint16(8, true)
  const patterns = head.getUint16(10, true)
  const instruments = head.getUint16(12, true)
  let at = 60 + head.getUint32(0, true)
  let rows = 0
  for (let p = 0; p < patterns; p++) {
    const pattern = need(data, at, 9)
    const start = at + pattern.getUint32(0, true)
    const end = start + pattern.getUint16(7, true)
    // A cell is five bytes, or a byte that says which of the five follow.
    let cells = 0
    for (let c = start; c < end; cells++) {
      const first = need(data, c, 1).getUint8(0)
      c += first & 0x80 ? 1 + [0, 1, 2, 3, 4].filter((bit) => first & (1 << bit)).length : 5
    }
    rows += Math.max(pattern.getUint16(5, true), Math.floor(cells / channels))
    at = end
  }
  // The converter's reader adds an empty pattern of 64 rows for each place in the order beyond the patterns.
  rows += Math.max(0, orders - patterns) * 64

  let samples = 0
  for (let i = 0; i < instruments && at + 4 <= data.length; i++) {
    const size = need(data, at, 4).getUint32(0, true)
    const count = size === 4 ? 0 : need(data, at + 27, 2).getUint16(0, true)
    const first = at + size
    const headers = Array.from({ length: count }, (_, s) => need(data, first + s * 40, 40))
    at = first + count * 40
    for (const header of headers) {
      const length = header.getUint32(0, true)
      const width = header.getUint8(14) & 0x10 ? 2 : 1
      samples += kept(Math.floor(length / width), Math.floor(header.getUint32(4, true) / width), Math.floor(header.getUint32(8, true) / width))
      at += length
    }
    if (at > data.length) throw new RangeError()
  }
  return samples + rows * channels * CELL
}

function modSize(data: Uint8Array): number {
  const kind = tag(data, 0x438)
  const channels = ['M.K.', 'M!K!', 'FLT4', 'NSMS', 'LARD', 'PATT', 'EXO4', 'N.T.', 'M&K!', 'FEST', 'CD61'].includes(kind) ? 4
    : ['8CHN', 'CD81', 'OKTA', 'OCTA', 'FLT8', 'EXO8'].includes(kind) ? 8
    : Number(/^(\d)CHN$|^(\d\d)C[HN]$|^TDZ(\d)$/.exec(kind)?.slice(1).find(Boolean) ?? 0)
  if (!channels) throw new RangeError()
  // 20 bytes of title, 31 sample headers of 30, then the song length, the restart and 128 positions.
  const order = new Uint8Array(need(data, 952, 128).buffer, data.byteOffset + 952, 128)
  const patterns = 1 + Math.max(...order)
  let samples = 0
  for (let i = 0; i < 31; i++) {
    const header = need(data, 20 + i * 30, 30)
    const length = header.getUint16(22) * 2
    let start = header.getUint16(26) * 2
    let repeat = header.getUint16(28) * 2
    if (start >= length) start = 0
    if (start + repeat > length) repeat = 0
    samples += kept(length, start, repeat)
  }
  return samples + patterns * 64 * channels * CELL
}

/** Every sample of the soundfont goes into the ROM with a MIDI track, used by it or not. */
function soundfontSize(data: Uint8Array): number | undefined {
  if (tag(data, 0) !== 'RIFF' || tag(data, 8) !== 'sfbk') return undefined
  for (const list of chunks(data, 12)) {
    if (list.id !== 'LIST' || tag(list.body, 0) !== 'pdta') continue
    for (const { id, body } of chunks(list.body, 4)) {
      if (id !== 'shdr') continue
      let samples = 0
      // 46 bytes a sample; the last record only marks the end.
      for (let at = 0; at + 92 <= body.length; at += 46) {
        const header = view(body)
        const start = header.getUint32(at + 20, true)
        const end = header.getUint32(at + 24, true)
        const loopEnd = header.getUint32(at + 32, true)
        samples += Math.max(0, (loopEnd > start && loopEnd < end ? loopEnd : end) - start)
      }
      return samples
    }
  }
  return undefined
}

/** The converter makes one pattern row of every tick, for each channel that plays. */
function midiSize(data: Uint8Array, soundfont: Uint8Array): AudioSize {
  let file
  try {
    file = parseMidi(data)
  } catch (error) {
    if (!(error instanceof MidiError)) throw error
    return { error: 'cannot be read as a MIDI file' }
  }
  if (file.format !== 0) return { error: `is a format ${file.format} MIDI file; the build takes only format 0, with everything on one track` }
  if (file.smpte) return { error: 'is timed in frames; the build takes only MIDI timed in ticks per beat' }
  const samples = soundfontSize(soundfont)
  if (samples === undefined) return { error: 'has a soundfont that cannot be read as an SF2 file' }
  return { bytes: samples + file.lengthTicks * file.tracks.length * CELL }
}

const TRACKERS = { xm: { size: xmSize, a: 'an XM' }, mod: { size: modSize, a: 'a MOD' } }

/** A music track's samples and patterns as the build stores them. A MIDI track needs its soundfont. */
export function trackSize(format: 'midi' | 'xm' | 'mod', file: Uint8Array, soundfont?: Uint8Array): AudioSize {
  if (format === 'midi') return midiSize(file, soundfont ?? new Uint8Array())
  const { size, a } = TRACKERS[format]
  try {
    return { bytes: size(file) }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    return { error: `cannot be read as ${a} file` }
  }
}
