// Reads what the last build reported (US-033).
import { readFile, stat } from 'node:fs/promises'
import { BuildDiagnostics, DIAGNOSTICS_FILE } from '@pecten-studio/core'
import type { ProjectFolder } from './project.ts'

/**
 * The last build's problems that may still hold: one whose document or image changed
 * after the build may be fixed, so it is left out until a build says otherwise.
 */
export async function buildDiagnostics(project: ProjectFolder): Promise<BuildDiagnostics['diagnostics']> {
  const changed = async (rel: string): Promise<number> => {
    try {
      return (await stat(project.resolve(rel))).mtimeMs
    } catch {
      return 0
    }
  }
  let parsed
  try {
    parsed = BuildDiagnostics.safeParse(JSON.parse(await readFile(project.resolve(DIAGNOSTICS_FILE), 'utf8')))
  } catch {
    return []
  }
  if (!parsed.success) return []
  const built = await changed(DIAGNOSTICS_FILE)
  const current = await Promise.all(
    parsed.data.diagnostics.map(async (d) => (await changed(d.file)) <= built && (!d.at?.asset || (await changed(d.at.asset)) <= built)),
  )
  return parsed.data.diagnostics.filter((_, i) => current[i])
}
