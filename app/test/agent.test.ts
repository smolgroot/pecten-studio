// What a coding agent just did, and how long it stays on screen (US-129).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

let useStudio: typeof import('../src/store.ts').useStudio

beforeAll(async () => {
  // The store reads the page's address when it is made.
  vi.stubGlobal('location', { hash: '#project' })
  ;({ useStudio } = await import('../src/store.ts'))
})
afterAll(() => vi.unstubAllGlobals())
beforeEach(() => {
  vi.useFakeTimers()
  useStudio.setState({ agent: null })
})
afterEach(() => vi.useRealTimers())

const failure = { tool: 'build', summary: 'The build failed', failed: true }
const success = { tool: 'validate', summary: 'No problems', failed: false }
const shown = () => useStudio.getState().agent
const did = (action: typeof failure) => useStudio.getState().agentDid(action)

describe('what a coding agent did', () => {
  it('stays when it failed', () => {
    did(failure)
    vi.advanceTimersByTime(60 * 60 * 1000)
    expect(shown()).toEqual(failure)
  })

  it('goes after a few seconds when it succeeded', () => {
    did(success)
    vi.advanceTimersByTime(7999)
    expect(shown()).toEqual(success)
    vi.advanceTimersByTime(1)
    expect(shown()).toBeNull()
  })

  it('gives way to the next action', () => {
    did(failure)
    did(success)
    expect(shown()).toEqual(success)
    vi.advanceTimersByTime(8000)
    expect(shown()).toBeNull()
  })

  it('is not taken away by an earlier success running out', () => {
    did(success)
    vi.advanceTimersByTime(5000)
    did(failure)
    vi.advanceTimersByTime(60_000)
    expect(shown()).toEqual(failure)
  })

  it('goes when dismissed', () => {
    did(failure)
    useStudio.getState().dismissAgent()
    expect(shown()).toBeNull()
  })
})
