// The Build and Patch buttons of the top bar, which the desktop app's tab bar presses too (US-126).
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

let useStudio: typeof import('../src/store.ts').useStudio
const sent: string[] = []

beforeAll(async () => {
  vi.stubGlobal('location', { hash: '#project' })
  vi.stubGlobal('history', { replaceState: () => undefined })
  vi.stubGlobal('fetch', async (url: string, init?: { body?: string }) => {
    sent.push(`${url} ${init?.body}`)
    return { ok: true, json: async () => ({}) }
  })
  ;({ useStudio } = await import('../src/store.ts'))
})
afterAll(() => vi.unstubAllGlobals())

describe('acting on the ROM state', () => {
  it('builds or patches the ROM the state is about', async () => {
    useStudio.setState({ rom: { state: 'needs-build', mode: 'release', rom: 'g.gba', reasons: ['x'] } })
    await useStudio.getState().romAction('build')
    useStudio.setState({ rom: { state: 'can-patch', mode: 'dev', rom: 'g.gba', reasons: [] } })
    const patching = useStudio.getState().romAction('patch')
    expect(useStudio.getState().patching).toBe(true)
    await patching
    expect(useStudio.getState().patching).toBe(false)
    expect(sent).toEqual(['/api/build {"mode":"release"}', '/api/patch {"mode":"dev"}'])
  })
})
