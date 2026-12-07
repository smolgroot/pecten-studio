// What a project page gets from the desktop app: telling the tab strip what its top bar would show,
// hearing the menu's Close Document and the dismissal of an agent's message, and the tab strip's Build and Patch.
import { contextBridge, ipcRenderer } from 'electron'
import { on } from './listen.ts'
import { CLOSE_DOCUMENT, DISMISS_AGENT, ROM_ACTION } from './protocol.ts'
import type { PageBridge } from './protocol.ts'

const bridge: PageBridge = {
  status: (status) => ipcRenderer.send('page-status', status),
  onCloseDocument: (listener) => on(CLOSE_DOCUMENT, listener),
  onDismissAgent: (listener) => on(DISMISS_AGENT, listener),
  onRomAction: (listener) => on(ROM_ACTION, listener),
}
contextBridge.exposeInMainWorld('pectenPage', bridge)
