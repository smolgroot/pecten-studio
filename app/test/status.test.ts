import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ProblemCounts, TabMarker } from '../src/status.tsx'
import type { TabMarkerProps } from '../src/status.tsx'

const marker = (props: Partial<TabMarkerProps>) => renderToStaticMarkup(createElement(TabMarker, { status: 'ready', error: null, build: 'idle', ...props }))
// MUI names each icon's SVG after the icon.
const shape = (html: string) => html.match(/data-testid="(\w+)Icon"/)?.[1] ?? null
const label = (html: string) => html.match(/aria-label="([^"]*)"/)?.[1] ?? null

describe('a project tab marker', () => {
  it.each<[string, Partial<TabMarkerProps>, string, string]>([
    ['starting', { status: 'starting' }, 'Autorenew', 'Starting'],
    ['building', { build: 'running' }, 'Autorenew', 'Building'],
    ['a passed build', { build: 'ok' }, 'Check', 'Last build succeeded'],
    ['a failed build', { build: 'failed' }, 'Close', 'Last build failed'],
    ['a server that did not start', { status: 'failed', error: 'No port is free' }, 'Close', 'No port is free'],
    ['a stopped server', { status: 'stopped' }, 'Close', 'Server stopped'],
  ])('shows %s by shape and name', (_, props, icon, name) => {
    const html = marker(props)
    expect(shape(html)).toBe(icon)
    expect(label(html)).toBe(name)
    expect(html).toContain('role="img"')
  })

  it('shows nothing for a ready project that has not been built', () => {
    expect(marker({})).toBe('')
  })
})

describe('the problem counts', () => {
  const counts = (errors: number, warnings: number) => renderToStaticMarkup(createElement(ProblemCounts, { errors, warnings }))
  // What a screen reader gets: the markup without its styles and hidden parts.
  const spoken = (html: string) => html.replace(/<style[^>]*>[^<]*<\/style>/g, '').replace(/<div[^>]*aria-hidden="true".*?<\/p><\/div>/g, '').replace(/<[^>]*>/g, '')

  it.each([
    [3, 1, '3 errors, 1 warning'],
    [1, 2, '1 error, 2 warnings'],
    [0, 0, '0 errors, 0 warnings'],
  ])('reads %i and %i as one status message', (errors, warnings, message) => {
    const html = counts(errors, warnings)
    expect(html.match(/role="status"/g)).toHaveLength(1)
    expect(spoken(html)).toBe(message)
  })
})

describe('the spinner', () => {
  it('spins only when motion is not reduced', () => {
    const html = marker({ build: 'running' })
    const moving = /@media \(prefers-reduced-motion: no-preference\)\{[^{}]*\{[^{}]*animation:[^{}]*\}\}/
    expect(html).toMatch(moving)
    expect(html.replace(moving, '')).not.toMatch(/animation:/)
    expect(marker({ build: 'ok' })).not.toMatch(/animation:/)
  })
})
