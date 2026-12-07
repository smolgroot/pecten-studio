// The tab strip in a real browser: layout is the point, so there is no stand-in for it.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { chromium } from 'playwright'
import type { Browser, Page } from 'playwright'
import { build } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TAB_BAR_HEIGHT } from '../src/protocol.ts'
import type { ShellState, TabState } from '../src/protocol.ts'

const names = ['alpha-quest', 'bravo-racer', 'charlie-caves', 'delta-dungeon', 'echo-escape', 'foxtrot-farm', 'golf-garden', 'hotel-heist']
const page_ = { initialised: true, errors: 2, warnings: 3, saveError: null, agent: null, offline: null, rom: { text: 'ROM needs build', detail: 'A room changed', tone: 'warning' as const, action: null, mode: 'dev' as const, busy: false } }
const tabs: TabState[] = names.map((name, i) => ({ root: `/games/${name}`, name, status: 'ready', error: null, build: 'idle', port: 4517 + i, page: page_ }))
const state: ShellState = { tabs, active: tabs[0]!.root, recent: [], missing: [] }

// Browsers are a separate download: `pnpm exec playwright install chromium`.
describe.skipIf(!existsSync(chromium.executablePath()))('the project tab strip', { timeout: 30_000 }, () => {
  let out: string
  let browser: Browser

  beforeAll(async () => {
    out = mkdtempSync(path.join(tmpdir(), 'pecten-shell-'))
    await build({ configFile: path.join(import.meta.dirname, '../vite.config.ts'), logLevel: 'error', build: { outDir: out } })
    browser = await chromium.launch()
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    rmSync(out, { recursive: true, force: true })
  })

  /** The shell page as the app shows it above a project, with the main process stood in for. */
  async function open(width: number, shown: ShellState = state): Promise<Page> {
    const page = await browser.newPage({ viewport: { width, height: TAB_BAR_HEIGHT } })
    await page.route('http://shell.test/**', (route) => {
      const file = path.join(out, new URL(route.request().url()).pathname)
      const type = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png' }[path.extname(file)]
      return route.fulfill({ body: readFileSync(file), contentType: type })
    })
    await page.addInitScript((initial: ShellState) => {
      let listener: (next: ShellState) => void = () => {}
      let current = initial
      const activate = (root: string) => {
        current = { ...current, active: root }
        listener(current)
      }
      Object.assign(window, {
        pecten: {
          onState: (next: typeof listener) => {
            listener = next
            listener(current)
          },
          activate,
          resize: () => {},
        },
        // What Ctrl+Tab does: the main process picks another project and says so.
        showProject: activate,
      })
    }, shown)
    await page.goto('http://shell.test/index.html')
    await page.getByRole('tablist').waitFor()
    return page
  }

  /** Whether the whole tab is inside the strip, where the mouse can reach it. */
  const inView = (page: Page, name: string) =>
    page.getByRole('tab', { name }).evaluate((tab) => {
      const box = tab.getBoundingClientRect()
      const strip = tab.parentElement!.getBoundingClientRect()
      return box.left >= strip.left - 1 && box.right <= strip.right + 1
    })
  const more = (page: Page, side: 'left' | 'right') => page.getByRole('button', { name: new RegExp(`more tabs? to the ${side}`) })
  /** Waits for the page to have drawn what the last action changed. */
  const settled = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
  const selected = (page: Page) => page.getByRole('tab', { selected: true }).textContent()

  it('says how many of eight tabs are out of sight at 720 px, and the mouse reaches every one', async () => {
    const page = await open(720)
    await settled(page)
    const hidden = (await Promise.all(names.map((name) => inView(page, name)))).filter((seen) => !seen).length
    expect(hidden).toBeGreaterThan(0)
    expect(await more(page, 'right').textContent()).toBe(String(hidden))
    expect(await more(page, 'left').isDisabled()).toBe(true)

    for (const name of names) {
      for (let clicks = 0; !(await inView(page, name)) && clicks < names.length; clicks++) {
        await more(page, 'right').click()
        await settled(page)
      }
      await page.getByRole('tab', { name }).click({ position: { x: 20, y: 15 } })
      expect(await selected(page)).toBe(name)
    }
    expect(await more(page, 'right').isDisabled()).toBe(true)
    // And back again.
    for (let clicks = 0; (await more(page, 'left').isEnabled()) && clicks < names.length; clicks++) {
      await more(page, 'left').click()
      await settled(page)
    }
    expect(await inView(page, names[0]!)).toBe(true)
    await page.close()
  })

  it('scrolls with the mouse wheel', async () => {
    const page = await open(720)
    await page.getByRole('tablist').hover()
    await page.mouse.wheel(0, 5000)
    await expect.poll(() => inView(page, names.at(-1)!)).toBe(true)
    await page.close()
  })

  it('keeps the active tab in view, as Ctrl+Tab moves it and when the window narrows', async () => {
    const page = await open(720)
    // Forwards through all of them, round to the first, then back to the last.
    for (const name of [...names, names[0]!, names.at(-1)!]) {
      await page.evaluate((root) => (window as unknown as { showProject: (r: string) => void }).showProject(root), `/games/${name}`)
      await expect.poll(() => inView(page, name)).toBe(true)
    }
    await page.setViewportSize({ width: 1600, height: TAB_BAR_HEIGHT })
    await expect.poll(() => more(page, 'right').count()).toBe(0)
    await page.setViewportSize({ width: 720, height: TAB_BAR_HEIGHT })
    await expect.poll(() => inView(page, names.at(-1)!)).toBe(true)
    await page.close()
  })

  /** The two numbers on screen, beside the one message a screen reader hears. */
  const counts = (page: Page) => page.getByRole('status').filter({ hasText: '2 errors, 3 warnings' }).locator('..')

  it('shrinks the status text to the counts before the tabs give up any room', async () => {
    const two = { ...state, tabs: tabs.slice(0, 2) }
    const widths = (page: Page) => page.getByRole('tab').evaluateAll((all) => all.map((tab) => tab.getBoundingClientRect().width))
    const textRoom = (page: Page) => page.getByText('ROM needs build').evaluate((text) => (text.checkVisibility({ checkVisibilityCSS: true }) ? text.getBoundingClientRect().width : 0))

    const wide = await open(1200, two)
    expect(await textRoom(wide)).toBeGreaterThan(80)
    const natural = await widths(wide)
    expect(await more(wide, 'right').count()).toBe(0)
    await wide.close()

    // Room for the two tabs and the counts, but not for the text as well.
    const narrow = await open(580, two)
    expect(await widths(narrow)).toEqual(natural)
    expect(await textRoom(narrow)).toBe(0)
    expect(await counts(narrow).isVisible()).toBe(true)
    // One sign stands for the text, and can be pressed to read it.
    expect(await narrow.getByRole('button', { name: 'Project status' }).isVisible()).toBe(true)
    await narrow.close()

    const full = await open(720)
    expect(await textRoom(full)).toBe(0)
    const box = (await counts(full).boundingBox())!
    expect(box.x + box.width).toBeLessThanOrEqual(720)
    await full.close()
  })

  it('keeps the first sentence of a save error, and the tabs scroll instead', async () => {
    const failing = { ...state, tabs: tabs.map((tab) => ({ ...tab, page: { ...page_, saveError: 'The disk is full. Free some space.' } })) }
    const page = await open(720, failing)
    await settled(page)
    const first = page.getByTestId('first-sentence')
    expect(await first.textContent()).toBe('Not saved: The disk is full.')
    expect(await first.evaluate((text) => text.scrollWidth <= text.clientWidth)).toBe(true)
    const box = (await first.boundingBox())!
    expect(box.x + box.width).toBeLessThanOrEqual(720)
    expect(await inView(page, names[0]!)).toBe(true)
    await page.close()
  })
})
