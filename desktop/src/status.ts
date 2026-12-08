// A project page's status as the main process accepts it, and what the tab strip may do with it.
// No Electron here, so it can be tested without it.
import type { PageStatus, RomAction } from './protocol.ts'

// Generous, so the tab strip can show a message in full; only a runaway page is cut.
const LONGEST = 10_000

const count = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0)
const text = (value: unknown, max = LONGEST) => (typeof value === 'string' ? value.slice(0, max) : null)

/** A page's status, kept to the expected shape: it comes from the page, which the project controls. */
export function readPageStatus(value: unknown): PageStatus | null {
  if (!value || typeof value !== 'object') return null
  const status = value as Record<string, unknown>
  const agent = status.agent && typeof status.agent === 'object' ? (status.agent as Record<string, unknown>) : null
  const rom = status.rom && typeof status.rom === 'object' ? (status.rom as Record<string, unknown>) : null
  const tone = rom?.tone === 'ok' || rom?.tone === 'warning' ? rom.tone : 'quiet'
  const action = rom?.action === 'build' || rom?.action === 'patch' ? rom.action : null
  return {
    initialised: status.initialised === true,
    errors: count(status.errors),
    warnings: count(status.warnings),
    saveError: text(status.saveError),
    agent: agent ? { tool: text(agent.tool, 100) ?? '', summary: text(agent.summary) ?? '', failed: agent.failed === true } : null,
    offline: text(status.offline, 100),
    rom: rom ? { text: text(rom.text) ?? '', detail: text(rom.detail) ?? '', tone, action, mode: rom.mode === 'release' ? 'release' : 'dev', busy: rom.busy === true } : null,
  }
}

/** Whether the tab strip may ask this page for an action: only the one its ROM state offers now. */
export function allowsRomAction(page: PageStatus | null, action: unknown): action is RomAction {
  return !!page?.rom?.action && !page.rom.busy && page.rom.action === action
}

/** A message's first sentence and the rest, which may be cut to fit. */
export function splitFirstSentence(message: string): [string, string] {
  const end = /[.!?](?=\s)|(?=\n)/.exec(message)
  if (!end) return [message, '']
  const at = end.index + end[0].length
  return [message.slice(0, at), message.slice(at).trim()]
}
