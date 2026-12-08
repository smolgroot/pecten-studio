// The tab strip, and the screens shown when no project page is: welcome, starting, failed.
import CloseIcon from '@mui/icons-material/Close'
import FolderOpenIcon from '@mui/icons-material/FolderOpenOutlined'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CssBaseline from '@mui/material/CssBaseline'
import IconButton from '@mui/material/IconButton'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { ThemeProvider } from '@mui/material/styles'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import logo from '../../app/public/logo.png'
import { theme } from '../../app/src/theme.ts'
import type { ShellBridge, ShellState, TabState } from '../src/protocol.ts'
import { DetailPanel, TabBar } from './TabBar.tsx'
import type { Detail } from './TabBar.tsx'

const pecten = (window as unknown as { pecten: ShellBridge }).pecten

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
