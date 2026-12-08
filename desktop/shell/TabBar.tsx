// The bar at the top: the app's name, the open projects and the active project's status, and the
// panel that shows a status in full.
import AddIcon from '@mui/icons-material/Add'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import CloseIcon from '@mui/icons-material/Close'
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined'
import WarningAmberIcon from '@mui/icons-material/WarningAmber'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import logo from '../../app/public/logo.png'
import { AgentNotice, agentText } from '../../app/src/agentnotice.tsx'
import { colours } from '../../app/src/colours.ts'
import { ProblemCounts, ROM_COLOURS, romActionLabel, TabMarker } from '../../app/src/status.tsx'
import { DETAIL_HEIGHT, TAB_BAR_HEIGHT } from '../src/protocol.ts'
import type { PageStatus, ShellBridge, ShellState, TabState } from '../src/protocol.ts'
import { splitFirstSentence } from '../src/status.ts'

const pecten = (window as unknown as { pecten: ShellBridge }).pecten

/** A status in full, as it was when it was opened. */
export interface Detail {
  root: string
  title: string
  text: string
  opener: HTMLElement
}
type Open = (title: string, text: string, opener: HTMLElement) => void

function ProjectTab({ tab, active, stop, onFocus, onDelete }: { tab: TabState; active: boolean; stop: boolean; onFocus: () => void; onDelete: () => void }) {
  return (
    <Tooltip title={tab.root} enterDelay={700}>
      <Box
        role="tab"
        tabIndex={stop ? 0 : -1}
        aria-selected={active}
        aria-keyshortcuts="Delete"
        onFocus={onFocus}
        onClick={() => pecten.activate(tab.root)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') pecten.activate(tab.root)
          else if (event.key === 'Delete') onDelete()
        }}
        // A middle click closes; it must not start the browser's scrolling instead.
        onMouseDown={(event) => {
          if (event.button === 1) event.preventDefault()
        }}
        onAuxClick={(event) => {
          if (event.button === 1) pecten.close(tab.root)
        }}
        sx={{
          minWidth: TAB_MIN, maxWidth: 220, flex: '0 1 auto', display: 'flex', alignItems: 'center', gap: 1, pl: 2, pr: 1, cursor: 'default', userSelect: 'none',
          bgcolor: active ? 'background.default' : 'transparent', color: active ? 'text.primary' : 'text.secondary',
          borderRight: 1, borderColor: 'divider', boxShadow: active ? `inset 0 2px 0 ${colours.focus}` : 'none',
          '&:hover': { color: 'text.primary' },
        }}
      >
        <TabMarker status={tab.status} error={tab.error} build={tab.build} />
        <Typography noWrap color="inherit" sx={{ flex: 1, minWidth: 0 }}>{tab.name}</Typography>
        {/* For the mouse only: a tab holds no other controls, and the keyboard has Delete. */}
        <Box
          component="span"
          aria-hidden
          title={`Close ${tab.name}`}
          onClick={(event) => {
            event.stopPropagation()
            pecten.close(tab.root)
          }}
          sx={{ display: 'flex', flexShrink: 0, p: 0.75, borderRadius: 1, '&:hover': { bgcolor: 'action.hover' } }}
        >
          <CloseIcon />
        </Box>
      </Box>
    </Tooltip>
  )
}

/** A status cut to fit the bar; pressing it shows it in full. */
function StatusText({ title, full, colour, onOpen, children }: { title: string; full: string; colour: string; onOpen: Open; children: ReactNode }) {
  return (
    <ButtonBase
      title={full}
      onClick={(event) => onOpen(title, full, event.currentTarget)}
      sx={{ minWidth: 0, maxWidth: '100%', borderRadius: 1, px: 0.5, color: colour }}
    >
      <Typography variant="body2" color="inherit" noWrap>{children}</Typography>
    </ButtonBase>
  )
}

/** A row of the bar, inside its bottom line. */
const ROW_HEIGHT = TAB_BAR_HEIGHT - 1
/** How far outside a control its focus ring is drawn. */
const FOCUS_RING = '3px'
/** The narrowest tab, and the width of each button that says more are out of sight. */
const TAB_MIN = 110
const MORE_WIDTH = 36

/** Under this width the status text says nothing useful, so one sign stands for it. */
const NO_TEXT = '@container (max-width: 80px)'
const GIVES_WAY = { display: 'flex', flex: '0 1 auto', minWidth: 32 } as const

/**
 * What the active project's page would show in its own top bar. It takes only the room the tabs
 * leave: the text's container adds nothing to its width, so the text goes first. A "Not saved"
 * message keeps its first sentence, and the tabs scroll instead. When even that does not fit beside
 * one tab, the status moves to a row of its own, and wraps there if it must.
 */
function PageStatusBar({ root, page, onOpen }: { root: string; page: PageStatus; onOpen: Open }) {
  const [first, rest] = splitFirstSentence(page.saveError ?? '')
  const rom = page.rom
  const agent = page.agent
  const full = [agent && agentText(agent), rom && `${rom.text}\n${rom.detail}`, page.offline].filter(Boolean).join('\n\n')
  const warns = !!page.offline || !!agent?.failed
  return (
    <Box sx={{ flex: '1 1 max-content', minHeight: ROW_HEIGHT, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', columnGap: 1, px: 2 }}>
      <Box sx={{ flex: '1 1 0', minWidth: full ? (agent?.failed ? 56 : 24) : 0, containerType: 'inline-size', overflow: 'clip', overflowClipMargin: FOCUS_RING }}>
        {full && (
          <Box sx={{ display: 'none', justifyContent: 'flex-end', alignItems: 'center', [NO_TEXT]: { display: 'flex' } }}>
            <ButtonBase aria-label="Project status" title={full} onClick={(event) => onOpen('Status', full, event.currentTarget)} sx={{ borderRadius: 1, color: warns ? 'warning.main' : 'text.secondary' }}>
              {warns ? <WarningAmberIcon /> : <InfoOutlinedIcon />}
            </ButtonBase>
            {agent?.failed && (
              <IconButton aria-label="Dismiss agent message" title="Dismiss" onClick={() => pecten.dismissAgent()}><CloseIcon /></IconButton>
            )}
          </Box>
        )}
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 1, [NO_TEXT]: { display: 'none' } }}>
          {agent && <AgentNotice agent={agent} onDismiss={() => pecten.dismissAgent()} onOpen={(text, opener) => onOpen('Agent', text, opener)} sx={GIVES_WAY} />}
          {rom && (
            <Box role="status" sx={GIVES_WAY}>
              <StatusText title="ROM" full={`${rom.text}\n${rom.detail}`} colour={ROM_COLOURS[rom.tone]} onOpen={onOpen}>
                {rom.text}
              </StatusText>
            </Box>
          )}
          {page.offline && (
            <Box role="status" sx={GIVES_WAY}>
              <StatusText title="Server" full={page.offline} colour="warning.main" onOpen={onOpen}>{page.offline}</StatusText>
            </Box>
          )}
        </Box>
      </Box>
      {page.saveError && (
        // It counts as 220 px when the row is laid out, and grows into the room of the other items first.
        <Box role="alert" sx={{ display: 'flex', flex: '1000 1 auto', width: 220, minWidth: 'min(220px, 100%)', maxWidth: 'max-content' }}>
          <ButtonBase
            title={page.saveError}
            onClick={(event) => onOpen('Not saved', page.saveError!, event.currentTarget)}
            sx={{ minWidth: 0, borderRadius: 1, px: 0.5, color: 'error.main', textAlign: 'left' }}
          >
            {/* The first sentence wraps, and the bar grows if it must, rather than being cut. */}
            <Typography variant="body2" color="inherit" data-testid="first-sentence" sx={{ flex: '0 1 auto', lineHeight: 1.2, overflowWrap: 'anywhere' }}>
              Not saved: {first}
            </Typography>
            {rest && <Typography variant="body2" color="inherit" noWrap sx={{ flex: '0 1000 auto', minWidth: 0, ml: 0.5 }}>{rest}</Typography>}
          </ButtonBase>
        </Box>
      )}
      {rom?.action && (
        <Button size="small" variant="outlined" disabled={rom.busy} onClick={() => pecten.romAction(root, rom.action!)} sx={{ flexShrink: 0, whiteSpace: 'nowrap', py: 0.25 }}>
          {romActionLabel(rom.action, rom.mode)}
        </Button>
      )}
      {page.initialised && (
        <Box sx={{ display: 'flex', flexShrink: 0 }}>
          <ProblemCounts errors={page.errors} warnings={page.warnings} />
        </Box>
      )}
    </Box>
  )
}

/** A status in full, under the tab bar until it is closed. */
export function DetailPanel({ detail, onClose }: { detail: Detail; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => close.current?.focus(), [detail])
  return (
    <Box
      role="region"
      aria-label={`${detail.title} in full`}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose()
      }}
      sx={{ height: DETAIL_HEIGHT, flexShrink: 0, boxSizing: 'border-box', display: 'flex', alignItems: 'flex-start', gap: 2, p: 2, bgcolor: 'background.paper', borderBottom: 1, borderColor: 'divider' }}
    >
      <Box tabIndex={0} sx={{ flex: 1, minWidth: 0, height: '100%', overflow: 'auto' }}>
        <Typography variant="body2" sx={{ fontWeight: 700 }}>{detail.title}</Typography>
        <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', userSelect: 'text' }}>{detail.text}</Typography>
      </Box>
      <IconButton ref={close} aria-label="Close" onClick={onClose}><CloseIcon /></IconButton>
    </Box>
  )
}

/** The tabs of one side that are not wholly in sight, nearest first. */
function outOfSight(list: HTMLElement, side: 'left' | 'right'): Element[] {
  const view = list.getBoundingClientRect()
  const tabs = [...list.children]
  return side === 'left'
    ? tabs.filter((tab) => tab.getBoundingClientRect().left < view.left - 1).reverse()
    : tabs.filter((tab) => tab.getBoundingClientRect().right > view.right + 1)
}

// Returns nothing: scrollIntoView can give a promise, which an effect must not hand back.
function intoView(tab: Element | null | undefined): void {
  tab?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

/** Says how many tabs are off one side, and brings the next of them into view. */
function MoreTabs({ side, count, list }: { side: 'left' | 'right'; count: number; list: RefObject<HTMLDivElement | null> }) {
  const label = `${count} more ${count === 1 ? 'tab' : 'tabs'} to the ${side}`
  const Arrow = side === 'left' ? ChevronLeftIcon : ChevronRightIcon
  return (
    // A title, not a Tooltip: above a project the page is only as tall as this strip.
    <ButtonBase data-focus-inset tabIndex={-1} aria-label={label} title={label} disabled={!count} onClick={() => intoView(outOfSight(list.current!, side)[0])}
      sx={{ flexShrink: 0, width: MORE_WIDTH, justifyContent: 'center', color: 'text.primary', typography: 'body2', borderRight: 1, borderColor: 'divider', '&.Mui-disabled': { color: 'text.disabled' } }}
    >
      {side === 'left' && <Arrow />}
      {count}
      {side === 'right' && <Arrow />}
    </ButtonBase>
  )
}

/** Where an arrow, Home or End takes the focus from the tab at `from`; the ends join up. */
function tabAfter(key: string, from: number, count: number): number | null {
  if (key === 'ArrowLeft') return (from + count - 1) % count
  if (key === 'ArrowRight') return (from + 1) % count
  if (key === 'Home') return 0
  return key === 'End' ? count - 1 : null
}

// The ring is asked for: after a mouse click, a focus moved by script would otherwise show none.
function focusTab(tab: Element | null | undefined): void {
  ;(tab as HTMLElement | null | undefined)?.focus({ focusVisible: true } as FocusOptions)
}

/**
 * The open projects, one Tab stop in all. Those that do not fit are scrolled to, by the arrow keys,
 * the buttons or the wheel.
 */
function TabStrip({ state }: { state: ShellState }) {
  const strip = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [hidden, setHidden] = useState({ overflow: false, left: 0, right: 0 })
  const [width, setWidth] = useState(0)
  // The tab the arrow keys have reached; null leaves the Tab stop on the active one.
  const [reached, setReached] = useState<string | null>(null)
  const stop = state.tabs.some((tab) => tab.root === reached) ? reached : state.active
  const deleted = useRef<{ root: string; index: number } | null>(null)

  // F6 in a project's page.
  useEffect(() => pecten.onFocusTabs(() => focusTab(list.current!.querySelector('[aria-selected="true"]'))), [])
  // A tab closed with Delete hands the focus to the one that takes its place.
  useLayoutEffect(() => {
    const gone = deleted.current
    if (!gone || state.tabs.some((tab) => tab.root === gone.root)) return
    deleted.current = null
    focusTab(list.current!.children[Math.min(gone.index, state.tabs.length - 1)])
  }, [state.tabs])

  const measure = useCallback(() => {
    const overflow = list.current!.scrollWidth > strip.current!.clientWidth + 1
    const left = outOfSight(list.current!, 'left').length
    const right = outOfSight(list.current!, 'right').length
    setHidden((was) => (was.overflow === overflow && was.left === left && was.right === right ? was : { overflow, left, right }))
  }, [])
  useLayoutEffect(measure)
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      setWidth(list.current!.clientWidth)
      measure()
    })
    observer.observe(list.current!)
    return () => observer.disconnect()
  }, [measure])
  // Not on every new state, which would undo the author's own scrolling.
  useLayoutEffect(() => intoView(list.current!.querySelector('[aria-selected="true"]')), [state.active, state.tabs.length, hidden.overflow, width])

  return (
    // Grows to its tabs' width before the status gets any spare room, and never narrower than one tab
    // and the two buttons. Not from whether they show: the status changing rows would change that back.
    <Box ref={strip} sx={{ display: 'flex', alignItems: 'stretch', flex: '1000 1 0', minWidth: state.tabs.length > 1 ? TAB_MIN + 2 * MORE_WIDTH : TAB_MIN, maxWidth: 'max-content', minHeight: ROW_HEIGHT }}>
      {hidden.overflow && <MoreTabs side="left" count={hidden.left} list={list} />}
      <Box ref={list} role="tablist" aria-label="Open projects" onScroll={measure}
        onKeyDown={(event) => {
          // With a modifier the arrows are the menu's Back and Forward.
          if (event.altKey || event.ctrlKey || event.metaKey) return
          const tabs = [...event.currentTarget.children]
          const next = tabAfter(event.key, tabs.indexOf(event.target as Element), tabs.length)
          if (next === null) return
          event.preventDefault()
          focusTab(tabs[next])
          intoView(tabs[next])
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setReached(null)
        }}
        onWheel={(event) => {
          event.currentTarget.scrollLeft += event.deltaY
        }}
        sx={{ display: 'flex', alignItems: 'stretch', flex: '0 1 auto', minWidth: 0, overflowX: 'auto', overflowY: 'hidden', scrollbarWidth: 'none' }}
      >
        {state.tabs.map((tab, index) => (
          <ProjectTab key={tab.root} tab={tab} active={tab.root === state.active} stop={tab.root === stop}
            onFocus={() => setReached(tab.root)}
            onDelete={() => {
              deleted.current = { root: tab.root, index }
              pecten.close(tab.root, true)
            }}
          />
        ))}
      </Box>
      {hidden.overflow && <MoreTabs side="right" count={hidden.right} list={list} />}
    </Box>
  )
}

/** The app's name, the open projects, and the active project's status: one line where they fit. */
export function TabBar({ state, onOpen }: { state: ShellState; onOpen: Open }) {
  const page = state.tabs.find((tab) => tab.root === state.active)?.page
  return (
    <Box component="header" sx={{ minHeight: TAB_BAR_HEIGHT, flexShrink: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'stretch', bgcolor: 'background.bar', borderBottom: 1, borderColor: 'divider', overflow: 'hidden' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, flexShrink: 0, borderRight: 1, borderColor: 'divider' }}>
        <Box component="img" src={logo} alt="" sx={{ height: TAB_BAR_HEIGHT - 16, width: 'auto', imageRendering: 'pixelated' }} />
        {/* In a narrow window, as at a high zoom, the logo alone leaves the tabs their room. */}
        <Typography noWrap sx={{ fontWeight: 700, letterSpacing: 0.4, '@media (max-width: 480px)': { display: 'none' } }}>Pecten Studio</Typography>
      </Box>
      <TabStrip state={state} />
      <Tooltip title="Open folder (Ctrl+O)">
        <IconButton aria-label="Open folder" onClick={() => pecten.openFolder()} sx={{ alignSelf: 'center', mx: 1, flexShrink: 0 }}><AddIcon /></IconButton>
      </Tooltip>
      {page && <PageStatusBar root={state.active!} page={page} onOpen={onOpen} />}
    </Box>
  )
}
