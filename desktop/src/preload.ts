// The only desktop abilities the shell page gets. Project pages get page-preload.ts.
import { contextBridge, ipcRenderer } from 'electron'
import { FOCUS_TABS } from './protocol.ts'
import type { ShellBridge, ShellState } from './protocol.ts'

const bridge: ShellBridge = {
  onState: (listener) => {
    ipcRenderer.on('state', (_event, state: ShellState) => listener(state))
    ipcRenderer.send('shell-ready')
  },
  openFolder: () => ipcRenderer.send('open-folder'),
  open: (root) => ipcRenderer.send('open', root),
  activate: (root) => ipcRenderer.send('activate', root),
  close: (root, keepFocus) => ipcRenderer.send('close', root, keepFocus),
  restart: (root) => ipcRenderer.send('restart', root),
  forget: (root) => ipcRenderer.send('forget', root),
  dismissAgent: () => ipcRenderer.send('dismiss-agent'),
  romAction: (root, action) => ipcRenderer.send('rom-action', root, action),
  onFocusTabs: (listener) => {
    const handler = () => listener()
    ipcRenderer.on(FOCUS_TABS, handler)
    return () => void ipcRenderer.off(FOCUS_TABS, handler)
  },
  resize: (height) => ipcRenderer.send('resize', height),
}
contextBridge.exposeInMainWorld('pecten', bridge)
