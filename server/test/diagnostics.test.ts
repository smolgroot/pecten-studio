// The build helper's problems reach Problems (US-033). The diagnostics are the file the
// helper writes for codegen/fixture/diagnostics, which a Rust test holds it to.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Problem } from '@pecten-studio/core'
import { Builder } from '../src/build.ts'
import { buildInputs } from '../src/diagnostics.ts'
import { ProjectFolder } from '../src/project.ts'

const FIXTURE = fileURLToPath(new URL('../../codegen/fixture/diagnostics', import.meta.url))
const FILE = 'target/pecten-studio/diagnostics.json'
const written: Array<Problem> = JSON.parse(readFileSync(path.join(FIXTURE, 'expected.json'), 'utf8')).diagnostics

let folder: string
let project: ProjectFolder

const at = (file: string, seconds: number) => {
  const time = new Date(Date.now() + seconds * 1000)
  utimesSync(path.join(folder, file), time, time)
}
const save = (text: string) => {
  mkdirSync(path.join(folder, path.dirname(FILE)), { recursive: true })
  writeFileSync(path.join(folder, FILE), text)
}
/** The file as a build that started now would write it. */
const report = async () => save(JSON.stringify({ ...JSON.parse(readFileSync(path.join(FIXTURE, 'expected.json'), 'utf8')), inputs: await buildInputs(project) }))
const fromBuild = async () => (await project.load()).problems.filter((p) => p.source === 'build' || p.at)
const find = (problems: Problem[], message: string) => problems.filter((p) => p.message === message)

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'pecten-diagnostics-'))
  cpSync(FIXTURE, folder, { recursive: true, filter: (from) => !from.endsWith('target') })
  project = new ProjectFolder(folder)
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

describe("the build's problems", () => {
  it('are listed with their position, once each', async () => {
    await report()
    const { problems } = await project.load()
    for (const diagnostic of written) {
      const found = find(problems, diagnostic.message).filter((p) => p.file === diagnostic.file)
      expect(found, diagnostic.message).toHaveLength(1)
      expect(found[0]).toMatchObject({ severity: 'error', at: diagnostic.at })
    }
  })

  it('say they are from the build only when the studio does not report them itself', async () => {
    await report()
    const { problems } = await project.load()
    const source = (start: string) => problems.find((p) => p.message.startsWith(start))?.source
    expect(source('entity 1 has unknown type')).toBeUndefined()
    expect(source('assets/hero.png: pixel (9, 4)')).toBe('build')
  })

  it('lists the inputs the build helper lists', async () => {
    expect(Object.keys(await buildInputs(project)).sort()).toEqual(JSON.parse(readFileSync(path.join(FIXTURE, 'inputs.json'), 'utf8')))
  })

  const changes: Array<[string, () => void]> = [
    ['a document is changed', () => at('studio/tilesets/plain.json', 10)],
    ['a document is deleted', () => rmSync(path.join(folder, 'studio/tilesets/plain.json'))],
    ['an image is deleted', () => rmSync(path.join(folder, 'assets/hero.png'))],
    ['project.json is changed', () => at('studio/project.json', 10)],
    ['a document is added', () => cpSync(path.join(folder, 'studio/tilesets/plain.json'), path.join(folder, 'studio/tilesets/more.json'))],
    ['a document is renamed', () => renameSync(path.join(folder, 'studio/tilesets/plain.json'), path.join(folder, 'studio/tilesets/other.json'))],
    // An edit saved while the build ran: older than the diagnostics file, newer than the build's start.
    ['an image is saved during the build', () => at('assets/hero.png', -1)],
    ['the game\'s code is added to', () => { mkdirSync(path.join(folder, 'src')); writeFileSync(path.join(folder, 'src/main.rs'), '') }],
  ]
  it.each(changes)('all go once %s after the build started', async (_, change) => {
    await report()
    expect(await fromBuild()).not.toEqual([])
    change()
    expect(await fromBuild()).toEqual([])
  })

  it('stay when the build writes its behaviours file', async () => {
    await report()
    writeFileSync(path.join(folder, 'studio/behaviours.json'), '{"version":1,"behaviours":[]}')
    expect(await fromBuild()).not.toEqual([])
  })

  it('are ignored when the file is not one the studio reads', async () => {
    const before = (await project.load()).problems
    save('{"version":99}')
    expect((await project.load()).problems).toEqual(before)
    save('not json')
    expect((await project.load()).problems).toEqual(before)
  })

  it('are cleared as a build starts', async () => {
    const settings = JSON.parse(readFileSync(path.join(folder, 'studio/project.json'), 'utf8'))
    writeFileSync(path.join(folder, 'studio/project.json'), JSON.stringify({ ...settings, build: { ...settings.build, dev: 'true' } }))
    await report()
    await new Builder(project, () => undefined).run('dev')
    expect(existsSync(path.join(folder, FILE))).toBe(false)
  })

  it('work when target/ is a link to a folder elsewhere', async () => {
    const elsewhere = mkdtempSync(path.join(tmpdir(), 'pecten-target-'))
    symlinkSync(elsewhere, path.join(folder, 'target'), 'dir')
    await report()
    expect(await fromBuild()).not.toEqual([])
    const settings = JSON.parse(readFileSync(path.join(folder, 'studio/project.json'), 'utf8'))
    writeFileSync(path.join(folder, 'studio/project.json'), JSON.stringify({ ...settings, build: { ...settings.build, dev: 'true' } }))
    await new Builder(project, () => undefined).run('dev')
    expect(existsSync(path.join(folder, FILE))).toBe(false)
    rmSync(elsewhere, { recursive: true, force: true })
  })
})
