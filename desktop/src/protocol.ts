// What the main process and the shell page say to each other.
export type BuildMarker = 'idle' | 'running' | 'ok' | 'failed'

export interface TabState {
  root: string
  name: string
  status: 'starting' | 'ready' | 'failed' | 'stopped'
  error: string | null
  build: BuildMarker
  port: number | null
  /** What the project page reports for the top bar, once it has loaded. */
  page: PageStatus | null
}
/** One thing a coding agent did through the studio. */
export interface AgentAction {
  tool: string
  summary: string
  failed: boolean
}
/** The project page's top bar status, shown on the tab strip's line instead of in the page. */
export interface PageStatus {
  initialised: boolean
  errors: number
  warnings: number
  saveError: string | null
  /** What a coding agent did; sent only while it should be on screen. */
  agent: AgentAction | null
  /** Why the folder on disk is not being followed, when it is not. */
  offline: string | null
  /** Whether the built ROM matches the project: up to date, patched or needs build. */
  rom: {
    text: string
    detail: string
    tone: 'ok' | 'warning' | 'quiet'
    /** What would bring the ROM up to date, shown as a button. */
    action: RomAction | null
    mode: 'dev' | 'release'
    /** The page is already carrying the action out. */
    busy: boolean
  } | null
}
export type RomAction = 'build' | 'patch'
/** What a project page and the desktop app say to each other, as `window.pectenPage`. */
export interface PageBridge {
  status: (status: PageStatus) => void
  /** Calls the listener when the menu's Close Document (Ctrl+W) is used; returns a function that stops it. */
  onCloseDocument: (listener: () => void) => () => void
  /** Calls the listener when the agent's message is dismissed from the tab bar or the menu; returns a function that stops it. */
  onDismissAgent: (listener: () => void) => () => void
  /** Calls the listener when the tab strip's Build or Patch button is used; returns a function that stops it. */
  onRomAction: (listener: (action: RomAction) => void) => () => void
}
/** The message the main process sends a project page for Close Document. */
export const CLOSE_DOCUMENT = 'close-document'
/** The message the main process sends a project page to dismiss the agent's message. */
export const DISMISS_AGENT = 'dismiss-agent'
/** The message the main process sends a project page for Build or Patch. */
export const ROM_ACTION = 'rom-action'
export interface ShellState {
  tabs: TabState[]
  active: string | null
  recent: Array<{ root: string; exists: boolean }>
  /** Folders of the last session that are no longer there. */
  missing: string[]
}
export interface ShellBridge {
  onState: (listener: (state: ShellState) => void) => void
  openFolder: () => void
  open: (root: string) => void
  activate: (root: string) => void
  /** Closes a project. `keepFocus` leaves the keyboard in the tab bar rather than moving it to a page. */
  close: (root: string, keepFocus?: boolean) => void
  restart: (root: string) => void
  forget: (root: string) => void
  /** Dismisses the agent's message of the project on screen. */
  dismissAgent: () => void
  /** Builds or patches that project's ROM, as its page's own top bar would. */
  romAction: (root: string, action: RomAction) => void
  /** Calls the listener when F6 moves the keyboard to the tab bar; returns a function that stops it. */
  onFocusTabs: (listener: () => void) => () => void
  /** How tall the tab bar and anything open under it are now, so the page can sit below. */
  resize: (height: number) => void
}
/** The message the main process sends the shell page for F6. */
export const FOCUS_TABS = 'focus-tabs'
/** The tab bar's height in the shell page's pixels; on screen it is this times the zoom. */
export const TAB_BAR_HEIGHT = 38
/** The height of the panel that shows a status in full. */
export const DETAIL_HEIGHT = 160
