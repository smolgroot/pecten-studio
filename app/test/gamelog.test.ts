// The game log (US-025): lines collected by the rewind history, with their frames, and
// the Log panel's store. The sample's dev ROM and the real core show a line arriving.
import { existsSync, readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { beforeEach, describe, expect, it } from 'vitest'
import { LOG_KEPT, filterLog, useGameLog } from '../src/gamelog.ts'
import { RewindHistory } from '../src/rewind.ts'
import type { Rewindable } from '../src/rewind.ts'

const REPO = fileURLToPath(new URL('../..', import.meta.url))
const ROM = path.join(REPO, 'sample/dist/sample-dev.gba')
const CORE = path.join(REPO, 'app/public/wasm/pecten.js')
const ready = existsSync(ROM) && existsSync(CORE)

/** An emulator that prints "tick N" on every frame, N being the frames it has run. */
function chatty(): Rewindable {
  let ran = 0
  let printed: string[] = []
  return {
    step_frame: () => {
      printed.push(`3tick ${++ran}`)
      return new Uint8Array(4)
    },
    set_pressed_keys: () => {},
    save_state: () => Uint8Array.of(ran),
    load_state: (data) => void (ran = data[0]!),
    take_audio_samples: () => new Int16Array(),
    frame: () => new Uint8Array(4),
    set_debug_log_enabled: () => {},
    take_debug_log: () => printed.splice(0),
  }
}

const shown = () => useGameLog.getState().lines.map((line) => `${line.frame} ${line.text}`)
const run = (history: RewindHistory, frames: number) => {
  for (let i = 0; i < frames; i++) history.step(0)
}

beforeEach(() => useGameLog.getState().clear())

describe('the log of a running game', () => {
  it('has each line with the frame it was printed on, from 1', () => {
    run(new RewindHistory(chatty(), useGameLog.getState()), 3)
    expect(shown()).toEqual(['1 tick 1', '2 tick 2', '3 tick 3'])
  })

  it('does not print a replayed frame again', () => {
    const history = new RewindHistory(chatty(), useGameLog.getState())
    run(history, 3)
    history.seek(1)
    history.seek(3)
    expect(shown()).toEqual(['1 tick 1', '2 tick 2', '3 tick 3'])
  })

  it('drops the lines after an earlier frame when the game goes on from it', () => {
    const history = new RewindHistory(chatty(), useGameLog.getState())
    run(history, 4)
    history.seek(2)
    run(history, 1)
    expect(shown()).toEqual(['1 tick 1', '2 tick 2', '3 tick 3'])
  })

  it('keeps counting frames when the rewind history starts again', () => {
    const history = new RewindHistory(chatty(), useGameLog.getState())
    run(history, 2)
    history.restart()
    run(history, 1)
    expect(shown()).toEqual(['1 tick 1', '2 tick 2', '3 tick 3'])
  })

  it.skipIf(!ready)('shows what the sample prints as it starts', async () => {
    const mod = (await import(pathToFileURL(CORE).href)) as { default: (o: { module_or_path: Uint8Array }) => Promise<unknown>; WasmEmulator: new (rom: Uint8Array, intro: boolean) => Rewindable & { free(): void } }
    await mod.default({ module_or_path: await readFile(CORE.replace(/\.js$/, '_bg.wasm')) })
    const core = new mod.WasmEmulator(readFileSync(ROM), false)
    run(new RewindHistory(core, useGameLog.getState()), 60)
    const lines = useGameLog.getState().lines
    expect(lines.map((line) => [line.level, line.text])).toEqual([['info', 'start in room 0']])
    expect(lines[0]!.frame).toBeGreaterThan(0)
    expect(lines[0]!.frame).toBeLessThanOrEqual(60)
    core.free()
  })
})

describe('the Log panel', () => {
  const line = (frame: number, level: 'info' | 'warning' | 'error' | 'fatal', text: string) => ({ frame, level, text })
  const lines = [line(1, 'info', 'start in room 0'), line(2, 'warning', 'low health'), line(3, 'error', 'Save failed'), line(4, 'fatal', 'panicked at src/main.rs')]
  const texts = (query: Parameters<typeof filterLog>[1]) => filterLog(lines, query).map((l) => l.frame)

  it('filters by text, whatever its case', () => {
    expect(texts({ text: 'ROOM', show: 'all' })).toEqual([1])
    expect(texts({ text: 'save', show: 'all' })).toEqual([3])
    expect(texts({ text: '', show: 'all' })).toEqual([1, 2, 3, 4])
  })

  it('filters by how bad a line is', () => {
    expect(texts({ text: '', show: 'errors' })).toEqual([3, 4])
    expect(texts({ text: 'health', show: 'errors' })).toEqual([])
  })

  it('clears', () => {
    useGameLog.getState().add(lines)
    useGameLog.getState().clear()
    expect(shown()).toEqual([])
  })

  it(`keeps the last ${LOG_KEPT} lines`, () => {
    useGameLog.getState().add(Array.from({ length: LOG_KEPT + 5 }, (_, i) => line(i, 'info', `n${i}`)))
    expect(useGameLog.getState().lines).toHaveLength(LOG_KEPT)
    expect(useGameLog.getState().lines[0]!.text).toBe('n5')
  })
})
