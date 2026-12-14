// The finder (US-137): what it lists, how typed letters match, and in what order.
import { describe, expect, it, vi } from 'vitest'
import type { FinderDocs, FinderItem } from '../src/finder.ts'

vi.stubGlobal('location', { hash: '' })
const { findItems, finderItems, isFindKey, recentItems } = await import('../src/finder.ts')

const docs = {
  project: { entityTypes: [{ id: 'sentry-bot', name: 'Sentry bot' }] },
  audio: {
    tracks: [{ id: 'theme', name: 'Cavern theme', file: 'assets/audio/song1.mid' }],
    sfx: [{ id: 'jump', name: 'Jump', file: 'assets/audio/hop.wav' }],
  },
  rooms: { 'r-01': { name: 'Crystal Cavern' }, entry: { name: 'Entry' } },
  tilesets: { tiles: { name: 'Cave tiles' } },
  sprites: { hero: { name: 'Hero' } },
} as unknown as FinderDocs
const items = finderItems(docs, [{ path: 'assets/sprites/hero.png' }])
/** Rooms with these names, as the finder lists them. */
const rooms = (...names: string[]): FinderItem[] =>
  finderItems({ rooms: Object.fromEntries(names.map((name, i) => [`${i}`, { name }])), tilesets: {}, sprites: {} } as unknown as FinderDocs, [])
const labels = (query: string, from = items) => findItems(query, from).map((m) => m.item.label)

describe('the key', () => {
  const key = (over: object) => ({ key: 'f', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...over })
  it('is Ctrl+F, and Cmd+F on macOS', () => {
    expect(isFindKey(key({ ctrlKey: true }), false)).toBe(true)
    expect(isFindKey(key({ ctrlKey: true, key: 'F' }), false)).toBe(true)
    expect(isFindKey(key({ metaKey: true }), true)).toBe(true)
  })
  it('is not F alone, another chord, or the Ctrl+F that moves the caret on macOS', () => {
    expect(isFindKey(key({}), false)).toBe(false)
    expect(isFindKey(key({ ctrlKey: true, shiftKey: true }), false)).toBe(false)
    expect(isFindKey(key({ ctrlKey: true, altKey: true }), false)).toBe(false)
    expect(isFindKey(key({ ctrlKey: true }), true)).toBe(false)
  })
})

describe('what is found', () => {
  it('is every kind of item, each with its kind in words', () => {
    const kinds = Object.fromEntries(items.map((i) => [i.label, i.kindLabel]))
    expect(kinds).toMatchObject({
      'Crystal Cavern': 'Room', 'Cave tiles': 'Tileset', Hero: 'Sprite', 'Sentry bot': 'Entity type',
      'Cavern theme': 'Music track', Jump: 'Sound effect', 'hero.png': 'File',
      World: 'Page', 'Project settings': 'Page', Physics: 'Page', Entities: 'Page', Play: 'Page', Audio: 'Page', Tools: 'Page',
    })
  })
  it('still has the pages and files when the project and audio files have errors', () => {
    const broken = finderItems({ rooms: {}, tilesets: {}, sprites: {} } as unknown as FinderDocs, [{ path: 'a.png' }])
    expect(broken.map((i) => i.label)).toEqual(expect.arrayContaining(['World', 'a.png']))
  })
})

describe('matching', () => {
  it('takes letters in order, with gaps, in any case', () => {
    for (const query of ['crys', 'cvrn', 'CRYSTAL', 'crystal cav']) expect(labels(query)).toContain('Crystal Cavern')
    expect(labels('nrvc')).toEqual([])
  })
  it('says which letters matched, preferring a run', () => {
    const [match] = findItems('cav', rooms('Crystal Cavern'))
    expect(match).toMatchObject({ on: 'label', positions: [8, 9, 10] })
  })
  it('puts the start of the name first, then the start of a word, then the rest', () => {
    expect(labels('cav', rooms('Excavation', 'Crystal Cavern', 'Cavern with a long name', 'Cold arid valley'))).toEqual([
      'Cavern with a long name', 'Crystal Cavern', 'Cold arid valley', 'Excavation',
    ])
  })
  it('sees words in camelCase, snake_case and before a number', () => {
    expect(labels('boss', rooms('Embossed', 'bigBoss'))[0]).toBe('bigBoss')
    expect(labels('boss', rooms('Embossed', 'big_boss'))[0]).toBe('big_boss')
    expect(labels('2', rooms('a12', 'room2'))[0]).toBe('room2')
  })
  it('prefers the shorter of two equal names', () => {
    expect(labels('hero', rooms('Hero walking', 'Hero'))).toEqual(['Hero', 'Hero walking'])
  })
  it('finds ids and paths, below any match on a name', () => {
    expect(findItems('r01', items)[0]).toMatchObject({ item: { label: 'Crystal Cavern' }, on: 'r-01', positions: [0, 2, 3] })
    expect(findItems('wav', items)[0]).toMatchObject({ item: { label: 'Jump' }, on: 'assets/audio/hop.wav' })
    expect(labels('sprites/he')).toEqual(['hero.png'])
    const found = findItems('s', items).map((m) => m.on === 'label')
    expect(found).toContain(false)
    expect(found.lastIndexOf(true)).toBeLessThan(found.indexOf(false))
  })
})

describe('the recent list', () => {
  it('is newest first, without the open item or items that are gone', () => {
    expect(recentItems(['room:entry', 'sfx:jump', 'room:deleted', 'sprite:hero'], items, 'room:entry').map((i) => i.label)).toEqual(['Jump', 'Hero'])
  })
})

it('ranks 5,000 items in under 16 ms', () => {
  const many = finderItems(
    { rooms: Object.fromEntries(Array.from({ length: 2500 }, (_, i) => [`room-${i}`, { name: `Crystal cavern ${i}` }])), tilesets: {}, sprites: {} } as unknown as FinderDocs,
    Array.from({ length: 2500 }, (_, i) => ({ path: `assets/sprites/enemies/crystal/sentry-bot-${i}.png` })),
  )
  expect(many.length).toBeGreaterThanOrEqual(5000)
  for (const query of ['c', 'cr', 'crystal', 'sentrybot', 'asseenbot99']) {
    const times = Array.from({ length: 9 }, () => {
      const start = performance.now()
      findItems(query, many)
      return performance.now() - start
    }).sort((a, b) => a - b)
    expect(times[4], query).toBeLessThan(16)
  }
})
