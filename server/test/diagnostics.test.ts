// The build helper's problems reach Problems (US-033). The diagnostics are the file the
// helper writes for codegen/fixture/diagnostics, which a Rust test holds it to.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Problem } from '@pecten-studio/core'
import { Builder } from '../src/build.ts'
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
const report = (text: string) => {
  mkdirSync(path.join(folder, path.dirname(FILE)), { recursive: true })
  writeFileSync(path.join(folder, FILE), text)
  at(FILE, 5)
}
const find = (problems: Problem[], message: string) => problems.filter((p) => p.message === message)

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'pecten-diagnostics-'))
  cpSync(FIXTURE, folder, { recursive: true, filter: (from) => !from.endsWith('target') })
  project = new ProjectFolder(folder)
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

describe("the build's problems", () => {
  it('are listed with their position, once each', async () => {
    report(readFileSync(path.join(FIXTURE, 'expected.json'), 'utf8'))
    const { problems } = await project.load()
    for (const diagnostic of written) {
      const found = find(problems, diagnostic.message).filter((p) => p.file === diagnostic.file)
      expect(found, diagnostic.message).toHaveLength(1)
      expect(found[0]).toMatchObject({ severity: 'error', at: diagnostic.at })
    }
  })

  it('say they are from the build only when the studio does not report them itself', async () => {
    report(readFileSync(path.join(FIXTURE, 'expected.json'), 'utf8'))
    const { problems } = await project.load()
    const source = (start: string) => problems.find((p) => p.message.startsWith(start))?.source
    expect(source('entity 1 has unknown type')).toBeUndefined()
    expect(source('assets/hero.png: pixel (9, 4)')).toBe('build')
  })

  it('go once the document or the image they are in changes', async () => {
    report(readFileSync(path.join(FIXTURE, 'expected.json'), 'utf8'))
    at('studio/tilesets/plain.json', 10)
    at('assets/hero.png', 10)
    const { problems } = await project.load()
    expect(problems.filter((p) => p.source === 'build').map((p) => p.file)).not.toContain('studio/sprites/hero.json')
    // Still listed by the studio's own check, but the build's position went with the build.
    expect(find(problems, 'tile 1 uses unknown collision class "mud"')[0]!.at).toBeUndefined()
    expect(find(problems, written[0]!.message)[0]!.at).toEqual(written[0]!.at)
  })

  it('are ignored when the file is not one the studio reads', async () => {
    const before = (await project.load()).problems
    report('{"version":99}')
    expect((await project.load()).problems).toEqual(before)
    report('not json')
    expect((await project.load()).problems).toEqual(before)
  })

  it('are cleared as a build starts', async () => {
    const settings = JSON.parse(readFileSync(path.join(folder, 'studio/project.json'), 'utf8'))
    writeFileSync(path.join(folder, 'studio/project.json'), JSON.stringify({ ...settings, build: { ...settings.build, dev: 'true' } }))
    report(readFileSync(path.join(FIXTURE, 'expected.json'), 'utf8'))
    await new Builder(project, () => undefined).run('dev')
    expect(existsSync(path.join(folder, FILE))).toBe(false)
  })
})
