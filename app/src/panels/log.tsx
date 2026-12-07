// The Log panel: what the game running in the Play panel printed (US-025).
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import { memo, useEffect, useRef, useState } from 'react'
import type { LogLevel } from '@pecten-studio/core'
import { filterLog, useGameLog } from '../gamelog.ts'
import type { Show } from '../gamelog.ts'
import { ui } from '../theme.ts'

const LEVEL_COLOURS: Record<LogLevel, string> = { fatal: 'error.main', error: 'error.main', warning: 'warning.main', info: 'text.primary', debug: 'text.secondary' }

/** One line: its frame, its level when it is not an ordinary one, and the text. */
const Line = memo(function Line({ frame, level, text }: { frame: number; level: LogLevel; text: string }) {
  return (
    <Box sx={{ display: 'flex', gap: 1.5, color: LEVEL_COLOURS[level] }}>
      <Box component="span" sx={{ flex: '0 0 7ch', textAlign: 'right', color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>{frame}</Box>
      <Box component="span" sx={{ flex: 1, minWidth: 0 }}>{level === 'info' ? '' : `${level}: `}{text}</Box>
    </Box>
  )
})

export function LogPanel() {
  const lines = useGameLog((s) => s.lines)
  const clear = useGameLog((s) => s.clear)
  const [text, setText] = useState('')
  const [show, setShow] = useState<Show>('all')
  const shown = filterLog(lines, { text, show })
  const list = useRef<HTMLDivElement>(null)
  const stick = useRef(true)

  // Follow the game, unless it was scrolled up to read.
  useEffect(() => {
    const element = list.current
    if (element && stick.current) element.scrollTop = element.scrollHeight
  }, [shown.at(-1)?.id, shown.length])

  return (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, px: 2, py: 0.75, flexWrap: 'wrap', borderBottom: '1px solid #111' }}>
        <TextField size="small" placeholder="Filter" value={text} onChange={(event) => setText(event.target.value)} slotProps={{ htmlInput: { 'aria-label': 'Filter the log' } }} sx={{ width: 220 }} />
        <ToggleButtonGroup size="small" exclusive value={show} aria-label="Lines shown" onChange={(_, value: Show | null) => value && setShow(value)}>
          <ToggleButton value="all" sx={{ py: 0.25, px: 1 }}>All</ToggleButton>
          <ToggleButton value="errors" sx={{ py: 0.25, px: 1 }}>Errors</ToggleButton>
        </ToggleButtonGroup>
        <Button variant="outlined" size="small" disabled={!lines.length} onClick={clear}>Clear</Button>
        <Typography variant="body2" color="text.secondary" noWrap sx={{ flex: 1, minWidth: 0 }}>
          {shown.length < lines.length ? `${shown.length} of ${lines.length} lines` : lines.length === 1 ? '1 line' : `${lines.length} lines`}
        </Typography>
      </Box>
      <Box
        ref={list}
        role="log"
        aria-label="Game log"
        onScroll={(event) => {
          const el = event.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24
        }}
        sx={{ flex: 1, minHeight: 0, overflow: 'auto', px: 2, py: 1, fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: ui(11), whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', bgcolor: '#161616' }}
      >
        {shown.map((line) => <Line key={line.id} frame={line.frame} level={line.level} text={line.text} />)}
        {!lines.length && (
          <Typography variant="body2" color="text.secondary">
            Nothing logged. What the game prints with pecten_studio_rt::log! while it runs in the Play panel shows here, with the frame it was printed on.
          </Typography>
        )}
      </Box>
    </Box>
  )
}
