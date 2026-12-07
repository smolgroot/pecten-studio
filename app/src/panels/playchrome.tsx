// The Play panel's chrome: the handheld shell drawn around the game screen, its
// buttons, and the small pieces of the toolbar and status bar.
import Box from '@mui/material/Box'
import type { ReactNode } from 'react'
import { ui } from '../theme.ts'
import { colours } from '../colours.ts'

/** The shell's colours: body, its shade, and the buttons. */
export const SHELLS = {
  graphite: { name: 'Graphite', body: '#3a3d44', shade: '#2a2c31', edge: '#55596288', button: '#1e1f23', label: '#9aa0aa' },
  cobalt: { name: 'Cobalt', body: '#2f4f9e', shade: '#233c7a', edge: '#6d8fe088', button: '#1a2440', label: '#c5d3f5' },
  pearl: { name: 'Pearl', body: '#e4e2dc', shade: '#c9c6be', edge: '#ffffffaa', button: '#55534e', label: '#55534e' },
  flame: { name: 'Flame', body: '#b8332c', shade: '#8f2520', edge: '#f07a6f88', button: '#3a1412', label: '#f3c2bd' },
} as const
export type ShellColour = keyof typeof SHELLS

/** The console's button bits, as the emulator reads them. */
export const BUTTON = { A: 1, B: 2, Select: 4, Start: 8, Right: 16, Left: 32, Up: 64, Down: 128, R: 256, L: 512 } as const

/** Reads and writes a per-browser preference, which may not be stored (private windows). */
export function remembered<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`pecten.play.${key}`)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}
export function remember(key: string, value: unknown) {
  try {
    localStorage.setItem(`pecten.play.${key}`, JSON.stringify(value))
  } catch {
    // Not kept: the choice still holds for this session.
  }
}

interface ShellProps {
  colour: ShellColour
  /** Buttons held now, from the keyboard or the shell, lit on the drawing. */
  held: number
  /** Press or let go of a button from the shell. */
  hold: (bit: number, down: boolean) => void
  powered: boolean
  children: ReactNode
}

// The drawing's units: the screen is 240 by 160 of them, so the game's pixels map 1:1.
const W = 320
const LID = 222
const H = 468
const SCREEN = { x: 40, y: 34, w: 240, h: 160 }

/**
 * A folding handheld drawn around the screen: the lid holds the screen, the base its
 * buttons, which can be pressed with a mouse or a finger.
 */
export function Shell({ colour, held, hold, powered, children }: ShellProps) {
  const c = SHELLS[colour]
  const pad = (bit: number) => ({
    onPointerDown: (event: React.PointerEvent<SVGElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId)
      hold(bit, true)
    },
    onPointerUp: () => hold(bit, false),
    onPointerCancel: () => hold(bit, false),
    style: { cursor: 'pointer', touchAction: 'none' } as const,
  })
  const lit = (bit: number) => (held & bit) !== 0
  const press = (bit: number) => (lit(bit) ? colours.focus : c.button)
  const by = LID + 18
  return (
    <Box sx={{ position: 'relative', width: '100%', aspectRatio: `${W} / ${H}`, userSelect: 'none', filter: 'drop-shadow(0 12px 24px rgba(0,0,0,.5))' }} onContextMenu={(event) => event.preventDefault()}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" style={{ position: 'absolute', inset: 0, display: 'block' }} aria-hidden="true">
        <defs>
          <linearGradient id="shell-lid" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={c.body} />
            <stop offset="1" stopColor={c.shade} />
          </linearGradient>
          <linearGradient id="shell-base" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={c.shade} />
            <stop offset=".15" stopColor={c.body} />
            <stop offset="1" stopColor={c.shade} />
          </linearGradient>
        </defs>
        {/* Lid */}
        <rect x="4" y="4" width={W - 8} height={LID - 8} rx="22" fill="url(#shell-lid)" stroke={c.edge} strokeWidth="1.5" />
        <rect x={SCREEN.x - 16} y={SCREEN.y - 16} width={SCREEN.w + 32} height={SCREEN.h + 36} rx="10" fill="#0d0e10" />
        <rect x={SCREEN.x - 2} y={SCREEN.y - 2} width={SCREEN.w + 4} height={SCREEN.h + 4} fill="#000" />
        <circle cx={SCREEN.x - 6} cy={SCREEN.y + SCREEN.h + 10} r="2.5" fill={powered ? '#5ee27a' : '#333'} />
        <text x={SCREEN.x + 2} y={SCREEN.y + SCREEN.h + 13} fontSize="7" fill="#666" fontFamily="system-ui, sans-serif" letterSpacing="1">POWER</text>
        {/* Hinge */}
        <rect x="18" y={LID - 6} width={W - 36} height="16" rx="8" fill={c.shade} stroke={c.edge} />
        <rect x="40" y={LID - 2} width="40" height="8" rx="4" fill={c.button} opacity=".5" />
        <rect x={W - 80} y={LID - 2} width="40" height="8" rx="4" fill={c.button} opacity=".5" />
        {/* Base */}
        <rect x="4" y={LID + 10} width={W - 8} height={H - LID - 14} rx="22" fill="url(#shell-base)" stroke={c.edge} strokeWidth="1.5" />
        {/* Shoulders */}
        <path d={`M 10 ${by + 4} q 0 -10 14 -12 h 46 v 8 h -52 z`} fill={press(BUTTON.L)} {...pad(BUTTON.L)} />
        <path d={`M ${W - 10} ${by + 4} q 0 -10 -14 -12 h -46 v 8 h 52 z`} fill={press(BUTTON.R)} {...pad(BUTTON.R)} />
        {/* D-pad */}
        <g transform={`translate(78 ${by + 82})`}>
          <circle r="44" fill={c.shade} opacity=".6" />
          <rect x="-13" y="-38" width="26" height="76" rx="4" fill={c.button} />
          <rect x="-38" y="-13" width="76" height="26" rx="4" fill={c.button} />
          <rect x="-13" y="-38" width="26" height="25" rx="4" fill={press(BUTTON.Up)} {...pad(BUTTON.Up)} />
          <rect x="-13" y="13" width="26" height="25" rx="4" fill={press(BUTTON.Down)} {...pad(BUTTON.Down)} />
          <rect x="-38" y="-13" width="25" height="26" rx="4" fill={press(BUTTON.Left)} {...pad(BUTTON.Left)} />
          <rect x="13" y="-13" width="25" height="26" rx="4" fill={press(BUTTON.Right)} {...pad(BUTTON.Right)} />
          <circle r="6" fill="#000" opacity=".25" pointerEvents="none" />
        </g>
        {/* A and B */}
        <g transform={`translate(${W - 78} ${by + 82}) rotate(-25)`}>
          <rect x="-46" y="-22" width="92" height="44" rx="22" fill={c.shade} opacity=".6" />
          <circle cx="-22" cy="0" r="17" fill={press(BUTTON.B)} {...pad(BUTTON.B)} />
          <circle cx="22" cy="0" r="17" fill={press(BUTTON.A)} {...pad(BUTTON.A)} />
          <text x="-22" y="34" textAnchor="middle" fontSize="10" fontWeight="700" fill={c.label} fontFamily="system-ui, sans-serif" pointerEvents="none">B</text>
          <text x="22" y="34" textAnchor="middle" fontSize="10" fontWeight="700" fill={c.label} fontFamily="system-ui, sans-serif" pointerEvents="none">A</text>
        </g>
        {/* Select and Start */}
        {([['SELECT', BUTTON.Select, W / 2 - 28], ['START', BUTTON.Start, W / 2 + 28]] as const).map(([label, bit, x]) => (
          <g key={label} transform={`translate(${x} ${by + 168})`}>
            <rect x="-16" y="-5" width="32" height="10" rx="5" fill={press(bit)} {...pad(bit)} />
            <text y="18" textAnchor="middle" fontSize="7" letterSpacing="1" fill={c.label} fontFamily="system-ui, sans-serif" pointerEvents="none">{label}</text>
          </g>
        ))}
        {/* Speaker */}
        <g fill="#000" opacity=".3">
          {[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={W - 64 + i * 7} y={by + 150} width="3" height="26" rx="1.5" transform={`rotate(-25 ${W - 46} ${by + 163})`} />)}
        </g>
      </svg>
      <Box sx={{ position: 'absolute', left: `${(SCREEN.x / W) * 100}%`, top: `${(SCREEN.y / H) * 100}%`, width: `${(SCREEN.w / W) * 100}%`, height: `${(SCREEN.h / H) * 100}%` }}>{children}</Box>
    </Box>
  )
}

/** A key drawn as a keycap, for the controls legend. */
export function Key({ children }: { children: ReactNode }) {
  return (
    <Box
      component="kbd"
      sx={{ display: 'inline-block', minWidth: ui(18), px: 0.5, py: '1px', mx: 0.25, textAlign: 'center', fontFamily: 'inherit', fontSize: ui(10), lineHeight: 1.4, color: 'text.primary', bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderBottomWidth: 2, borderRadius: '4px' }}
    >
      {children}
    </Box>
  )
}

/** What each key does, as keycaps. */
export function ControlsLegend() {
  const items: [ReactNode, string][] = [
    [<><Key>←</Key><Key>↑</Key><Key>↓</Key><Key>→</Key></>, 'Move'],
    [<Key>X</Key>, 'A'],
    [<Key>Z</Key>, 'B'],
    [<><Key>A</Key><Key>S</Key></>, 'L / R'],
    [<Key>Enter</Key>, 'Start'],
    [<Key>Shift</Key>, 'Select'],
    [<Key>P</Key>, 'Pause'],
    [<><Key>,</Key><Key>.</Key></>, 'Step back / on'],
    [<><Key>−</Key><Key>+</Key></>, 'Zoom'],
  ]
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', columnGap: 2, rowGap: 0.5, color: 'text.secondary', fontSize: ui(11) }}>
      {items.map(([keys, does]) => (
        <Box key={does} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>{keys}<span>{does}</span></Box>
      ))}
    </Box>
  )
}

/** A thin divider between groups of the toolbar. */
export function Divider() {
  return <Box sx={{ width: '1px', alignSelf: 'stretch', my: 0.5, bgcolor: 'divider' }} />
}
