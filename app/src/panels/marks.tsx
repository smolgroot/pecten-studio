// Outlines on the spots the build reported, and the scroll to the one just clicked in
// Problems (US-033).
import Box from '@mui/material/Box'
import { useEffect, useRef } from 'react'
import { colours } from '../colours.ts'
import { marksFor } from '../problemlink.ts'
import { selectionKey, useStudio } from '../store.ts'
import type { Selection } from '../store.ts'

/**
 * Goes inside an editor's picture, which is positioned and drawn at `zoom`. `onReveal`
 * hears which spot was clicked, once it is scrolled to.
 */
export function ProblemMarks({ selection, zoom, entities, onReveal }: {
  selection: Selection
  zoom: number
  entities?: ReadonlyArray<{ x: number; y: number }>
  onReveal?: (at: { entity?: number }) => void
}) {
  const problems = useStudio((s) => s.bundle?.problems)
  const spot = useStudio((s) => (s.spot?.key === selectionKey(selection) ? s.spot : null))
  const marks = marksFor(problems ?? [], selection, entities)
  const wanted = spot ? marks.findIndex((m) => JSON.stringify(m.at) === JSON.stringify(spot.at)) : -1
  const elements = useRef<(HTMLDivElement | null)[]>([])
  useEffect(() => {
    if (wanted < 0) return
    // After the tab is in front and the editor has set itself up for the document.
    const timer = setTimeout(() => {
      elements.current[wanted]?.scrollIntoView({ block: 'center', inline: 'center' })
      onReveal?.(marks[wanted]!.at)
      useStudio.getState().clearSpot()
    }, 60)
    return () => clearTimeout(timer)
  }, [spot?.n, wanted]) // eslint-disable-line react-hooks/exhaustive-deps
  return marks.map((m, i) => (
    <Box
      key={i}
      ref={(element: HTMLDivElement | null) => {
        elements.current[i] = element
      }}
      role="img"
      aria-label={m.title}
      sx={{ position: 'absolute', pointerEvents: 'none', left: m.x * zoom, top: m.y * zoom, width: m.w * zoom, height: m.h * zoom, outline: `2px solid ${colours.error}`, boxShadow: '0 0 0 4px rgba(0,0,0,0.6)' }}
    />
  ))
}
