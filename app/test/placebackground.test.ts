// "Add to room" in the background pixelizer: one change to the room, one Undo.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FORMAT_VERSION, Tileset, emptyRoom, newProject } from '@pecten-studio/core'
import type { Bundle } from '../src/api.ts'

let useStudio: typeof import('../src/store.ts').useStudio
let placeBackground: typeof import('../src/placebackground.ts').placeBackground

beforeAll(async () => {
  // The store reads the page's address when it is made and saves with fetch.
  vi.stubGlobal('location', { hash: '#tools:bg-pixelizer' })
  vi.stubGlobal('history', { pushState: () => undefined, replaceState: () => undefined })
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ ok: true }), text: async () => '' }))
  ;({ useStudio } = await import('../src/store.ts'))
  ;({ placeBackground } = await import('../src/placebackground.ts'))
})
afterAll(() => vi.unstubAllGlobals())

function bundle(): Bundle {
  const { project, world, audio } = newProject('T')
  const entry = { ...emptyRoom('Entry', 1, 1, 'ts'), backgrounds: [{ image: 'assets/backgrounds/far.png', parallax: { x: 25, y: 0 } }] }
  const full = { ...emptyRoom('Full', 1, 1, 'ts'), backgrounds: [{ image: 'assets/a.png', parallax: { x: 25, y: 0 } }, { image: 'assets/b.png', parallax: { x: 50, y: 0 } }] }
  return {
    folder: '/g',
    initialised: true,
    docs: { project, world, audio, tilesets: { ts: Tileset.parse({ version: FORMAT_VERSION, name: 'Tiles', image: 'a.png', collision: {} }) }, sprites: {}, rooms: { entry, full } },
    problems: [],
    assets: [],
    art: {},
    audioSizes: {},
    sheets: {},
  } as unknown as Bundle
}

beforeEach(() => {
  useStudio.setState({ bundle: bundle(), history: {}, selection: { kind: 'tools', id: 'bg-pixelizer' }, notice: null })
})
const room = (id: string) => useStudio.getState().bundle!.docs.rooms[id]!

describe('Add to room', () => {
  it('adds the picture at the chosen parallax, and one Undo in the room takes it out', () => {
    const before = room('entry')
    expect(placeBackground('entry', 'assets/backgrounds/city.png', 'add', { x: 60, y: 10 })).toBeNull()
    expect(room('entry').backgrounds).toEqual([...before.backgrounds!, { image: 'assets/backgrounds/city.png', parallax: { x: 60, y: 10 } }])
    useStudio.getState().select({ kind: 'room', id: 'entry' })
    useStudio.getState().undo()
    expect(room('entry')).toBe(before)
  })

  it('replaces a background in a full room, and says why not when there is no slot', () => {
    expect(placeBackground('full', 'assets/new.png', 'add', { x: 10, y: 0 })).toBe('Full has no free background: pick one to replace')
    expect(placeBackground('full', 'assets/new.png', 1, { x: 10, y: 0 })).toBeNull()
    expect(room('full').backgrounds!.map((b) => b.image)).toEqual(['assets/a.png', 'assets/new.png'])
    expect(placeBackground('gone', 'assets/new.png', 'add', { x: 10, y: 0 })).toBe('there is no room "gone" any more')
  })
})
