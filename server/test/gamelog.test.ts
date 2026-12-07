// `run_rom` returns what the game printed (US-025), on the sample's dev ROM.
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readDebugMap } from '@pecten-studio/core'
import { describe, expect, it } from 'vitest'
import { Builder } from '../src/build.ts'
import { LOG_SHOWN, describeLog } from '../src/emulator.ts'
import { ProjectFolder } from '../src/project.ts'
import { TOOLS } from '../src/tools.ts'

const REPO = fileURLToPath(new URL('../..', import.meta.url))
const SAMPLE = path.join(REPO, 'sample')
const ROM = path.join(SAMPLE, 'dist/sample-dev.gba')
const ready = existsSync(ROM) && existsSync(path.join(REPO, 'app/public/wasm/pecten.js')) && !!readDebugMap(new Uint8Array(readFileSync(ROM)))

describe('the log run_rom returns', () => {
  it.skipIf(!ready)('has the lines the game printed, with their frames', async () => {
    const project = new ProjectFolder(SAMPLE)
    const tool = TOOLS.find((t) => t.name === 'run_rom')!
    const result = await tool.run({ mode: 'dev', steps: [{ frames: 30, keys: [] }, { frames: 30, keys: [] }] } as never, { project, builder: new Builder(project, () => undefined) })
    // One line, once, though the run had two steps.
    expect(result.text.match(/start in room/g)).toHaveLength(1)
    expect(result.text).toMatch(/Game log[^\n]*:\nframe \d+: start in room 0/)
  })

  it('names the level of a line that is not an ordinary one', () => {
    expect(describeLog([{ frame: 7, level: 'error', text: 'save failed' }])).toContain('\nframe 7 [error]: save failed')
  })

  it('indents the rest of a message of several lines under its first', () => {
    expect(describeLog([{ frame: 9, level: 'fatal', text: 'panicked at src/main.rs\nout of sprites' }])).toContain('\nframe 9 [fatal]: panicked at src/main.rs\n  out of sprites')
  })

  it(`keeps the last ${LOG_SHOWN} lines and says how many came before`, () => {
    const text = describeLog(Array.from({ length: LOG_SHOWN + 3 }, (_, i) => ({ frame: i + 1, level: 'info' as const, text: 'tick' })))
    expect(text).toContain('3 earlier lines are left out')
    expect(text).not.toContain('frame 3:')
    expect(text).toContain('\nframe 4: tick')
    expect(text.split('\n')).toHaveLength(LOG_SHOWN + 1)
  })

  it('says how to print when the game printed nothing', () => {
    expect(describeLog([])).toContain('pecten_studio_rt::log!')
  })
})
