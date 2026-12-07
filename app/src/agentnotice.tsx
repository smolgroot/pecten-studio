// What a coding agent did, as the top bar and the desktop app's tab bar show it.
import CloseIcon from '@mui/icons-material/Close'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import type { SxProps } from '@mui/material/styles'
import type { AgentAction } from '../../desktop/src/protocol.ts'

/** An agent's action as one line. */
export const agentText = (agent: AgentAction): string => `Agent · ${agent.tool}: ${agent.summary}`

export function AgentNotice({ agent, onDismiss, onOpen, sx }: {
  agent: AgentAction
  onDismiss: () => void
  /** Where the text is cut to fit, pressing it shows it in full. */
  onOpen?: (full: string, opener: HTMLElement) => void
  sx?: SxProps
}) {
  const full = agentText(agent)
  const text = (
    <Typography variant="body2" color={agent.failed ? 'warning.main' : 'primary.main'} noWrap title={agent.summary}>
      {full}
    </Typography>
  )
  return (
    <Box sx={[{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }, ...(Array.isArray(sx) ? sx : [sx])]}>
      <Box role="status" sx={{ display: 'flex', minWidth: 0 }}>
        {onOpen ? <ButtonBase onClick={(event) => onOpen(full, event.currentTarget)} sx={{ minWidth: 0, borderRadius: 1, px: 0.5 }}>{text}</ButtonBase> : text}
      </Box>
      {/* A failure stays until someone has read it; a success goes by itself. */}
      {agent.failed && (
        <IconButton size="small" aria-label="Dismiss agent message" title="Dismiss" onClick={onDismiss} sx={{ flexShrink: 0 }}>
          <CloseIcon fontSize="small" />
        </IconButton>
      )}
    </Box>
  )
}
