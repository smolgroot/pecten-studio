// What a project page gets from the desktop app: telling the tab strip what its top bar would show,
// and hearing the menu's Close Document and the dismissal of an agent's message.
import { contextBridge, ipcRenderer } from 'electron'
import { CLOSE_DOCUMENT, DISMISS_AGENT } from './protocol.ts'
import type { PageBridge } from './protocol.ts'

/** Calls the listener on each of these messages from the main process. */
function on(channel: string, listener: () => void): () => void {
  // The page gets no IPC event object, only the call.
  const handler = () => listener()
  ipcRenderer.on(channel, handler)
  return () => void ipcRenderer.off(channel, handler)
}

const bridge: PageBridge = {
  status: (status) => ipcRenderer.send('page-status', status),
  onCloseDocument: (listener) => on(CLOSE_DOCUMENT, listener),
  onDismissAgent: (listener) => on(DISMISS_AGENT, listener),
}
contextBridge.exposeInMainWorld('pectenPage', bridge)
