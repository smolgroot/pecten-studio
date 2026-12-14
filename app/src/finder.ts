// The finder (US-137): everything in the project that opens by name, and how typed letters
// match it. Kept free of React; the box itself is panels/finder.tsx. See design/US-137.md.
import type { Documents } from '@pecten-studio/core'
import { selectionKey, selectionTitle } from './store.ts'
import type { Selection, SoundRef } from './store.ts'

export type FinderDocs = Pick<Documents, 'project' | 'audio' | 'rooms' | 'tilesets' | 'sprites'>

export interface FinderItem {
  /** As the store's `recent` list names it. */
  key: string
  label: string
  /** What it is, in words. */
  kindLabel: string
  /** What opens: an item, or a row of the Audio page. */
  target: { selection: Selection } | { sound: SoundRef }
  /** The name first, then the id and file path it is also found by. */
  texts: FinderText[]
}

/** A text to match, with what matching needs worked out once. */
interface FinderText {
  text: string
  lower: string
  /** 1 where a word starts. */
  starts: Uint8Array
}

export interface FinderMatch {
  item: FinderItem
  /** The text the letters are in: the name, or else the id or path. */
  on: 'label' | (string & {})
  /** Where each letter typed is in that text. */
  positions: number[]
}

export const isMac = (): boolean => /Mac|iPhone|iPad/.test(navigator.platform)

/** Ctrl+F, or Cmd+F on macOS, where Ctrl+F moves the caret in text fields. */
export function isFindKey(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>, mac: boolean): boolean {
  const held = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
  return held && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'f'
}

const SEPARATOR = /[\s\-_/.()]/

function finderText(text: string): FinderText {
  const lowered = text.toLowerCase()
  const starts = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) {
    const [before, here] = [text[i - 1] ?? ' ', text[i]!]
    if (SEPARATOR.test(here)) continue
    if (SEPARATOR.test(before) || (/\p{Ll}/u.test(before) && /\p{Lu}/u.test(here)) || (/\D/.test(before) && /\d/.test(here))) starts[i] = 1
  }
  // A few capitals lower to two characters, which would shift the places to highlight.
  return { text, lower: lowered.length === text.length ? lowered : text, starts }
}

const PAGES: Selection['kind'][] = ['world', 'project', 'physics', 'play', 'audio', 'tools', 'entities']

/** Everything that opens by name. A document with errors is missing from `docs`, and so from here. */
export function finderItems(docs: FinderDocs, assets: ReadonlyArray<{ path: string }>): FinderItem[] {
  const item = (key: string, label: string, kindLabel: string, target: FinderItem['target'], ...others: string[]): FinderItem =>
    ({ key, label, kindLabel, target, texts: [label, ...others].map(finderText) })
  const opens = (selection: Selection, label: string, kindLabel: string, ...others: string[]) =>
    item(selectionKey(selection), label, kindLabel, { selection }, ...others)
  const sound = (ref: SoundRef, label: string, kindLabel: string, file: string) =>
    item(`${ref.kind}:${ref.id}`, label, kindLabel, { sound: ref }, ref.id, file)
  return [
    ...Object.entries(docs.rooms).map(([id, room]) => opens({ kind: 'room', id }, room.name, 'Room', id)),
    ...Object.entries(docs.tilesets).map(([id, tileset]) => opens({ kind: 'tileset', id }, tileset.name, 'Tileset', id)),
    ...Object.entries(docs.sprites).map(([id, sprite]) => opens({ kind: 'sprite', id }, sprite.name, 'Sprite', id)),
    ...(docs.project?.entityTypes ?? []).map((type) => opens({ kind: 'entities', id: type.id }, type.name, 'Entity type', type.id)),
    ...(docs.audio?.tracks ?? []).map((track) => sound({ kind: 'track', id: track.id }, track.name, 'Music track', track.file)),
    ...(docs.audio?.sfx ?? []).map((sfx) => sound({ kind: 'sfx', id: sfx.id }, sfx.name, 'Sound effect', sfx.file)),
    ...PAGES.map((kind) => opens({ kind }, selectionTitle({ kind }, null), 'Page')),
    ...assets.map(({ path }) => opens({ kind: 'asset', id: path }, path.split('/').pop()!, 'File', path)),
  ]
}

const RUN = 8
const NAME_START = 10
const WORD_START = 7
const GAP = 0.2

// The tables of `match`, kept between calls: new ones for each of thousands of names are
// most of the time a search takes.
let score = new Float64Array(256)
let next = new Float64Array(256)
let from = new Int32Array(4096)

/** Best places for the letters of `query`, in order, or null when they are not all there. */
function match(query: string, { lower, starts }: FinderText): { score: number; positions: number[] } | null {
  // Most names fail here, before any table is made.
  for (let q = 0, at = 0; q < query.length; q++, at++) {
    at = lower.indexOf(query[q]!, at)
    if (at < 0) return null
  }
  const n = lower.length
  // score[j]: the best so far with the current letter at j. from[q * n + j]: where the letter before it was.
  if (score.length < n) {
    score = new Float64Array(n * 2)
    next = new Float64Array(n * 2)
  }
  if (from.length < query.length * n) from = new Int32Array(query.length * n * 2)
  score.fill(-Infinity, 0, n)
  for (let q = 0; q < query.length; q++) {
    const letter = query.charCodeAt(q)
    next.fill(-Infinity, 0, n)
    let best = q === 0 ? 0 : -Infinity
    let bestAt = -1
    for (let j = 0; j < n; j++) {
      if (lower.charCodeAt(j) === letter) {
        const apart = best + (j === 0 ? NAME_START : starts[j] ? WORD_START : 0)
        const run = j > 0 ? score[j - 1]! + RUN : -Infinity
        next[j] = Math.max(apart, run)
        from[q * n + j] = run >= apart ? j - 1 : bestAt
      }
      best -= GAP
      if (score[j]! > best) {
        best = score[j]!
        bestAt = j
      }
    }
    ;[score, next] = [next, score]
  }
  let end = 0
  for (let j = 1; j < n; j++) if (score[j]! > score[end]!) end = j
  const positions = new Array<number>(query.length)
  for (let q = query.length - 1, j = end; q >= 0; j = from[q * n + j]!, q--) positions[q] = j
  return { score: score[end]!, positions }
}

/** 2: the typed text is whole at the start; 1: whole at the start of a word; 0: anything else. */
function wholeness({ lower, starts }: FinderText, positions: number[]): 0 | 1 | 2 {
  for (let i = 1; i < positions.length; i++) {
    for (let j = positions[i - 1]! + 1; j < positions[i]!; j++) if (!SEPARATOR.test(lower[j]!)) return 0
  }
  return positions[0] === 0 ? 2 : starts[positions[0]!] ? 1 : 0
}

/** The items that match, best first. Spaces typed are ignored; nothing typed finds nothing. */
export function findItems(typed: string, items: readonly FinderItem[]): FinderMatch[] {
  const query = typed.toLowerCase().replace(/\s+/g, '')
  if (!query) return []
  const found: (FinderMatch & { onName: boolean; whole: number; score: number })[] = []
  for (const item of items) {
    for (const [i, text] of item.texts.entries()) {
      const hit = match(query, text)
      if (!hit) continue
      found.push({ item, on: i === 0 ? 'label' : text.text, positions: hit.positions, onName: i === 0, whole: wholeness(text, hit.positions), score: hit.score })
      break
    }
  }
  return found.sort((a, b) =>
    Number(b.onName) - Number(a.onName) || b.whole - a.whole || b.score - a.score || a.item.label.length - b.item.label.length
    || (a.item.label < b.item.label ? -1 : a.item.label > b.item.label ? 1 : 0))
}

/** The items opened lately, newest first, without the one open now and those that are gone. */
export function recentItems(recent: readonly string[], items: readonly FinderItem[], openKey: string): FinderItem[] {
  const byKey = new Map(items.map((item) => [item.key, item]))
  return recent.flatMap((key) => (key === openKey ? [] : byKey.get(key) ?? []))
}
