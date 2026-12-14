// The items opened lately, newest first, for the finder (US-137). Kept per project folder
// in the browser, so a reload does not forget them.
const LIMIT = 20
const storageKey = (folder: string) => `pecten-studio:recent:${folder}`

/** The list with `key` opened. `replace` takes the newest one's place, as it does in the address. */
export function opened(recent: readonly string[], key: string, replace = false): string[] {
  return [key, ...(replace ? recent.slice(1) : recent).filter((other) => other !== key)].slice(0, LIMIT)
}

/** What was opened since the page loaded, then what the browser kept from before. */
export function withSavedRecent(folder: string, recent: readonly string[]): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey(folder)) ?? '[]')
    const keys = Array.isArray(saved) ? saved.filter((key): key is string => typeof key === 'string') : []
    return [...new Set([...recent, ...keys])].slice(0, LIMIT)
  } catch {
    return [...recent]
  }
}

export function saveRecent(folder: string, recent: readonly string[]): void {
  try { localStorage.setItem(storageKey(folder), JSON.stringify(recent)) } catch { /* storage unavailable */ }
}
