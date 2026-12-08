// Back and forward move between opened items (US-132): the open item is the address,
// and the browser's history of addresses is what back and forward walk.
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Selection } from '../src/store.ts'

const at = { hash: '' }
let entries: string[] = []
let index = 0
vi.stubGlobal('location', at)
vi.stubGlobal('history', {
  pushState: (_state: unknown, _title: string, url: string) => {
    entries = [...entries.slice(0, index + 1), url]
    index++
    at.hash = url
  },
  replaceState: (_state: unknown, _title: string, url: string) => {
    entries[index] = url
    at.hash = url
  },
})
const { selectionFromHash, useStudio } = await import('../src/store.ts')
afterAll(() => vi.unstubAllGlobals())

const open = (selection: Selection, options?: { replace?: boolean }) => useStudio.getState().select(selection, options)
const shown = () => useStudio.getState().selection
/** What the browser's button does, and the studio's `hashchange` listener after it. */
const go = (by: -1 | 1) => {
  index += by
  at.hash = entries[index]!
  useStudio.getState().select(selectionFromHash())
}

// The studio as first opened, at an address with no item in it.
beforeEach(() => {
  entries = ['']
  index = 0
  at.hash = ''
  useStudio.setState({ selection: { kind: 'world' } })
})

describe('back and forward', () => {
  it('go from an entity type to the room before it, and to the type again', () => {
    open({ kind: 'room', id: 'entry' })
    open({ kind: 'entities', id: 'sentry-bot' })
    go(-1)
    expect(shown()).toEqual({ kind: 'room', id: 'entry' })
    go(1)
    expect(shown()).toEqual({ kind: 'entities', id: 'sentry-bot' })
  })
  it('go back to where the studio opened without losing the way forward', () => {
    open({ kind: 'room', id: 'entry' })
    go(-1)
    expect(shown()).toEqual({ kind: 'world' })
    go(1)
    expect(shown()).toEqual({ kind: 'room', id: 'entry' })
  })
  it('take one step past items moved through in place', () => {
    open({ kind: 'room', id: 'entry' })
    open({ kind: 'entities', id: 'a' })
    open({ kind: 'entities', id: 'b' }, { replace: true })
    open({ kind: 'entities', id: 'c' }, { replace: true })
    go(-1)
    expect(shown()).toEqual({ kind: 'room', id: 'entry' })
    go(1)
    expect(shown()).toEqual({ kind: 'entities', id: 'c' })
  })
})
