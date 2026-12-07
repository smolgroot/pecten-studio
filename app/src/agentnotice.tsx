// What a coding agent did, as the top bar and the desktop app's tab bar show it.
import CloseIcon from '@mui/icons-material/Close'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import type { SxProps } from '@mui/material/styles'

export function AgentNotice({ agent, onDismiss, sx }: { agent: { tool: string; summary: string; failed: boolean }; onDismiss: () => void; sx?: SxProps }) {
  return (
    <Box sx={[{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }, ...(Array.isArray(sx) ? sx : [sx])]}>
      <Typography variant="body2" color={agent.failed ? 'warning.main' : 'primary.main'} role="status" noWrap title={agent.summary}>
        Agent · {agent.tool}: {agent.summary}
      </Typography>
      {/* A failure stays until someone has read it; a success goes by itself. */}
      {agent.failed && (
        <IconButton size="small" aria-label="Dismiss agent message" title="Dismiss" onClick={onDismiss} sx={{ flexShrink: 0 }}>
          <CloseIcon fontSize="small" />
        </IconButton>
      )}
    </Box>
  )
}
