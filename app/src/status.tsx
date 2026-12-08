// Status shown in the browser's top bar and the desktop app's tab bar: by shape as well as colour.
import AutorenewIcon from '@mui/icons-material/Autorenew'
import CheckIcon from '@mui/icons-material/Check'
import CloseIcon from '@mui/icons-material/Close'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutlineOutlined'
import WarningAmberIcon from '@mui/icons-material/WarningAmber'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { keyframes } from '@mui/material/styles'
import type { ReactNode } from 'react'
import type { BuildMarker, PageStatus, RomAction, TabState } from '../../desktop/src/protocol.ts'

type Rom = NonNullable<PageStatus['rom']>

/** The text colour for each tone of the ROM's state. */
export const ROM_COLOURS: Record<Rom['tone'], string> = { ok: 'success.main', warning: 'warning.main', quiet: 'text.secondary' }

/** What the button that brings the ROM up to date says. */
export const romActionLabel = (action: RomAction, mode: Rom['mode']): string => (action === 'build' ? `Build ${mode}` : 'Patch')

export type TabMarkerProps = Pick<TabState, 'status' | 'error' | 'build'>

const MARKERS: Record<Exclude<BuildMarker, 'idle'>, { Icon: typeof CheckIcon; colour: string; label: string }> = {
  running: { Icon: AutorenewIcon, colour: 'primary.main', label: 'Building' },
  ok: { Icon: CheckIcon, colour: 'success.main', label: 'Last build succeeded' },
  failed: { Icon: CloseIcon, colour: 'error.main', label: 'Last build failed' },
}

const spin = keyframes`to { transform: rotate(360deg) }`
// Asked for only when motion is welcome, so reduced motion leaves the arrows still.
const SPINNING = { '@media (prefers-reduced-motion: no-preference)': { animation: `${spin} 1.2s linear infinite` } }

function markerFor({ status, error, build }: TabMarkerProps) {
  if (status === 'starting') return { ...MARKERS.running, label: 'Starting' }
  if (status !== 'ready') return { ...MARKERS.failed, label: error ?? 'Server stopped' }
  return build === 'idle' ? null : MARKERS[build]
}

/** A project tab's state: a spinner, a tick or a cross. */
export function TabMarker(props: TabMarkerProps) {
  const marker = markerFor(props)
  if (!marker) return null
  const { Icon, colour, label } = marker
  return (
    <Box component="span" role="img" aria-label={label} sx={{ display: 'flex', flexShrink: 0, color: colour }}>
      <Icon sx={{ fontSize: 14, ...(Icon === AutorenewIcon && SPINNING) }} />
    </Box>
  )
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`

// Off screen but still read: `display: none` would take it from screen readers too.
const SPOKEN_ONLY = { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' } as const

function Count({ icon, count, colour }: { icon: ReactNode; count: number; colour: string }) {
  return (
    <Box aria-hidden sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: count ? colour : 'text.secondary' }}>
      {icon}
      <Typography variant="body2" color="inherit">{count}</Typography>
    </Box>
  )
}

/** The error and warning counts: two numbers to see, one status message to hear. */
export function ProblemCounts({ errors, warnings }: { errors: number; warnings: number }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
      <Count icon={<ErrorOutlineIcon />} count={errors} colour="error.main" />
      <Count icon={<WarningAmberIcon />} count={warnings} colour="warning.main" />
      <Box component="span" role="status" sx={SPOKEN_ONLY}>{`${plural(errors, 'error')}, ${plural(warnings, 'warning')}`}</Box>
    </Box>
  )
}
