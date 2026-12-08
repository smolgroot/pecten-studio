// The tab strip in a real browser: layout is the point, so there is no stand-in for it.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { chromium } from 'playwright'
import type { Browser, Locator, Page } from 'playwright'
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
  async function open(width: number, shown: ShellState = state, height = TAB_BAR_HEIGHT): Promise<Page> {
    const page = await browser.newPage({ viewport: { width, height } })
    await page.route('http://shell.test/**', (route) => {
      const file = path.join(out, new URL(route.request().url()).pathname)
      const type = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png' }[path.extname(file)]
      return route.fulfill({ body: readFileSync(file), contentType: type })
    })
    await page.addInitScript((initial: ShellState) => {
      let listener: (next: ShellState) => void = () => {}
      let current = initial
      let focusTabs = () => {}
      const closed: Array<[string, boolean]> = []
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
          close: (root: string, keepFocus?: boolean) => {
            closed.push([root, !!keepFocus])
            const index = current.tabs.findIndex((tab) => tab.root === root)
            const rest = current.tabs.filter((tab) => tab.root !== root)
            current = { ...current, tabs: rest, active: current.active === root ? (rest[Math.min(index, rest.length - 1)]?.root ?? null) : current.active }
            listener(current)
          },
          openFolder: () => {},
          onFocusTabs: (next: () => void) => {
            focusTabs = next
            return () => {}
          },
          resize: () => {},
        },
        closedTabs: closed,
        // What F6 in a project's page does: the main process asks for the active tab.
        pressF6: () => focusTabs(),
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

  const three = { ...state, tabs: tabs.slice(0, 3), active: tabs[1]!.root }
  const focused = (page: Page) => page.evaluate(() => (document.activeElement?.getAttribute('role') === 'tab' ? document.activeElement.textContent : (document.activeElement?.getAttribute('aria-label') ?? '')))
  const closed = (page: Page) => page.evaluate(() => (window as unknown as { closedTabs: unknown[] }).closedTabs)

  it('is one Tab stop, on the active tab, even when tabs are out of sight', async () => {
    for (const shown of [three, { ...state, active: tabs[1]!.root }]) {
      const page = await open(720, shown)
      await settled(page)
      await page.keyboard.press('Tab')
      expect(await focused(page)).toBe(names[1])
      await page.keyboard.press('Tab')
      expect(await focused(page)).toBe('Open folder')
      await page.keyboard.press('Shift+Tab')
      expect(await focused(page)).toBe(names[1])
      await page.keyboard.press('Shift+Tab')
      expect(await focused(page)).toBe('')
      await page.close()
    }
  })

  it('moves with Left, Right, Home and End without opening, and opens with Enter or Space', async () => {
    const page = await open(720)
    await page.keyboard.press('Tab')
    for (const [key, name] of [['ArrowRight', names[1]], ['End', names.at(-1)], ['ArrowRight', names[0]], ['ArrowLeft', names.at(-1)], ['Home', names[0]], ['End', names.at(-1)]] as const) {
      await page.keyboard.press(key)
      expect(await focused(page)).toBe(name)
      await expect.poll(() => inView(page, name!)).toBe(true)
    }
    expect(await selected(page)).toBe(names[0])
    await page.keyboard.press('Enter')
    expect(await selected(page)).toBe(names.at(-1))
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Space')
    expect(await selected(page)).toBe(names.at(-2))
    await page.close()
  })

  it('closes with Delete and stays in the strip, on the neighbouring tab', async () => {
    const page = await open(900, three)
    await page.keyboard.press('Tab')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Delete')
    await expect.poll(() => focused(page)).toBe(names[1])
    await page.keyboard.press('Delete')
    await expect.poll(() => focused(page)).toBe(names[0])
    expect(await closed(page)).toEqual([[tabs[2]!.root, true], [tabs[1]!.root, true]])
    await page.close()
  })

  it('keeps the close sign for the mouse, with no role and no Tab stop', async () => {
    const page = await open(900, three)
    const tab = page.getByRole('tab', { name: names[2] })
    expect(await tab.locator('button, [role], [tabindex]').evaluateAll((all) => all.filter((el) => !el.closest('[aria-hidden="true"]') || el.getAttribute('role') === 'button' || el.hasAttribute('tabindex')).length)).toBe(0)
    await tab.getByTitle(`Close ${names[2]}`).click()
    expect(await closed(page)).toEqual([[tabs[2]!.root, false]])
    expect(await selected(page)).toBe(names[1])
    await page.close()
  })

  it('takes the focus to the active tab when the page asks, with a ring', async () => {
    const page = await open(720)
    await page.getByRole('button', { name: 'Open folder' }).click()
    await page.evaluate(() => (window as unknown as { pressF6: () => void }).pressF6())
    expect(await focused(page)).toBe(names[0])
    expect(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle)).toBe('solid')
    await page.close()
  })

  const withPage = (change: Partial<typeof page_> | Record<string, unknown>, shown: ShellState = state) => ({ ...shown, tabs: shown.tabs.map((tab) => ({ ...tab, page: { ...page_, ...change } })) }) as ShellState
  const buildable = { ...page_.rom, action: 'build' as const }
  const onScreen = async (page: Page, target: Locator) => {
    const box = (await target.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width)
    expect(box.y + box.height).toBeLessThanOrEqual(await page.locator('header').evaluate((bar) => bar.getBoundingClientRect().bottom))
  }

  // 360 CSS px is the smallest window at 200 % zoom.
  for (const width of [720, 360]) {
    for (const saveError of [null, 'The disk is full. Free some space, then save again.']) {
      it(`keeps every tab reachable and Build on screen at ${width} px${saveError ? ' with a save error' : ''}`, async () => {
        const page = await open(width, withPage({ saveError, rom: buildable }), 300)
        await settled(page)
        expect(await inView(page, names[0]!)).toBe(true)
        expect((await page.getByRole('tablist').boundingBox())!.width).toBeGreaterThanOrEqual(110)
        await onScreen(page, page.getByRole('button', { name: 'Build dev' }))
        await onScreen(page, counts(page))
        if (saveError) {
          const first = page.getByTestId('first-sentence')
          await onScreen(page, first)
          expect(await first.evaluate((text) => text.scrollWidth <= text.clientWidth)).toBe(true)
        }
        for (const name of names) {
          for (let clicks = 0; !(await inView(page, name)) && clicks < names.length; clicks++) {
            await more(page, 'right').click()
            await settled(page)
          }
          await page.getByRole('tab', { name }).click({ position: { x: 20, y: 15 } })
          await expect.poll(() => inView(page, name)).toBe(true)
        }
        await page.close()
      })
    }
  }

  /** Whether the focus ring of the focused control is cut by a box around it. */
  const ringClipped = (page: Page) =>
    page.evaluate(() => {
      const control = document.activeElement!
      const style = getComputedStyle(control)
      if (style.outlineStyle !== 'solid') return 'no ring'
      const reach = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth)
      const box = control.getBoundingClientRect()
      for (let outer = control.parentElement; outer && outer !== document.body; outer = outer.parentElement) {
        const around = getComputedStyle(outer)
        if (around.overflowX === 'visible') continue
        const margin = around.overflowX === 'clip' ? parseFloat(around.overflowClipMargin) || 0 : 0
        const edge = outer.getBoundingClientRect()
        if (box.left - reach < edge.left - margin || box.right + reach > edge.right + margin || box.top - reach < edge.top - margin || box.bottom + reach > edge.bottom + margin) return 'clipped'
      }
      return 'whole'
    })

  it('draws the whole focus ring on every control of the status', async () => {
    const busy = { agent: { tool: 'set_room', summary: 'No such room', failed: true }, offline: 'Reconnecting…', rom: buildable }
    for (const [width, expected] of [[1600, 4], [660, 2], [580, 2]] as const) {
      const page = await open(width, withPage(busy, { ...state, tabs: tabs.slice(0, 2) }), 300)
      await settled(page)
      await page.getByRole('button', { name: 'Open folder' }).focus()
      const rings: string[] = []
      for (;;) {
        await page.keyboard.press('Tab')
        // Past the last control, the focus goes round to the project tabs.
        if (await page.evaluate(() => document.activeElement?.getAttribute('role') === 'tab' || !document.activeElement?.closest('header'))) break
        rings.push(await ringClipped(page))
      }
      expect(rings.length).toBeGreaterThanOrEqual(expected)
      expect(rings).toEqual(rings.map(() => 'whole'))
      await page.close()
    }
  })

  it('opens the offline status in full from the keyboard', async () => {
    const page = await open(1600, withPage({ offline: 'Server unreachable' }, { ...state, tabs: tabs.slice(0, 2) }), 300)
    await page.getByRole('button', { name: 'Server unreachable' }).focus({ timeout: 2000 })
    await page.keyboard.press('Enter')
    expect(await page.getByRole('region', { name: 'Server in full' }).textContent()).toContain('Server unreachable')
    await page.close()
  })

  it('settles at every width, as the status changes rows', async () => {
    for (const count of [1, 2, 8]) {
      const page = await open(900, withPage({ rom: buildable }, { ...state, tabs: tabs.slice(0, count) }), 300)
      for (let width = 900; width >= 240; width -= 30) {
        await page.setViewportSize({ width, height: 300 })
        await settled(page)
        expect(await inView(page, names[0]!)).toBe(true)
      }
      await page.close()
    }
  })
})
