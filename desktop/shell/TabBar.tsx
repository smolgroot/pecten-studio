// The one-line bar at the top: the app's name, the open projects and the active project's status.
import AddIcon from '@mui/icons-material/Add'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import CloseIcon from '@mui/icons-material/Close'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutlineOutlined'
import WarningAmberIcon from '@mui/icons-material/WarningAmber'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import logo from '../../app/public/logo.png'
import { TAB_BAR_HEIGHT } from '../src/protocol.ts'
import type { BuildMarker, PageStatus, ShellBridge, ShellState, TabState } from '../src/protocol.ts'

const pecten = (window as unknown as { pecten: ShellBridge }).pecten

const MARKERS: Record<Exclude<BuildMarker, 'idle'>, { colour: string; label: string }> = {
  running: { colour: 'primary.main', label: 'Building' },
  ok: { colour: 'success.main', label: 'Last build succeeded' },
  failed: { colour: 'error.main', label: 'Last build failed' },
}

function ProjectTab({ tab, active }: { tab: TabState; active: boolean }) {
  const marker = tab.status === 'failed' || tab.status === 'stopped' ? MARKERS.failed : tab.build === 'idle' ? null : MARKERS[tab.build]
  const label = tab.status === 'ready' ? marker?.label : (tab.error ?? 'Starting')
  return (
    <Tooltip title={tab.root} enterDelay={700}>
      <Box
        role="tab"
        tabIndex={0}
        aria-selected={active}
        onClick={() => pecten.activate(tab.root)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') pecten.activate(tab.root)
        }}
        // A middle click closes; it must not start the browser's scrolling instead.
        onMouseDown={(event) => {
          if (event.button === 1) event.preventDefault()
        }}
        onAuxClick={(event) => {
          if (event.button === 1) pecten.close(tab.root)
        }}
        sx={{
          height: '100%', minWidth: 110, maxWidth: 220, flex: '0 1 auto', display: 'flex', alignItems: 'center', gap: 1, pl: 2, pr: 1, cursor: 'default', userSelect: 'none',
          bgcolor: active ? 'background.default' : 'transparent', color: active ? 'text.primary' : 'text.secondary',
          borderRight: 1, borderColor: 'divider', boxShadow: active ? 'inset 0 2px 0 #4c9ffe' : 'none',
          '&:hover': { color: 'text.primary' }, '&:focus-visible': { outline: '1px solid #4c9ffe', outlineOffset: -1 },
        }}
      >
        {marker && <Box aria-label={label} role="img" sx={{ width: 7, height: 7, borderRadius: '50%', flexShrink: 0, bgcolor: marker.colour }} />}
        <Typography noWrap color="inherit" sx={{ flex: 1, minWidth: 0 }}>{tab.name}</Typography>
        <IconButton
          aria-label={`Close ${tab.name}`}
          onClick={(event) => {
            event.stopPropagation()
            pecten.close(tab.root)
          }}
        >
          <CloseIcon />
        </IconButton>
      </Box>
    </Tooltip>
  )
}

function Count({ icon, count, colour, label }: { icon: ReactNode; count: number; colour: string; label: string }) {
  return (
    <Box aria-label={`${count} ${label}`} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: count ? colour : 'text.secondary' }}>
      {icon}
      <Typography variant="body2" color="inherit">{count}</Typography>
    </Box>
  )
}

/** Under this width the status text says nothing useful, so it goes altogether. */
const NO_TEXT = '@container (max-width: 80px)'

/**
 * What the active project's page would show in its own top bar. It takes only the room the tabs
 * leave: its flex basis is 0, and the text's container adds nothing to its smallest width.
 */
function PageStatusBar({ page }: { page: PageStatus }) {
  const alert = page.saveError ? `Not saved: ${page.saveError}` : page.offline
  const text = { minWidth: 0, [NO_TEXT]: { visibility: 'hidden', width: 0 } } as const
  return (
    <Box sx={{ flex: '1 1 0', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 2, px: 2 }}>
      <Box sx={{ flex: 1, minWidth: alert ? 20 : 0, alignSelf: 'stretch', containerType: 'inline-size', overflow: 'hidden' }}>
        <Box sx={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 2 }}>
          {alert && (
            <Box role="img" aria-label={alert} title={alert} sx={{ display: 'none', color: page.saveError ? 'error.main' : 'warning.main', [NO_TEXT]: { display: 'flex' } }}>
              <WarningAmberIcon />
            </Box>
          )}
          {page.agent && (
            <Typography variant="body2" color={page.agent.failed ? 'warning.main' : 'primary.main'} role="status" noWrap title={page.agent.summary} sx={text}>
              Agent · {page.agent.tool}: {page.agent.summary}
            </Typography>
          )}
          {page.saveError && (
            <Typography variant="body2" color="error" role="alert" noWrap title={page.saveError} sx={text}>
              Not saved: {page.saveError}
            </Typography>
          )}
          {/* Text only: the Build and Play panels in the page have the buttons. */}
          {page.rom && (
            <Typography variant="body2" role="status" noWrap title={page.rom.detail} color={page.rom.tone === 'ok' ? 'success.main' : page.rom.tone === 'warning' ? 'warning.main' : 'text.secondary'} sx={text}>
              {page.rom.text}
            </Typography>
          )}
          {page.offline && <Typography variant="body2" color="warning.main" role="status" noWrap title={page.offline} sx={text}>{page.offline}</Typography>}
        </Box>
      </Box>
      {page.initialised && (
        <>
          <Count icon={<ErrorOutlineIcon />} count={page.errors} colour="error.main" label="errors" />
          <Count icon={<WarningAmberIcon />} count={page.warnings} colour="warning.main" label="warnings" />
        </>
      )}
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
    <ButtonBase aria-label={label} title={label} disabled={!count} onClick={() => intoView(outOfSight(list.current!, side)[0])}
      sx={{ flexShrink: 0, width: 36, justifyContent: 'center', color: 'text.primary', typography: 'body2', borderRight: 1, borderColor: 'divider', '&.Mui-disabled': { color: '#555' }, '&:focus-visible': { outline: '1px solid #4c9ffe', outlineOffset: -1 } }}
    >
      {side === 'left' && <Arrow />}
      {count}
      {side === 'right' && <Arrow />}
    </ButtonBase>
  )
}

/** The open projects. Those that do not fit are scrolled to, by the buttons or the wheel. */
function TabStrip({ state }: { state: ShellState }) {
  const strip = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [hidden, setHidden] = useState({ overflow: false, left: 0, right: 0 })
  const [width, setWidth] = useState(0)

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
    <Box ref={strip} sx={{ display: 'flex', alignItems: 'stretch', flex: '0 1 auto', minWidth: 0 }}>
      {hidden.overflow && <MoreTabs side="left" count={hidden.left} list={list} />}
      <Box ref={list} role="tablist" aria-label="Open projects" onScroll={measure}
        onWheel={(event) => {
          event.currentTarget.scrollLeft += event.deltaY
        }}
        sx={{ display: 'flex', alignItems: 'stretch', flex: '0 1 auto', minWidth: 0, overflowX: 'auto', overflowY: 'hidden', scrollbarWidth: 'none' }}
      >
        {state.tabs.map((tab) => <ProjectTab key={tab.root} tab={tab} active={tab.root === state.active} />)}
      </Box>
      {hidden.overflow && <MoreTabs side="right" count={hidden.right} list={list} />}
    </Box>
  )
}

/** One line: the app's name, the open projects, and the active project's status. */
export function TabBar({ state }: { state: ShellState }) {
  const page = state.tabs.find((tab) => tab.root === state.active)?.page
  return (
    <Box component="header" sx={{ height: TAB_BAR_HEIGHT, flexShrink: 0, display: 'flex', alignItems: 'stretch', bgcolor: '#141414', borderBottom: 1, borderColor: 'divider', overflow: 'hidden' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, flexShrink: 0, borderRight: 1, borderColor: 'divider' }}>
        <Box component="img" src={logo} alt="" sx={{ height: TAB_BAR_HEIGHT - 16, width: 'auto', imageRendering: 'pixelated' }} />
        <Typography noWrap sx={{ fontWeight: 700, letterSpacing: 0.4 }}>Pecten Studio</Typography>
      </Box>
      <TabStrip state={state} />
      <Tooltip title="Open folder (Ctrl+O)">
        <IconButton aria-label="Open folder" onClick={() => pecten.openFolder()} sx={{ alignSelf: 'center', mx: 1, flexShrink: 0 }}><AddIcon /></IconButton>
      </Tooltip>
      {page && <PageStatusBar page={page} />}
    </Box>
  )
}
