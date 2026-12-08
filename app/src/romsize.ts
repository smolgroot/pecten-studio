// The Build panel's line on where a ROM's bytes go: see design/US-032.md.
import type { RomBreakdown } from '@pecten-studio/core'
import { formatSize } from './size.ts'

const PARTS = [
  ['graphics', 'graphics'],
  ['levels', 'levels'],
  ['music', 'music and sound'],
  ['code', 'code and other'],
] as const

export function breakdownLine(mode: 'dev' | 'release', breakdown: RomBreakdown): string {
  const total = PARTS.reduce((sum, [key]) => sum + breakdown[key], 0)
  const parts = PARTS.map(([key, label]) => {
    const share = total ? (breakdown[key] / total) * 100 : 0
    return `${label} ${formatSize(breakdown[key])} (${share > 0 && share < 0.5 ? '<1' : Math.round(share)}%)`
  })
  return `${mode} ROM · ${formatSize(total)}: ${parts.join(', ')}`
}
