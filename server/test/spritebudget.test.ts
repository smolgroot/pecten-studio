// The sprite budget from the sheets on disk: their sizes go with the project, and a
// room over a limit is warned about.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Room, Sprite, newProject, roomSpriteBudget } from '@pecten-studio/core'
import { PNG } from 'pngjs'
import { afterEach, describe, expect, it } from 'vitest'
import { ProjectFolder } from '../src/project.ts'

describe('sprite budget of a loaded project', () => {
  let folder: string | undefined
  afterEach(() => folder && rmSync(folder, { recursive: true, force: true }))

  it('counts each sheet from its PNG, and follows the file when it changes', async () => {
    folder = mkdtempSync(path.join(tmpdir(), 'pecten-sprites-'))
    const project = new ProjectFolder(folder)
    await project.init('Test')
    for (const dir of ['assets', 'studio/sprites', 'studio/rooms']) mkdirSync(path.join(folder, dir), { recursive: true })
    const write = (file: string, doc: object) => writeFileSync(path.join(folder!, file), JSON.stringify(doc))
    const sheet = (width: number) => writeFileSync(path.join(folder!, 'assets/foe.png'), PNG.sync.write(new PNG({ width, height: 32 })))

    const bundle = await project.load()
    write('studio/project.json', { ...bundle.docs.project, entityTypes: [{ id: 'foe', name: 'Foe', colour: '#ff0000', sprite: 'foe' }] })
    write('studio/sprites/foe.json', { version: 1, name: 'Foe', image: 'assets/foe.png', frame: { width: 32, height: 32 }, anchor: { x: 16, y: 32 } })
    write('studio/rooms/r.json', { version: 1, name: 'R', width: 1, height: 1, tileset: 't', layers: [{ name: 'L', data: [600, 0] }], entities: [{ type: 'foe', x: 0, y: 0 }] })

    const budget = async () => {
      const loaded = await project.load()
      return { ...roomSpriteBudget(loaded.docs, 'r', loaded.sheets)!, warnings: loaded.problems.filter((p) => p.message.startsWith('its entities')).length }
    }
    sheet(64)
    expect(await budget()).toMatchObject({ objects: 1, tiles: 2 * 16, warnings: 0 })
    // 65 frames of 16 tiles are over the 1024.
    sheet(65 * 32)
    expect(await budget()).toMatchObject({ tiles: 1040, warnings: 1 })
  })
})

describe('a sheet\'s tiles', () => {
  it('are counted as the build cuts them', () => {
    const { cases } = JSON.parse(readFileSync(new URL('../../codegen/fixture/sprite-tiles.json', import.meta.url), 'utf8'))
    const type = { id: 'walker', name: 'Walker', colour: '#000000', sprite: 'walker', props: [], behaviours: [] }
    const room = Room.parse({ version: 1, name: 'R', width: 1, height: 1, tileset: 't', layers: [{ name: 'L', data: [600, 0] }], entities: [{ type: 'walker', x: 0, y: 0 }] })
    for (const { sheet: [width, height], frame: [w, h], tiles } of cases) {
      const sprite = Sprite.parse({ version: 1, name: 'Walker', image: 'assets/walker.png', frame: { width: w, height: h }, anchor: { x: 0, y: 0 } })
      const docs = { project: { ...newProject('T').project!, entityTypes: [type] }, tilesets: {}, sprites: { walker: sprite }, rooms: { r: room } }
      expect(roomSpriteBudget(docs, 'r', { 'assets/walker.png': { width, height } })!.tiles, `${width}x${height} in ${w}x${h}`).toBe(tiles)
    }
  })
})
