// Problems about an entity type open it on the Entities page (US-019). Run against real
// validation, so a message worded without the `entity type "<id>"` start fails here.
import { describe, expect, it } from 'vitest'
import { emptyRoom, newProject, validateProject } from '@pecten-studio/core'
import type { Documents, EntityType, Spot } from '@pecten-studio/core'
import { marksFor, selectionForFile, selectionForProblem } from '../src/problemlink.ts'

const broken: EntityType[] = [
  { id: 'ghost', name: 'Ghost', colour: '#ffffff', sprite: 'missing', props: [], behaviours: [] },
  { id: 'twin', name: 'Twin', colour: '#ffffff', props: [{ name: 'hp', type: 'int', default: 1 }, { name: 'hp', type: 'int', default: 2 }], behaviours: [] },
  { id: 'huge', name: 'Huge', colour: '#ffffff', props: [{ name: 'hp', type: 'int', default: 2 ** 40 }], behaviours: [] },
  { id: 'odd', name: 'Odd', colour: '#ffffff', props: [], behaviours: [{ id: 'no-such-behaviour', props: {} }] },
  { id: 'fast', name: 'Fast', colour: '#ffffff', props: [], behaviours: [{ id: 'patrol', props: { patrol_pace: -5, nonsense: 1 } }] },
  // US-017: a reference limited to a type the project does not have.
  { id: 'lever', name: 'Lever', colour: '#ffffff', props: [{ name: 'opens', type: 'ref', default: '', types: ['gate'] }], behaviours: [] },
]

function docs(): Documents {
  const { project, world, audio } = newProject('T')
  return {
    project: { ...project, entityTypes: [...broken, broken[0]!] },
    world,
    audio,
    tilesets: {},
    sprites: {},
    rooms: { entry: { ...emptyRoom('Entry', 1, 1, 'ts'), entities: [{ type: 'nobody', x: 0, y: 0, props: {} }] } },
  }
}

describe('a problem about an entity type', () => {
  const problems = validateProject(docs(), () => true)
  const about = (id: string) => problems.filter((p) => p.file === 'studio/project.json' && p.message.includes(`"${id}"`))

  it.each(broken.map((t) => t.id))('opens %s on the Entities page', (id) => {
    const found = about(id)
    expect(found.length).toBeGreaterThan(0)
    for (const problem of found) expect(selectionForProblem(problem)).toEqual({ kind: 'entities', id })
  })

  it('covers every problem in project.json that names a type', () => {
    for (const problem of problems.filter((p) => p.file === 'studio/project.json' && /entity type/.test(p.message))) {
      expect(selectionForProblem(problem)?.kind).toBe('entities')
    }
  })

  it('leaves a problem in a room opening the room', () => {
    const inRoom = problems.filter((p) => p.file === 'studio/rooms/entry.json')
    expect(inRoom.length).toBeGreaterThan(0)
    for (const problem of inRoom) expect(selectionForProblem(problem)).toEqual({ kind: 'room', id: 'entry' })
  })
})

describe('other problems', () => {
  it('open their file as before', () => {
    expect(selectionForProblem({ file: 'studio/project.json', message: 'collision class "x" is defined twice' })).toEqual({ kind: 'project' })
    expect(selectionForProblem({ file: 'studio/world.json', message: 'x' })).toEqual({ kind: 'world' })
    expect(selectionForFile('assets/a.png')).toBeNull()
  })
})

describe('a problem with a spot (US-033)', () => {
  const tile = { asset: 'assets/t.png', tile: 3, pixel: { x: 8, y: 8 } }

  it('opens a tileset at its own tile', () => {
    expect(selectionForProblem({ file: 'studio/tilesets/t.json', message: 'x', at: tile })).toEqual({ kind: 'tileset', id: 't' })
  })

  it('opens the picture for a tile or pixel of a background or a sprite sheet', () => {
    expect(selectionForProblem({ file: 'studio/rooms/a.json', message: 'x', at: tile })).toEqual({ kind: 'asset', id: 'assets/t.png' })
    expect(selectionForProblem({ file: 'studio/sprites/h.json', message: 'x', at: { asset: 'assets/h.png', pixel: { x: 9, y: 4 } } })).toEqual({ kind: 'asset', id: 'assets/h.png' })
  })

  it('opens the document when the whole image is at fault, or the spot is in a room', () => {
    expect(selectionForProblem({ file: 'studio/sprites/h.json', message: 'x', at: { asset: 'assets/h.png' } })).toEqual({ kind: 'sprite', id: 'h' })
    expect(selectionForProblem({ file: 'studio/rooms/a.json', message: 'x', at: { entity: 1 } })).toEqual({ kind: 'room', id: 'a' })
  })

  it('marks the spot in the editor that shows it, in that editor’s pixels', () => {
    const problem = (file: string, message: string, at?: Spot) => ({ severity: 'error' as const, file, message, at })
    const pixel = { asset: 'assets/h.png', pixel: { x: 9, y: 4 } }
    const cell = { cell: { layer: 0, x: 2, y: 3 } }
    const problems = [
      problem('studio/tilesets/t.json', 'tile', tile),
      problem('studio/sprites/h.json', 'pixel', pixel),
      problem('studio/rooms/a.json', 'cell', cell),
      problem('studio/rooms/a.json', 'entity', { entity: 1 }),
      problem('studio/rooms/a.json', 'plain'),
    ]
    expect(marksFor(problems, { kind: 'tileset', id: 't' })).toEqual([{ x: 8, y: 8, w: 8, h: 8, title: 'tile', at: tile }])
    expect(marksFor(problems, { kind: 'asset', id: 'assets/h.png' })).toEqual([{ x: 9, y: 4, w: 1, h: 1, title: 'pixel', at: pixel }])
    // An entity's mark sits where it stands, which only the room knows.
    expect(marksFor(problems, { kind: 'room', id: 'a' }, [{ x: 0, y: 0 }, { x: 40, y: 32 }])).toEqual([
      { x: 16, y: 24, w: 8, h: 8, title: 'cell', at: cell },
      { x: 32, y: 16, w: 16, h: 16, title: 'entity', at: { entity: 1 } },
    ])
  })
})
