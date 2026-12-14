// What the store keeps for the finder (US-137): the items opened, and the sound to mark.
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const at = { hash: '' }
const write = (_state: unknown, _title: string, url: string) => { at.hash = url }
vi.stubGlobal('location', at)
vi.stubGlobal('history', { pushState: write, replaceState: write })
const { useStudio } = await import('../src/store.ts')
afterAll(() => vi.unstubAllGlobals())
const studio = () => useStudio.getState()

beforeEach(() => {
  at.hash = ''
  useStudio.setState({ selection: { kind: 'world' }, recent: ['world:'], sound: null })
})

describe('the items opened', () => {
  it('are kept newest first, each once', () => {
    studio().select({ kind: 'room', id: 'a' })
    studio().select({ kind: 'sprite', id: 'b' })
    studio().select({ kind: 'room', id: 'a' })
    expect(studio().recent).toEqual(['room:a', 'sprite:b', 'world:'])
  })
  it('count a walk along a list as one', () => {
    studio().select({ kind: 'entities', id: 'a' })
    studio().select({ kind: 'entities', id: 'b' }, { replace: true })
    expect(studio().recent).toEqual(['entities:b', 'world:'])
  })
  it('name the sound, not the Audio page, when a sound was opened', () => {
    studio().showSound({ kind: 'sfx', id: 'jump' })
    studio().showSound({ kind: 'track', id: 'theme' })
    expect(studio().recent).toEqual(['track:theme', 'sfx:jump', 'world:'])
  })
})

describe('showing an item', () => {
  it('asks for it to come to the front even when it is already selected', () => {
    const before = studio().shown
    studio().show({ kind: 'world' })
    expect(studio().shown).toBe(before + 1)
  })
  it('marks a sound on the Audio page until another item opens', () => {
    studio().showSound({ kind: 'sfx', id: 'jump' })
    expect(studio()).toMatchObject({ selection: { kind: 'audio' }, sound: { kind: 'sfx', id: 'jump' } })
    studio().select({ kind: 'room', id: 'a' })
    expect(studio().sound).toBeNull()
  })
})
