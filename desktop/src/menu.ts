// The application menu. Only Electron's types are used here, so the template can be tested without it.

/** What the menu's items do. */
export interface MenuActions {
  openFolder: () => void
  /** Closes the document tab in front in the active project, as in a code editor. */
  closeDocument: () => void
  /** Moves through the items opened in the active project, as a browser's buttons do. */
  back: () => void
  forward: () => void
  closeProject: () => void
  nextProject: () => void
  previousProject: () => void
  copyEndpoint: () => void
  reloadPages: () => void
  /** Dismisses the agent's message of the project on screen. */
  dismissAgent: () => void
  zoomIn: () => void
  zoomOut: () => void
  actualSize: () => void
  /** Moves the keyboard from the page to the tab bar, or back. */
  switchFocus: () => void
}

export function menuTemplate(actions: MenuActions, options: { devTools: boolean; mac: boolean }): Electron.MenuItemConstructorOptions[] {
  return [
    {
      label: 'File',
      submenu: [
        { label: 'Open Folder…', accelerator: 'CmdOrCtrl+O', click: actions.openFolder },
        { type: 'separator' },
        // Ctrl+W closes a document because that is what it does in a code editor; the project needs Shift.
        { label: 'Close Document', accelerator: 'CmdOrCtrl+W', click: actions.closeDocument },
        { label: 'Close Project', accelerator: 'CmdOrCtrl+Shift+W', click: actions.closeProject },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'Project',
      submenu: [
        { label: 'Next Project', accelerator: 'Ctrl+Tab', click: actions.nextProject },
        { label: 'Previous Project', accelerator: 'Ctrl+Shift+Tab', click: actions.previousProject },
        { type: 'separator' },
        { label: 'Copy MCP Endpoint', click: actions.copyEndpoint },
      ],
    },
    {
      label: 'View',
      // No Edit menu: its Undo would take Ctrl+Z away from the editors.
      submenu: [
        // On macOS, Option+Left moves by a word in a text field, so the keys differ there.
        { label: 'Back', accelerator: options.mac ? 'Cmd+[' : 'Alt+Left', click: actions.back },
        { label: 'Forward', accelerator: options.mac ? 'Cmd+]' : 'Alt+Right', click: actions.forward },
        // The tab bar and the page are separate views, so Tab cannot cross between them.
        { label: 'Switch Between Tab Bar and Page', accelerator: 'F6', click: actions.switchFocus },
        { type: 'separator' },
        // Not Electron's zoom roles: they zoom only the view with the focus, and the tab bar is a view of its own.
        { label: 'Zoom In', accelerator: 'CmdOrCtrl+=', click: actions.zoomIn },
        { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: actions.zoomOut },
        { label: 'Actual Size', accelerator: 'CmdOrCtrl+0', click: actions.actualSize },
        { type: 'separator' },
        { label: 'Reload Projects', click: actions.reloadPages },
        { label: 'Dismiss Agent Message', accelerator: 'CmdOrCtrl+Shift+M', click: actions.dismissAgent },
        { role: 'togglefullscreen' },
        ...(options.devTools ? [{ role: 'toggleDevTools' } as const] : []),
      ],
    },
  ]
}
