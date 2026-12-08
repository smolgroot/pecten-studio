// The Audio page's sizes arrive with the project, and follow the files as they change.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { audioSizeKey, audioTotal, newProject } from '@pecten-studio/core'
import { afterEach, describe, expect, it } from 'vitest'
import { ProjectFolder } from '../src/project.ts'

const roots: string[] = []
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))

/** A mono 8-bit WAV of `frames` samples. */
function wav(frames: number): Buffer {
  const data = Buffer.alloc(44 + frames)
  data.write('RIFF', 0)
  data.writeUInt32LE(36 + frames, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  for (const [at, value] of [[20, 1], [22, 1], [32, 1], [34, 8]] as const) data.writeUInt16LE(value, at)
  data.writeUInt32LE(10512, 24)
  data.writeUInt32LE(10512, 28)
  data.write('data', 36)
  data.writeUInt32LE(frames, 40)
  return data
}

describe('audio sizes with the project', () => {
  it('gives one per item and a total, and counts a changed file again', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'pecten-audio-'))
    roots.push(root)
    mkdirSync(path.join(root, 'studio'), { recursive: true })
    mkdirSync(path.join(root, 'assets'))
    const docs = newProject('Sounds')
    docs.audio.sfx = [
      { id: 'coin', name: 'Coin', file: 'assets/coin.wav' },
      { id: 'jump', name: 'Jump', file: 'assets/jump.wav' },
      { id: 'gone', name: 'Gone', file: 'assets/gone.wav' },
    ]
    docs.audio.tracks = [{ id: 'theme', name: 'Theme', file: 'assets/theme.mod', format: 'mod' }]
    for (const [name, doc] of Object.entries(docs)) writeFileSync(path.join(root, 'studio', `${name}.json`), JSON.stringify(doc))
    writeFileSync(path.join(root, 'assets/coin.wav'), wav(1000))
    writeFileSync(path.join(root, 'assets/jump.wav'), wav(500))
    writeFileSync(path.join(root, 'assets/theme.mod'), 'not a module')

    const folder = new ProjectFolder(root)
    const { audioSizes } = await folder.load()
    expect(audioSizes[audioSizeKey(docs.audio.sfx[0]!)]).toEqual({ bytes: 1000 })
    expect(audioSizes[audioSizeKey(docs.audio.sfx[2]!)]).toBeUndefined()
    expect(audioSizes[audioSizeKey(docs.audio.tracks[0]!)]).toEqual({ error: 'cannot be read as a MOD file' })
    expect(audioTotal(docs.audio, audioSizes)).toEqual({ bytes: 1500, unknown: 2 })

    writeFileSync(path.join(root, 'assets/coin.wav'), wav(3000))
    expect(audioTotal(docs.audio, (await folder.load()).audioSizes)).toEqual({ bytes: 3500, unknown: 2 })
  })
})
