import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { BaseWindow, WebContentsView } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Projects } from '../src/projects.ts'
import { emptyState, loadState } from '../src/state.ts'
import { stepZoom } from '../src/zoom.ts'

// Stand-ins for the parts of Electron the projects use: views that remember their bounds
// and zoom, and a project server that is ready at once.
const electron = vi.hoisted(() => ({ views: [] as unknown[] }))

class Contents {
  zoom = 1
  private readonly listeners: Record<string, () => void> = {}
  session = { setPermissionRequestHandler: () => {} }
  on(event: string, listener: () => void) { this.listeners[event] = listener }
  /** As Electron does after a load: the zoom set before it may be gone. */
  load() { this.zoom = 1; this.listeners['dom-ready']?.() }
  setZoomFactor(zoom: number) { this.zoom = zoom }
  loadURL() { return Promise.resolve() }
  setWindowOpenHandler() {}
  isDestroyed() { return false }
  send() {}
  focus() {}
}

class View {
  webContents = new Contents()
  bounds = { x: 0, y: 0, width: 0, height: 0 }
  constructor() { electron.views.push(this) }
  setBounds(bounds: View['bounds']) { this.bounds = bounds }
  setBackgroundColor() {}
  setVisible() {}
}

vi.mock('electron', () => ({
  BaseWindow: class {},
  WebContentsView: class { constructor() { return new View() } },
  clipboard: {},
  dialog: {},
  shell: {},
  utilityProcess: {
    fork: () => {
      const child = Object.assign(new EventEmitter(), {
        postMessage: (message: { type: string; port: number }) => {
          if (message.type === 'start') child.emit('message', { type: 'ready', url: `http://127.0.0.1:${message.port}`, port: message.port, name: 'game' })
        },
        kill: () => {},
      })
      queueMicrotask(() => child.emit('spawn'))
      return child
    },
  },
}))

const walk = (step: 1 | -1) => {
  const seen = [1]
  for (let i = 0; i < 20; i++) seen.push(stepZoom(seen.at(-1)!, step))
  return seen
}

describe('zoom steps', () => {
  it('go from 50 % to 300 % and stop there', () => {
    expect(walk(1).at(-1)).toBe(3)
    expect(walk(-1).at(-1)).toBe(0.5)
    expect(walk(1)).toContain(2)
  })
  it('go back the way they came', () => {
    expect(stepZoom(stepZoom(1, 1), -1)).toBe(1)
  })
  it('move on from a value between steps', () => {
    expect(stepZoom(1.3, 1)).toBe(1.5)
    expect(stepZoom(1.3, -1)).toBe(1.25)
  })
})

describe('zooming the app', () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'pecten-zoom-'))
    electron.views.length = 0
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  function app(state = emptyState()) {
    const size: [number, number] = [1000, 700]
    const window = Object.assign(new EventEmitter(), { getContentSize: () => size, setTitle: () => {}, contentView: { addChildView: () => {}, removeChildView: () => {} } })
    const bar = new View()
    const stateFile = path.join(dir, 'projects.json')
    const paths = { host: '', pagePreload: '', appDist: '', crates: '', emulatorCore: '', stateFile }
    const projects = new Projects(window as unknown as BaseWindow, bar as unknown as WebContentsView, paths, state, Promise.resolve({}))
    const open = async (name: string) => {
      const folder = mkdtempSync(path.join(dir, name))
      const before = electron.views.length
      projects.open(folder)
      await vi.waitFor(() => expect(electron.views.length).toBe(before + 1))
      const view = electron.views.at(-1) as View
      view.webContents.load()
      return view
    }
    const resize = (width: number, height: number) => {
      size[0] = width
      size[1] = height
      window.emit('resize')
    }
    return { projects, bar, open, resize, stateFile }
  }

  it('applies to the tab bar and every project, open now or later', async () => {
    const { projects, bar, open } = app()
    const first = await open('a')
    projects.zoomIn()
    projects.zoomIn()
    const second = await open('b')
    expect([bar, first, second].map((view) => view.webContents.zoom)).toEqual([1.25, 1.25, 1.25])
    projects.zoomOut()
    expect([bar, first, second].map((view) => view.webContents.zoom)).toEqual([1.1, 1.1, 1.1])
    projects.actualSize()
    expect([bar, first, second].map((view) => view.webContents.zoom)).toEqual([1, 1, 1])
  })

  it('is remembered for the next start', async () => {
    const before = app()
    before.projects.zoomIn()
    const after = app(loadState(before.stateFile))
    after.bar.webContents.load()
    const page = await after.open('a')
    expect([after.bar.webContents.zoom, page.webContents.zoom]).toEqual([1.1, 1.1])
  })

  it('makes the tab bar taller with it, with the page right below, however the window is sized', async () => {
    const { bar, open, resize } = app({ ...emptyState(), zoom: 2 })
    const page = await open('a')
    resize(1200, 800)
    expect(bar.bounds).toEqual({ x: 0, y: 0, width: 1200, height: 76 })
    expect(page.bounds).toEqual({ x: 0, y: 76, width: 1200, height: 724 })
  })

  it('moves the page as soon as the zoom changes', async () => {
    const { projects, bar, open } = app()
    const page = await open('a')
    projects.zoomOut()
    // 38 px at 90 % is 34.2: rounded up, so the bar's bottom line is not cut off.
    expect([bar.bounds.height, page.bounds.y, page.bounds.height]).toEqual([35, 35, 665])
  })
})
