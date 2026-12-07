// The interface's colours, written once. The theme is built from them; code that cannot
// take a theme (a canvas, the desktop's main process) reads them here. Plain values with
// no imports, so the main process stays small. Colours of the game's art are not here.
export const colours = {
  /** Surfaces, from the tab bar up to panels. */
  bar: '#141414',
  sunken: '#161616',
  field: '#191919',
  page: '#1c1c1c',
  paper: '#262626',
  text: '#e6e6e6',
  textSecondary: '#9a9a9a',
  /** The accent: keyboard focus, selection and links. */
  focus: '#4c9ffe',
  error: '#ff6369',
  /** A filled error button under the pointer. */
  errorHover: '#f2555a',
  warning: '#f5a524',
  success: '#5ee27a',
  /** Lines between areas. */
  divider: '#3a3a3a',
  /** The edges of buttons and fields: 3:1 on every surface. */
  edge: '#7a7a7a',
  scrollbar: '#4a4a4a',
  scrollbarHover: '#6a6a6a',
  /** The panels' tab chips. */
  tab: { text: '#c4c4c4', hidden: '#8a8a8a', hover: '#2c2c2c', hoverText: '#d0d0d0', active: '#383838', activeText: '#f2f2f2' },
} as const
