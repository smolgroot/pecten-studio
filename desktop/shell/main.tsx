// The tab strip, and the screens shown when no project page is: welcome, starting, failed.
import AddIcon from '@mui/icons-material/Add'
import CloseIcon from '@mui/icons-material/Close'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutlineOutlined'
import FolderOpenIcon from '@mui/icons-material/FolderOpenOutlined'
import WarningAmberIcon from '@mui/icons-material/WarningAmber'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import CssBaseline from '@mui/material/CssBaseline'
import IconButton from '@mui/material/IconButton'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { ThemeProvider } from '@mui/material/styles'
import { StrictMode, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import logo from '../../app/public/logo.png'
import { theme } from '../../app/src/theme.ts'
import { DETAIL_HEIGHT, TAB_BAR_HEIGHT } from '../src/protocol.ts'
import { splitFirstSentence } from '../src/status.ts'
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

/** A status in full, as it was when it was opened. */
interface Detail {
  root: string
  title: string
  text: string
  opener: HTMLElement
}
type Open = (title: string, text: string, opener: HTMLElement) => void

/** A status cut to fit the bar; pressing it shows it in full. */
function StatusText({ title, full, colour, onOpen, children }: { title: string; full: string; colour: string; onOpen: Open; children: ReactNode }) {
  return (
    <ButtonBase
      title={full}
      onClick={(event) => onOpen(title, full, event.currentTarget)}
      sx={{ minWidth: 0, maxWidth: '100%', borderRadius: 1, px: 0.5, color: colour, '&:focus-visible': { outline: '1px solid #4c9ffe' } }}
    >
      <Typography variant="body2" color="inherit" noWrap>{children}</Typography>
    </ButtonBase>
  )
}

// Gives up its room long before a "Not saved" message does, but stays wide enough to press.
const GIVES_WAY = { display: 'flex', flex: '0 1000 auto', minWidth: 32 } as const
// Items with nothing to press can go altogether.
const GOES = { display: 'flex', alignItems: 'center', gap: 1, flex: '0 1000 auto', minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap' } as const

/** What the active project's page would show in its own top bar. */
function PageStatusBar({ root, page, onOpen }: { root: string; page: PageStatus; onOpen: Open }) {
  const [first, rest] = splitFirstSentence(page.saveError ?? '')
  const rom = page.rom
  return (
    <Box sx={{ ml: 'auto', display: 'flex', alignItems: 'center', gap: 1, px: 2, flex: '0 1 auto', minWidth: 0 }}>
      {page.agent && (
        <Box role="status" sx={GIVES_WAY}>
          <StatusText title="Agent" full={`Agent · ${page.agent.tool}: ${page.agent.summary}`} colour={page.agent.failed ? 'warning.main' : 'primary.main'} onOpen={onOpen}>
            Agent · {page.agent.tool}: {page.agent.summary}
          </StatusText>
        </Box>
      )}
      {page.saveError && (
        <Box role="alert" sx={{ display: 'flex', flex: '0 1 auto', minWidth: 220 }}>
          <ButtonBase
            title={page.saveError}
            onClick={(event) => onOpen('Not saved', page.saveError!, event.currentTarget)}
            sx={{ minWidth: 0, borderRadius: 1, px: 0.5, color: 'error.main', textAlign: 'left', '&:focus-visible': { outline: '1px solid #4c9ffe' } }}
          >
            {/* The first sentence wraps, and the bar grows if it must, rather than being cut. */}
            <Typography variant="body2" color="inherit" data-testid="first-sentence" sx={{ flex: '0 1 auto', lineHeight: 1.2, overflowWrap: 'anywhere' }}>
              Not saved: {first}
            </Typography>
            {rest && <Typography variant="body2" color="inherit" noWrap sx={{ flex: '0 1000 auto', minWidth: 0, ml: 0.5 }}>{rest}</Typography>}
          </ButtonBase>
        </Box>
      )}
      {rom && (
        <>
          <Box role="status" sx={GIVES_WAY}>
            <StatusText title="ROM" full={`${rom.text}\n${rom.detail}`} colour={rom.tone === 'ok' ? 'success.main' : rom.tone === 'warning' ? 'warning.main' : 'text.secondary'} onOpen={onOpen}>
              {rom.text}
            </StatusText>
          </Box>
          {rom.action && (
            <Button size="small" variant="outlined" disabled={rom.busy} onClick={() => pecten.romAction(root, rom.action!)} sx={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
              {rom.action === 'build' ? `Build ${rom.mode}` : 'Patch'}
            </Button>
          )}
        </>
      )}
      {page.initialised && (
        <Box sx={page.saveError ? GOES : { display: 'flex', gap: 2, flexShrink: 0 }}>
          <Count icon={<ErrorOutlineIcon />} count={page.errors} colour="error.main" label="errors" />
          <Count icon={<WarningAmberIcon />} count={page.warnings} colour="warning.main" label="warnings" />
        </Box>
      )}
      {page.offline && (
        <Box role="status" sx={page.saveError ? GOES : { flexShrink: 0 }}>
          <Typography variant="body2" color="warning.main" noWrap>{page.offline}</Typography>
        </Box>
      )}
    </Box>
  )
}

/** A status in full, under the tab bar until it is closed. */
function DetailPanel({ detail, onClose }: { detail: Detail; onClose: () => void }) {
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

/** One line: the app's name, the open projects, and the active project's status. */
function TabBar({ state, onOpen }: { state: ShellState; onOpen: Open }) {
  const page = state.tabs.find((tab) => tab.root === state.active)?.page
  return (
    <Box component="header" sx={{ minHeight: TAB_BAR_HEIGHT, flexShrink: 0, display: 'flex', alignItems: 'stretch', bgcolor: '#141414', borderBottom: 1, borderColor: 'divider', overflow: 'hidden' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, flexShrink: 0, borderRight: 1, borderColor: 'divider' }}>
        <Box component="img" src={logo} alt="" sx={{ height: TAB_BAR_HEIGHT - 16, width: 'auto', imageRendering: 'pixelated' }} />
        <Typography noWrap sx={{ fontWeight: 700, letterSpacing: 0.4 }}>Pecten Studio</Typography>
      </Box>
      <Box role="tablist" aria-label="Open projects" sx={{ display: 'flex', alignItems: 'stretch', flex: '0 1 auto', minWidth: 0, overflow: 'hidden' }}>
        {state.tabs.map((tab) => <ProjectTab key={tab.root} tab={tab} active={tab.root === state.active} />)}
      </Box>
      <Tooltip title="Open folder (Ctrl+O)">
        <IconButton aria-label="Open folder" onClick={() => pecten.openFolder()} sx={{ alignSelf: 'center', mx: 1, flexShrink: 0 }}><AddIcon /></IconButton>
      </Tooltip>
      {page && <PageStatusBar root={state.active!} page={page} onOpen={onOpen} />}
    </Box>
  )
}

function Welcome({ state }: { state: ShellState }) {
  return (
    <Box sx={{ width: 'min(520px, 100%)', display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
        <Box component="img" src={logo} alt="" sx={{ height: 44, imageRendering: 'pixelated' }} />
        <Typography variant="h6" component="h1">Pecten Studio</Typography>
      </Box>
      <Typography color="text.secondary">Open a game folder to edit it. A folder without a studio project can become one.</Typography>
      <Box><Button variant="contained" startIcon={<FolderOpenIcon />} onClick={() => pecten.openFolder()}>Open folder</Button></Box>
      {state.missing.length > 0 && (
        <Typography color="warning.main" role="status">
          {state.missing.length === 1 ? 'A project from last time is' : `${state.missing.length} projects from last time are`} no longer on disk: {state.missing.join(', ')}
        </Typography>
      )}
      {state.recent.length > 0 && (
        <Box>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>Recent</Typography>
          <List>
            {state.recent.map(({ root, exists }) => (
              <Box key={root} sx={{ display: 'flex', alignItems: 'center' }}>
                <ListItemButton disabled={!exists} onClick={() => pecten.open(root)} sx={{ minWidth: 0, display: 'block' }}>
                  <Typography noWrap>{root.split('/').pop()}</Typography>
                  <Typography noWrap variant="caption" component="div" color="text.secondary">{exists ? root : `${root} (not found)`}</Typography>
                </ListItemButton>
                <Tooltip title="Remove from this list">
                  <IconButton aria-label={`Remove ${root} from recent folders`} onClick={() => pecten.forget(root)}><CloseIcon /></IconButton>
                </Tooltip>
              </Box>
            ))}
          </List>
        </Box>
      )}
    </Box>
  )
}

function TabStatus({ tab }: { tab: TabState }) {
  if (tab.status === 'failed' || tab.status === 'stopped') {
    return (
      <Box sx={{ width: 'min(520px, 100%)', display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Typography variant="h6" component="h1">{tab.name} is not running</Typography>
        <Typography color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{tab.error}</Typography>
        <Typography color="text.secondary">Edits already saved are safe in the folder.</Typography>
        <Box><Button variant="contained" onClick={() => pecten.restart(tab.root)}>Restart project</Button></Box>
      </Box>
    )
  }
  return <Typography color="text.secondary" role="status">Opening {tab.name}…</Typography>
}

function Shell() {
  const [state, setState] = useState<ShellState | null>(null)
  useEffect(() => pecten.onState(setState), [])
  const [detail, setDetail] = useState<Detail | null>(null)
  const active = state?.tabs.find((tab) => tab.root === state.active)
  // The panel belongs to one project, so it is out of sight while another is in front.
  const shown = detail && detail.root === active?.root && active.page ? detail : null
  // The project's page sits below the bar and the panel, whatever height they come to.
  const [top, setTop] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (!top) return
    const observer = new ResizeObserver(() => pecten.resize(top.getBoundingClientRect().height))
    observer.observe(top)
    return () => observer.disconnect()
  }, [top])
  if (!state) return null
  const closeDetail = () => {
    if (detail?.opener.isConnected) detail.opener.focus()
    setDetail(null)
  }
  return (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', bgcolor: 'background.default' }}>
      <Box ref={setTop} sx={{ flexShrink: 0 }}>
        {state.tabs.length > 0 && <TabBar state={state} onOpen={(title, text, opener) => setDetail({ root: state.active!, title, text, opener })} />}
        {shown && <DetailPanel detail={shown} onClose={closeDetail} />}
      </Box>
      {(!active || active.status !== 'ready') && (
        <Box sx={{ flex: 1, minHeight: 0, overflow: 'auto', display: 'grid', placeItems: 'center', p: 4 }}>
          {active ? <TabStatus tab={active} /> : <Welcome state={state} />}
        </Box>
      )}
    </Box>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Shell />
    </ThemeProvider>
  </StrictMode>,
)
