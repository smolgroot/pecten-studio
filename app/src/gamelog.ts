// The lines of the Log panel (US-025). In a store of their own, so they stay while the
// panel is closed or another tab is in front.
import type { LogLine } from '@pecten-studio/core'
import { create } from 'zustand'

/** Lines kept: more than anyone scrolls back through, few enough to draw them all. */
export const LOG_KEPT = 1000

/** Which lines the panel shows by how bad they are. */
export type Show = 'all' | 'errors'
const SHOWN: Record<Show, (line: LogLine) => boolean> = {
  all: () => true,
  errors: (line) => line.level === 'error' || line.level === 'fatal',
}

/** The lines with `text` in them, whatever its case, that `show` lets through. */
export function filterLog<T extends LogLine>(lines: T[], { text, show }: { text: string; show: Show }): T[] {
  const wanted = text.toLowerCase()
  return lines.filter((line) => SHOWN[show](line) && line.text.toLowerCase().includes(wanted))
}

interface GameLog {
  /** Oldest first; `id` tells two equal lines apart. */
  lines: (LogLine & { id: number })[]
  add: (lines: LogLine[]) => void
  /** Forgets the lines of frames after this one: the game went back and on from there. */
  dropAfter: (frame: number) => void
  clear: () => void
}

let nextId = 0

export const useGameLog = create<GameLog>((set, get) => ({
  lines: [],
  add: (added) => {
    if (added.length) set({ lines: [...get().lines, ...added.map((line) => ({ ...line, id: nextId++ }))].slice(-LOG_KEPT) })
  },
  dropAfter: (frame) => {
    const { lines } = get()
    // Called before every new frame: nearly always there is nothing to drop.
    if (lines.length && lines.at(-1)!.frame > frame) set({ lines: lines.filter((line) => line.frame <= frame) })
  },
  clear: () => set({ lines: [] }),
}))
