// Reads what the last build reported (US-033).
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { BuildDiagnostics, DIAGNOSTICS_FILE, STUDIO_DIR } from '@pecten-studio/core'
import { CRATE_FILES, CRATE_FOLDERS, walk } from './freshness.ts'
import type { ProjectFolder } from './project.ts'

/**
 * The diagnostics file. Not through `resolve`: it is a fixed name in build output, and
 * `target/` is often a link to a folder elsewhere.
 */
export const diagnosticsPath = (project: ProjectFolder): string => path.join(project.root, DIAGNOSTICS_FILE)

/** The keys under which documents name pictures and sounds. */
const ASSET_KEYS = ['image', 'palette', 'file', 'soundfont']

/** Calls `each` with every file a document names. */
function named(value: unknown, each: (file: string) => void): void {
  if (!value || typeof value !== 'object') return
  for (const [key, child] of Object.entries(value)) {
    if (typeof child === 'string' && ASSET_KEYS.includes(key)) each(child)
    else named(child, each)
  }
}

/**
 * Every input of a build with its modification time in milliseconds, listed as the build
 * helper lists them (codegen/src/diagnostics.rs). Read from the documents as they are,
 * not as they parse, so that one with errors names the same files to both.
 */
export async function buildInputs(project: ProjectFolder): Promise<Record<string, number>> {
  const files: string[] = [...CRATE_FILES]
  for (const folder of CRATE_FOLDERS) await walk(project, folder, files)
  const documents: string[] = []
  await walk(project, STUDIO_DIR, documents)
  for (const rel of documents) {
    // The build writes the behaviours file itself, from `src/`.
    if (!rel.endsWith('.json') || rel === `${STUDIO_DIR}/behaviours.json`) continue
    files.push(rel)
    try {
      named(JSON.parse(await readFile(project.resolve(rel), 'utf8')), (file) => files.push(file))
    } catch {
      // Not JSON: it names nothing.
    }
  }
  const found: Record<string, number> = {}
  for (const rel of files) {
    // Only the time is read, so a name that leads out of the folder does no harm.
    const info = await stat(path.resolve(project.root, rel), { bigint: true }).catch(() => null)
    if (info?.isFile()) found[rel] = Number(info.mtimeNs / 1_000_000n)
  }
  return found
}

/**
 * The last build's problems, while they still hold: once any input is changed, added or
 * removed after the build started, the fix may be in it, so all are left out until the
 * next build.
 */
export async function buildDiagnostics(project: ProjectFolder): Promise<BuildDiagnostics['diagnostics']> {
  let parsed
  try {
    parsed = BuildDiagnostics.safeParse(JSON.parse(await readFile(diagnosticsPath(project), 'utf8')))
  } catch {
    return []
  }
  if (!parsed.success || parsed.data.diagnostics.length === 0) return []
  const { inputs, diagnostics } = parsed.data
  const now = await buildInputs(project)
  const same = Object.keys(now).length === Object.keys(inputs).length && Object.entries(now).every(([rel, time]) => inputs[rel] === time)
  return same ? diagnostics : []
}
