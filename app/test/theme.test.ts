import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { theme } from '../src/theme.ts'

type Rgb = [number, number, number]
const rgb = (colour: string): Rgb => {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(colour)?.[1]
  if (!hex) throw new Error(`not a solid hex colour: ${colour}`)
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as Rgb
}
const luminance = (colour: string): number => {
  const [r, g, b] = rgb(colour).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string): number => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number]
  return (high + 0.05) / (low + 0.05)
}

const { palette } = theme
const { default: page, paper, bar, sunken, field } = palette.background
const surfaces = { page, paper, bar, sunken, field }
const texts = {
  text: palette.text.primary,
  secondary: palette.text.secondary,
  error: palette.error.main,
  warning: palette.warning.main,
  success: palette.success.main,
  accent: palette.primary.main,
}

describe('theme contrast', () => {
  for (const [name, colour] of Object.entries(texts)) {
    it.each(Object.entries(surfaces))(`${name} text is at least 4.5:1 on %s`, (_, surface) => {
      expect(contrast(colour, surface)).toBeGreaterThanOrEqual(4.5)
    })
  }
  it('text on a filled error button is at least 4.5:1, also under the pointer', () => {
    expect(contrast(palette.error.contrastText, palette.error.main)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(palette.error.contrastText, palette.error.dark)).toBeGreaterThanOrEqual(4.5)
  })
  it.each(Object.entries(surfaces))('control edges and the focus colour are at least 3:1 on %s', (_, surface) => {
    expect(contrast(palette.edge, surface)).toBeGreaterThanOrEqual(3)
    expect(contrast(palette.focus, surface)).toBeGreaterThanOrEqual(3)
  })
  it.each(Object.entries(surfaces))('dividers show on %s', (_, surface) => {
    expect(contrast(palette.divider, surface)).toBeGreaterThanOrEqual(1.3)
  })
  it('panel tab titles are at least 4.5:1 on their chips', () => {
    const { tab } = palette
    for (const [text, surface] of [[tab.text, paper], [tab.hidden, page], [tab.hoverText, tab.hover], [tab.activeText, tab.active]] as const) {
      expect(contrast(text, surface)).toBeGreaterThanOrEqual(4.5)
    }
  })
  it('buttons, fields, chips and toggles take the edge colour', () => {
    const overrides = JSON.stringify([
      theme.components?.MuiButton?.styleOverrides?.outlined,
      theme.components?.MuiOutlinedInput?.styleOverrides?.notchedOutline,
      theme.components?.MuiChip?.styleOverrides?.root,
      theme.components?.MuiToggleButton?.styleOverrides?.root,
    ])
    expect(overrides.split(palette.edge)).toHaveLength(5)
  })
})

describe('theme tokens', () => {
  const repo = path.join(import.meta.dirname, '../..')
  const sources = ['app/src', 'desktop/src', 'desktop/shell'].flatMap((dir) =>
    readdirSync(path.join(repo, dir), { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.(tsx?|css|html)$/.test(file) && !file.endsWith('colours.ts'))
      .map((file) => path.join(dir, file)),
  )
  it('writes the theme colours in one place only', () => {
    const tokens = [palette.focus, bar, page, paper, sunken, field, palette.error.main, '#e5484d', '#3a3a3a']
    const written = new RegExp(`(${tokens.join('|')})\\b|'1px solid #|76, ?159, ?254`, 'i')
    const found = sources.flatMap((file) =>
      readFileSync(path.join(repo, file), 'utf8').split('\n').flatMap((line, i) => (written.test(line) ? [`${file}:${i + 1}: ${line.trim()}`] : [])),
    )
    expect(found.filter((line) => !/'1px solid #(fff|000|46a758)/.test(line))).toEqual([])
  })
})
