// The focus ring is CSS, so it is checked in a real browser with real key presses.
// Skipped where no browser is installed: pnpm exec playwright install chromium
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import type { Browser, Page } from 'playwright'
import { build } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const PRIMARY = 'rgb(76, 159, 254)'

async function bundle(): Promise<{ js: string; css: string }> {
  const result = await build({
    configFile: false,
    logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"development"' },
    build: { write: false, minify: false, lib: { entry: fileURLToPath(new URL('./focusring.fixture.tsx', import.meta.url)), formats: ['iife'], name: 'fixture' } },
  })
  const output = (Array.isArray(result) ? result : [result as Exclude<typeof result, { close(): unknown }>]).flatMap((r) => ('output' in r ? r.output : []))
  return {
    js: output.map((o) => (o.type === 'chunk' ? o.code : '')).join(''),
    css: output.map((o) => (o.type === 'asset' && o.fileName.endsWith('.css') ? String(o.source) : '')).join(''),
  }
}

/** The ring as drawn on the element that has it. */
const ring = (page: Page, selector: string) =>
  page.$eval(selector, (el) => {
    const style = getComputedStyle(el)
    return { drawn: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0, width: parseFloat(style.outlineWidth), colour: style.outlineColor, offset: parseFloat(style.outlineOffset) }
  })

/** Press Tab until the element has the focus. */
async function tabTo(page: Page, selector: string) {
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab')
    if (await page.$eval(selector, (el) => el === document.activeElement)) return
  }
  throw new Error(`Tab never reached ${selector}`)
}

describe.skipIf(!existsSync(chromium.executablePath()))('focus ring', () => {
  let browser: Browser
  let page: Page
  let files: { js: string; css: string }
  const load = async () => {
    await page.setContent('<!doctype html><div id="root"></div>')
    await page.addStyleTag({ content: files.css })
    await page.addScriptTag({ content: files.js })
    await page.waitForSelector('#text')
  }

  beforeAll(async () => {
    files = await bundle()
    browser = await chromium.launch()
    page = await browser.newPage()
  }, 60_000)
  afterAll(() => browser?.close())

  // Outside the control, except where a neighbour or a scrolling box would cut it off.
  const controls = { button: 1, icon: 1, row: -2, tab: -2, toggle: 1, chip: 1, header: -2, plain: 1, shelltab: -2, check: 1, docktab: -2 }

  it.each(Object.entries(controls))('rings the %s when the keyboard focuses it', async (id, offset) => {
    await load()
    expect((await ring(page, `#${id}`)).drawn).toBe(false)
    await tabTo(page, `#${id}`)
    expect(await ring(page, `#${id}`)).toEqual({ drawn: true, width: 2, colour: PRIMARY, offset })
  })

  it('rings a slider on its thumb', async () => {
    await load()
    await tabTo(page, 'input[type=range]')
    expect(await ring(page, '.MuiSlider-thumb')).toMatchObject({ drawn: true, width: 2, colour: PRIMARY })
  })

  it('rings the chosen row of a focused list', async () => {
    await load()
    await tabTo(page, '#list')
    expect(await ring(page, '#option')).toEqual({ drawn: true, width: 2, colour: PRIMARY, offset: -2 })
  })

  it('draws nothing of its own over a dock tab\'s ring', async () => {
    await load()
    await tabTo(page, '#docktab')
    expect(await page.$eval('#docktab', (el) => getComputedStyle(el, '::after').outlineStyle)).toBe('none')
  })

  it.each([...Object.keys(controls), 'text'])('shows no ring when the mouse clicks the %s', async (id) => {
    await load()
    await page.click(`#${id}`)
    expect((await ring(page, `#${id}`)).drawn).toBe(false)
  })

  it('has 3:1 contrast against the studio\'s backgrounds', () => {
    const light = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
    }
    // Tab bars, panels, paper, the chosen dock tab and a chosen toggle.
    for (const background of ['#141414', '#1c1c1c', '#262626', '#383838', '#494949']) {
      expect((light('#4c9ffe') + 0.05) / (light(background) + 0.05)).toBeGreaterThanOrEqual(3)
    }
  })
})
