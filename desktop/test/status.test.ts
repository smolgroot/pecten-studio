import { describe, expect, it } from 'vitest'
import { allowsRomAction, readPageStatus, splitFirstSentence } from '../src/status.ts'

const status = (rom: object) => readPageStatus({ initialised: true, errors: 0, warnings: 0, rom })!

describe('what the tab strip may ask a page to do', () => {
  it('is what its ROM state offers, and nothing else', () => {
    const page = status({ text: 'Needs build', detail: '', tone: 'warning', action: 'build', mode: 'dev' })
    expect(allowsRomAction(page, 'build')).toBe(true)
    expect(allowsRomAction(page, 'patch')).toBe(false)
    expect(allowsRomAction(page, 'rm -rf')).toBe(false)
    expect(allowsRomAction(null, 'build')).toBe(false)
  })
  it('is nothing while the page is already at it, or when the status is not understood', () => {
    expect(allowsRomAction(status({ action: 'patch', mode: 'dev', busy: true }), 'patch')).toBe(false)
    expect(status({ action: 'format disk', mode: 'x' }).rom).toMatchObject({ action: null, mode: 'dev', busy: false })
  })
})

describe('full texts', () => {
  it('reach the tab strip whole', () => {
    const long = 'a'.repeat(3000)
    const page = readPageStatus({ saveError: long, agent: { tool: 't', summary: long }, rom: { text: long, detail: long } })!
    expect([page.saveError, page.agent?.summary, page.rom?.text, page.rom?.detail]).toEqual([long, long, long, long])
  })
})

describe('the first sentence of a message', () => {
  it('ends at a full stop followed by space, or a line end, not at one in a file name', () => {
    expect(splitFirstSentence('studio/rooms/a.json cannot be written. The disk is full.')).toEqual(['studio/rooms/a.json cannot be written.', 'The disk is full.'])
    expect(splitFirstSentence('2 problems\nroom a: no tileset')).toEqual(['2 problems', 'room a: no tileset'])
    expect(splitFirstSentence('Failed to fetch')).toEqual(['Failed to fetch', ''])
  })
})
