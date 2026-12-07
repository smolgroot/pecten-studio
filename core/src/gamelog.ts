// What a game prints through mGBA's debug registers (US-025), as the emulator core
// hands it over: shared by the Play panel and `run_rom`.

/** mGBA's levels, worst first: a line's level digit indexes this. */
export const LOG_LEVELS = ['fatal', 'error', 'warning', 'info', 'debug'] as const
export type LogLevel = (typeof LOG_LEVELS)[number]

export interface LogLine {
  /** The frame it was printed on, counted from power-on: the first frame run is 1. */
  frame: number
  level: LogLevel
  text: string
}

/** What reading the log needs from the emulator. Both are missing from cores older than US-025. */
export interface Loggable {
  set_debug_log_enabled?(enabled: boolean): void
  take_debug_log?(): string[]
}

/** The lines printed since the last call, as printed on `frame`. */
export function takeLog(core: Loggable, frame: number): LogLine[] {
  return (core.take_debug_log?.() ?? []).map((raw) => ({ frame, level: LOG_LEVELS[Number(raw[0])] ?? 'info', text: raw.slice(1) }))
}

/** "frame 12: text", with the level when it is not an ordinary line. Further lines of a message are indented under it. */
export function formatLogLine({ frame, level, text }: LogLine): string {
  return `frame ${frame}${level === 'info' ? '' : ` [${level}]`}: ${text.replaceAll('\n', '\n  ')}`
}
