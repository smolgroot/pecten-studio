// Pause, step and rewind (US-023) on the sample's dev ROM and the real core.
import { existsSync, readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { RewindHistory, STATES_KEPT, STATE_EVERY, secondsBack, shortcutFor } from '../src/rewind.ts'
import type { Rewindable } from '../src/rewind.ts'

const REPO = fileURLToPath(new URL('../..', import.meta.url))
const ROM = path.join(REPO, 'sample/dist/sample-dev.gba')
const CORE = path.join(REPO, 'app/public/wasm/pecten.js')
const ready = existsSync(ROM) && existsSync(CORE)

type Core = { default: (o: { module_or_path: Uint8Array }) => Promise<unknown>; WasmEmulator: new (rom: Uint8Array, intro: boolean) => Rewindable & { free(): void } }
let core: Core
beforeAll(async () => {
  if (!ready) return
  core = (await import(pathToFileURL(CORE).href)) as Core
  await core.default({ module_or_path: await readFile(CORE.replace(/\.js$/, '_bg.wasm')) })
})

describe('shortcuts', () => {
  it('maps P, . and , to pause, step and step back', () => {
    const key = (k: string, mods = {}) => shortcutFor({ key: k, ctrlKey: false, metaKey: false, altKey: false, ...mods })
    expect(key('p')).toBe('pause')
    expect(key('P')).toBe('pause')
    expect(key('.')).toBe('step')
    expect(key(',')).toBe('back')
    expect(key('x')).toBeNull()
    expect(key('p', { ctrlKey: true })).toBeNull()
    expect(key('.', { metaKey: true })).toBeNull()
    expect(key(',', { altKey: true })).toBeNull()
  })
  it('labels frames in seconds back', () => {
    expect(secondsBack(100, 100)).toBe('now')
    expect(secondsBack(99, 100)).toBe('−1 frame')
    expect(secondsBack(98, 100)).toBe('−2 frames')
    expect(secondsBack(100 - 269, 100)).toBe('−4.5 s')
  })
})

describe.skipIf(!ready)('rewind on the sample', () => {
  const SECONDS = 15
  const FRAMES = Math.round(SECONDS * 59.73)
  // Buttons that change: walk right, jump now and then, walk left.
  const keysAt = (f: number) => (f % 200 < 120 ? 16 : 32) | (f % 47 < 10 ? 1 : 0)

  function run() {
    const emulator = new core.WasmEmulator(new Uint8Array(readFileSync(ROM)), false)
    const history = new RewindHistory(emulator)
    const pictures: Uint8Array[] = [] // pictures[n] is the screen after n + 1 frames
    for (let f = 0; f < FRAMES; f++) pictures.push(Uint8Array.from(history.step(keysAt(f))))
    return { emulator, history, pictures }
  }

  it('goes back to every frame of the last 10 seconds and gets the same picture', () => {
    const { emulator, history, pictures } = run()
    const back = Math.ceil(10 * 59.73)
    expect(history.oldest).toBeLessThanOrEqual(FRAMES - back)
    for (let n = FRAMES; n >= FRAMES - back; n--) {
      const got = history.seek(n)
      if ('problem' in got) throw new Error(got.problem)
      expect(Buffer.compare(Buffer.from(got), Buffer.from(pictures[n - 1]!)), `frame ${n}`).toBe(0)
    }
    emulator.free()
  }, 120_000)

  it('holds at most the states it says, and refuses older frames', () => {
    const { emulator, history } = run()
    expect((history as unknown as { states: unknown[] }).states.length).toBeLessThanOrEqual(STATES_KEPT)
    expect(history.oldest).toBe(FRAMES - (FRAMES % STATE_EVERY) - (STATES_KEPT - 1) * STATE_EVERY)
    const old = history.seek(history.oldest - 1)
    expect('problem' in old && old.problem).toMatch(/is not kept/)
    expect('problem' in history.seek(FRAMES + 1)).toBe(true)
    emulator.free()
  }, 60_000)

  it('drops the later frames when the game goes on after a seek', () => {
    const { emulator, history } = run()
    const at = FRAMES - 100
    history.seek(at)
    history.step(0)
    expect(history.frame).toBe(at + 1)
    expect('problem' in history.seek(at + 2)).toBe(true)
    // Going on with other buttons, past where states were kept before: going back
    // into the new frames gives the new pictures, not the old ones.
    history.seek(at)
    const fresh: Uint8Array[] = []
    for (let f = 0; f < 80; f++) fresh.push(Uint8Array.from(history.step(32)))
    for (let n = 1; n <= 80; n++) {
      const got = history.seek(at + n)
      if ('problem' in got) throw new Error(got.problem)
      expect(Buffer.compare(Buffer.from(got), Buffer.from(fresh[n - 1]!)), `frame ${at + n}`).toBe(0)
    }
    emulator.free()
  }, 60_000)
})
