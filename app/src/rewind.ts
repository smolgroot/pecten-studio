// Pause, step and rewind for the Play panel (US-023). A save state every
// STATE_EVERY frames and the buttons of every frame: going back loads the last state
// at or before the frame and runs the frames after it with the buttons they had.
//
// It is the one place that runs the game's frames, so it also collects what the game
// prints (US-025): once for each frame that happens, none for a replay.
import { takeLog } from '@pecten-studio/core'
import type { LogLine, Loggable } from '@pecten-studio/core'

/** What the history needs from the emulator. */
export interface Rewindable extends Loggable {
  step_frame(): Uint8Array
  set_pressed_keys(keys: number): void
  save_state(): Uint8Array
  load_state(data: Uint8Array): void
  take_audio_samples(): Int16Array
  /** The picture last drawn, which a loaded state brings back. */
  frame(): Uint8Array
}

/** Where the history puts what the game prints. */
export interface LogSink {
  add(lines: LogLine[]): void
  /** Forgets the lines of frames after this one. */
  dropAfter(frame: number): void
}

/** Frames between save states: half a second at the console's rate. */
export const STATE_EVERY = 30
/** States kept: 12 seconds, about 14 MB on the sample. */
export const STATES_KEPT = 25

export class RewindHistory {
  /** Frames run since the history began; the frame on screen is `frame`. */
  frame = 0
  /** First frame that can still be reached. */
  private first = 0
  /** Save states, oldest first, each taken before running frame `at`. */
  private states: { at: number; data: Uint8Array }[] = []
  /** Buttons held on each frame, from `first`. */
  private keys: number[] = []

  /** Frames run before the history last began: with `frame`, the frames since power-on. */
  private framesBefore = 0

  private readonly core: Rewindable
  private readonly log: LogSink | undefined

  constructor(core: Rewindable, log?: LogSink) {
    this.core = core
    this.log = log
    if (log) core.set_debug_log_enabled?.(true)
    this.restart()
  }

  /** Forgets everything: the game changed in a way the buttons do not replay. */
  restart(): void {
    this.framesBefore += this.frame
    this.frame = 0
    this.first = 0
    this.keys = []
    this.states = [{ at: 0, data: this.core.save_state() }]
  }

  /** The newest frame kept, which a seek can come forward to again. */
  get newest(): number {
    return this.first + this.keys.length
  }

  /** The oldest frame that can be gone back to. */
  get oldest(): number {
    return this.first
  }

  /** Runs one frame with these buttons, keeping what is needed to come back to it. */
  step(keys: number): Uint8Array {
    // After a seek the game goes on from here: what came after is no longer true.
    while (this.states.length > 1 && this.states.at(-1)!.at > this.frame) this.states.pop()
    if (this.frame % STATE_EVERY === 0 && this.states.at(-1)!.at !== this.frame) {
      this.states.push({ at: this.frame, data: this.core.save_state() })
      if (this.states.length > STATES_KEPT) {
        this.states.shift()
        const first = this.states[0]!.at
        this.keys.splice(0, first - this.first)
        this.first = first
      }
    }
    this.keys.length = this.frame - this.first
    this.keys.push(keys)
    this.log?.dropAfter(this.framesBefore + this.frame)
    this.core.set_pressed_keys(keys)
    this.frame++
    const pixels = this.core.step_frame()
    this.log?.add(takeLog(this.core, this.framesBefore + this.frame))
    return pixels
  }

  /**
   * Puts the game at the end of frame `target` (so `frame` becomes `target`) and returns
   * its picture. Frames after it stay until a new step drops them.
   */
  seek(target: number): Uint8Array | { problem: string } {
    if (target < this.first || target > this.first + this.keys.length) {
      const seconds = (this.keys.length / 59.73).toFixed(1)
      return { problem: `frame ${target} is not kept: the history holds frames ${this.first} to ${this.first + this.keys.length}, the last ${seconds} seconds` }
    }
    let state = this.states[0]!
    for (const s of this.states) if (s.at <= target) state = s
    this.core.load_state(state.data)
    let pixels: Uint8Array | null = null
    for (let f = state.at; f < target; f++) {
      this.core.set_pressed_keys(this.keys[f - this.first]!)
      pixels = this.core.step_frame()
    }
    this.core.take_audio_samples()
    // Printed again by the replay: the log has these lines already.
    this.core.take_debug_log?.()
    this.frame = target
    return pixels ?? this.core.frame()
  }
}

/** What a Play panel shortcut does. */
export type Shortcut = 'pause' | 'step' | 'back'

/** The Play panel's own keys, none of them a key the game uses. */
export function shortcutFor(event: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): Shortcut | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null
  switch (event.key) {
    case 'p':
    case 'P':
      return 'pause'
    case '.':
      return 'step'
    case ',':
      return 'back'
  }
  return null
}

/** "−4.5 s", or "−3 frames" under a second, for a frame before the newest. */
export function secondsBack(frame: number, newest: number): string {
  const n = newest - frame
  if (n <= 0) return 'now'
  // Under a second, frames: stepping back shows each one.
  if (n < 60) return `−${n} frame${n === 1 ? '' : 's'}`
  return `−${(n / 59.73).toFixed(1)} s`
}
