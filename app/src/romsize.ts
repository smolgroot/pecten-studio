// The Build panel's line on where a ROM's bytes go: see design/US-032.md.
import type { RomBreakdown } from '@pecten-studio/core'

const PARTS = [
  ['graphics', 'graphics'],
  ['levels', 'levels'],
  ['music', 'music and sound'],
  ['code', 'code and other'],
] as const

function bytes(n: number): string {
  if (n < 1024) return `${n} bytes`
  const [value, unit] = n < 1024 * 1024 ? [n / 1024, 'KB'] : [n / (1024 * 1024), 'MB']
  return `${value.toLocaleString('en-GB', { maximumFractionDigits: 1 })} ${unit}`
}

export function breakdownLine(mode: 'dev' | 'release', breakdown: RomBreakdown): string {
  const total = PARTS.reduce((sum, [key]) => sum + breakdown[key], 0)
  const parts = PARTS.map(([key, label]) => {
    const share = total ? (breakdown[key] / total) * 100 : 0
    return `${label} ${bytes(breakdown[key])} (${share > 0 && share < 0.5 ? '<1' : Math.round(share)}%)`
  })
  return `${mode} ROM · ${bytes(total)}: ${parts.join(', ')}`
}
