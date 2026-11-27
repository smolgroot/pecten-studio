import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { TOOLS, toolName } from '../src/tools.ts'

// The panel switch is React and is not loaded here: its source is read instead.
const panel = readFileSync(new URL('../src/panels/tools.tsx', import.meta.url), 'utf8')
/** The body of a top-level function of the panel. */
const body = (name: string) => {
  const start = panel.indexOf(`function ${name}(`)
  return start < 0 ? '' : panel.slice(start, panel.indexOf('\n}\n', start))
}

describe('the Tools gallery', () => {
  it('has a card for the background pixelizer', () => {
    expect(TOOLS.map((t) => t.id)).toContain('bg-pixelizer')
    expect(toolName('bg-pixelizer')).toBe('Background pixelizer')
  })

  it('opens every tool it has a card for, and shows each one a preview', () => {
    for (const { id } of TOOLS) {
      expect(body('ToolView'), `ToolView opens ${id}`).toContain(`id === '${id}'`)
      // The tileset generator's card is the preview every other id falls back to.
      if (id !== 'tileset-generator') expect(body('ToolPreview'), `ToolPreview draws ${id}`).toContain(`id === '${id}'`)
    }
  })
})
