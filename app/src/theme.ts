import { createTheme } from '@mui/material/styles'
import { colours } from './colours.ts'

declare module '@mui/material/styles' {
  interface TypeBackground {
    bar: string
    sunken: string
    field: string
  }
  interface Palette {
    focus: string
    edge: string
    tab: Record<keyof typeof colours.tab, string>
  }
  interface PaletteOptions {
    focus?: string
    edge?: string
    tab?: Record<keyof typeof colours.tab, string>
  }
}

/** The tokens the style sheet uses, as CSS variables. */
const variables = {
  '--studio-page': colours.page,
  '--studio-paper': colours.paper,
  '--studio-text': colours.text,
  '--studio-text-secondary': colours.textSecondary,
  '--studio-focus': colours.focus,
  '--studio-divider': colours.divider,
  '--studio-scrollbar': colours.scrollbar,
  '--studio-scrollbar-hover': colours.scrollbarHover,
  '--studio-tab-text': colours.tab.text,
  '--studio-tab-hidden': colours.tab.hidden,
  '--studio-tab-hover': colours.tab.hover,
  '--studio-tab-hover-text': colours.tab.hoverText,
  '--studio-tab-active': colours.tab.active,
  '--studio-tab-active-text': colours.tab.activeText,
}

/** The whole interface is drawn at this factor of its base size (12 px type, 4 px spacing). */
export const UI_SCALE = 1.25
/** A base-size measure in pixels at the interface scale. */
export const ui = (n: number): number => Math.round(n * UI_SCALE)
/** Heights of the bars and rows, and the icon size, at the interface scale. */
export const BAR = { top: ui(30), tool: ui(28), row: ui(22), touchRow: 40, icon: ui(15), input: ui(22), activity: ui(36) } as const

// What takes a ring from the keyboard. Text fields are left out: a click focuses them visibly too, and
// they show it on their border. So are the boxes a dialog or menu focuses by itself.
const FOCUSED = ':is(.Mui-focusVisible, :focus-visible:where(:not(input, textarea, select, [contenteditable], [role=dialog], [role=presentation], [role=menu]), input:is([type=checkbox], [type=radio], [type=color], [type=range], [type=file])))'
// Controls that fill their bar or scrolling box, where a ring outside would be cut off.
const INSET = ':is([role=tab], [role=option], [role=listbox], [role^=menuitem], .MuiListItemButton-root, [data-focus-inset])'

/** Neutral greys, small type, tight spacing: the look of an image editor's panels. */
export const theme = createTheme({
  palette: {
    mode: 'dark',
    primary: { main: colours.focus },
    error: { main: colours.error, dark: colours.errorHover, contrastText: colours.page },
    warning: { main: colours.warning },
    success: { main: colours.success },
    background: { default: colours.page, paper: colours.paper, bar: colours.bar, sunken: colours.sunken, field: colours.field },
    text: { primary: colours.text, secondary: colours.textSecondary },
    divider: colours.divider,
    focus: colours.focus,
    edge: colours.edge,
    tab: colours.tab,
  },
  shape: { borderRadius: 6 },
  spacing: 4 * UI_SCALE,
  typography: {
    fontSize: ui(12),
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
    body1: { fontSize: ui(12) },
    body2: { fontSize: ui(11) },
    caption: { fontSize: ui(10) },
    button: { fontSize: ui(11), textTransform: 'none' },
    h6: { fontSize: ui(16) },
  },
  components: {
    // No lightening of raised surfaces: menus keep the panel colour the text colours are checked on.
    MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
    MuiOutlinedInput: { styleOverrides: { notchedOutline: { borderColor: colours.edge } } },
    MuiChip: { styleOverrides: { root: { '&.MuiChip-outlined': { borderColor: colours.edge } } } },
    MuiToggleButton: { styleOverrides: { root: { borderColor: colours.edge } } },
    // Without the ripple, MUI draws no focus indicator. `html` outranks the `outline: 0` of its components.
    MuiButtonBase: { defaultProps: { disableRipple: true } },
    MuiCssBaseline: {
      styleOverrides: ({ palette }) => ({
        ':root': variables,
        [`html ${FOCUSED}`]: { outline: `2px solid ${palette.primary.main}`, outlineOffset: 1 },
        [`html ${INSET}${FOCUSED}`]: { outlineOffset: -2 },
        // A list that keeps the focus itself also rings its chosen row.
        'html [role=listbox]:focus-visible [aria-selected=true]': { outline: `2px solid ${palette.primary.main}`, outlineOffset: -2 },
        // The dock's own 1 px grey line would cover half the ring.
        'html .dv-tab:focus-visible::after': { outline: 'none !important' },
      }),
    },
    MuiIconButton: { defaultProps: { size: 'small' }, styleOverrides: { root: { borderRadius: 6, padding: ui(3) } } },
    MuiSvgIcon: { styleOverrides: { root: { fontSize: ui(15) } } },
    MuiTextField: { defaultProps: { size: 'small', variant: 'outlined' } },
    MuiList: { defaultProps: { dense: true, disablePadding: true } },
    MuiListItemButton: { styleOverrides: { root: { paddingTop: 1, paddingBottom: 1, borderRadius: 4 } } },
    MuiButton: { defaultProps: { size: 'small', disableElevation: true }, styleOverrides: { root: { borderRadius: 6 }, outlined: { borderColor: colours.edge } } },
    MuiDialog: { styleOverrides: { paper: { borderRadius: 10, border: `1px solid ${colours.divider}` } } },
    MuiTooltip: { defaultProps: { arrow: true, enterDelay: 400 }, styleOverrides: { tooltip: { fontSize: ui(10) } } },
    MuiTab: { styleOverrides: { root: { fontSize: ui(11) } } },
    MuiDialogTitle: { styleOverrides: { root: { fontSize: ui(14), padding: `${ui(12)}px ${ui(16)}px` } } },
  },
})
