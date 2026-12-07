// What a project page gets from the desktop app: telling the tab strip what its top bar would show,
// and hearing the menu's Close Document and the tab strip's Build and Patch.
import { contextBridge, ipcRenderer } from 'electron'
import { CLOSE_DOCUMENT, ROM_ACTION } from './protocol.ts'
import type { PageBridge, RomAction } from './protocol.ts'

const bridge: PageBridge = {
  status: (status) => ipcRenderer.send('page-status', status),
  onCloseDocument: (listener) => {
    // The page gets no IPC event object, only the call.
    const handler = () => listener()
    ipcRenderer.on(CLOSE_DOCUMENT, handler)
    return () => void ipcRenderer.off(CLOSE_DOCUMENT, handler)
  },
  onRomAction: (listener) => {
    const handler = (_event: unknown, action: RomAction) => listener(action)
    ipcRenderer.on(ROM_ACTION, handler)
    return () => void ipcRenderer.off(ROM_ACTION, handler)
  },
}
contextBridge.exposeInMainWorld('pectenPage', bridge)
