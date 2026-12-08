// How both preload scripts let a page hear the main process.
import { ipcRenderer } from 'electron'

/** Calls the listener on each of these messages from the main process; returns a function that stops it. */
export function on<Args extends unknown[]>(channel: string, listener: (...args: Args) => void): () => void {
  // The page gets no IPC event object, only what was sent.
  const handler = (_event: unknown, ...args: unknown[]) => listener(...(args as Args))
  ipcRenderer.on(channel, handler)
  return () => void ipcRenderer.off(channel, handler)
}
