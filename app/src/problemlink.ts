// Where a problem in the Problems panel opens, and where the editors mark it. Most open
// the file they are in; one about an entity type opens that type on the Entities page
// (US-019). Every entity-type message starts `entity type "<id>"`;
// app/test/problemlink.test.ts checks that against real validation, so a reworded
// message fails a test rather than the link. One the build placed in an image opens
// where that image's pixels are (US-033).
import { TILE } from '@pecten-studio/core'
import type { Problem, Spot } from '@pecten-studio/core'
import type { Selection } from './store.ts'

/** The item a problem's file belongs to, if it is one that opens. */
export function selectionForFile(file: string): Selection | null {
  const match = /^studio\/(?:(room|tileset|sprite)s\/([^/]+)|(world|project|audio))\.json$/.exec(file)
  if (!match) return null
  return match[1] ? { kind: match[1] as 'room' | 'tileset' | 'sprite', id: match[2]! } : { kind: match[3] as 'world' | 'project' | 'audio' }
}

/**
 * The item a problem opens: its entity type when it is about one, else its file. A tile
 * or pixel of a picture opens the picture, but a tileset shows its own.
 */
export function selectionForProblem(problem: Pick<Problem, 'file' | 'message' | 'at'>): Selection | null {
  if (problem.file === 'studio/project.json') {
    const type = /^entity type "([^"]+)"/.exec(problem.message)
    if (type) return { kind: 'entities', id: type[1]! }
  }
  const file = selectionForFile(problem.file)
  if (problem.at?.asset && problem.at.pixel && file?.kind !== 'tileset') return { kind: 'asset', id: problem.at.asset }
  return file
}

/** A spot outlined in an editor, in that editor's unzoomed pixels. */
export interface Mark {
  x: number
  y: number
  w: number
  h: number
  /** The problem's message. */
  title: string
  at: Spot
}

/**
 * The spots to outline in the editor showing `selection`: those of the problems that
 * open there. `entities` are the room's, whose marks sit around their feet.
 */
export function marksFor(problems: Problem[], selection: Selection, entities: ReadonlyArray<{ x: number; y: number }> = []): Mark[] {
  return problems.flatMap((problem): Mark[] => {
    const { at, message: title } = problem
    const target = at && selectionForProblem(problem)
    if (!target || target.kind !== selection.kind || target.id !== selection.id) return []
    const mark = (x: number, y: number, size: number) => [{ x, y, w: size, h: size, title, at }]
    if (at.pixel) return mark(at.pixel.x, at.pixel.y, at.tile === undefined ? 1 : TILE)
    if (at.cell) return mark(at.cell.x * TILE, at.cell.y * TILE, TILE)
    const entity = at.entity === undefined ? undefined : entities[at.entity]
    return entity ? mark(entity.x - TILE, entity.y - 2 * TILE, 2 * TILE) : []
  })
}
