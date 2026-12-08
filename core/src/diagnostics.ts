// The problems the build helper writes (codegen/src/diagnostics.rs), and how they join
// the studio's own.
import { z } from 'zod'
import type { Problem } from './validate.ts'

/** Where the build helper writes them, from the game folder. */
export const DIAGNOSTICS_FILE = 'target/pecten-studio/diagnostics.json'

const Count = z.number().int().nonnegative()

/** Where in a document, or in the image it names, a problem is. */
export const Spot = z.object({
  /** The image the problem is in, from the game folder. */
  asset: z.string().optional(),
  /** A tile of that image, numbered row by row. */
  tile: Count.optional(),
  /** A pixel of the image: the top-left one of `tile` when that is set. */
  pixel: z.object({ x: Count, y: Count }).optional(),
  /** A room's cell, in tiles. */
  cell: z.object({ layer: Count, x: Count, y: Count }).optional(),
  /** A room's entity, by its place in the list. */
  entity: Count.optional(),
})
export type Spot = z.infer<typeof Spot>

export const BuildDiagnostics = z.object({
  version: z.literal(1),
  /** The build's inputs as it started, with their modification times in milliseconds. */
  inputs: z.record(z.string(), z.number()),
  diagnostics: z.array(z.object({ file: z.string(), message: z.string(), at: Spot.optional() })),
})
export type BuildDiagnostics = z.infer<typeof BuildDiagnostics>

/**
 * The studio's problems with the build's. One both report, in the same words, is listed
 * once and gets the build's spot; one only the build reports is marked as from it.
 */
export function withBuildProblems(problems: Problem[], build: BuildDiagnostics['diagnostics']): Problem[] {
  const key = (p: { file: string; message: string }) => `${p.file}\n${p.message}`
  const left = new Map(build.map((d) => [key(d), d]))
  const joined = problems.map((problem) => {
    const same = left.get(key(problem))
    left.delete(key(problem))
    return same?.at ? { ...problem, at: same.at } : problem
  })
  return [...joined, ...[...left.values()].map((d): Problem => ({ severity: 'error', ...d, source: 'build' }))]
}
