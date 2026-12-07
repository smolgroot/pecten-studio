// A page of themed controls for focusring.test.ts, with the studio's own style sheets.
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Chip from '@mui/material/Chip'
import CssBaseline from '@mui/material/CssBaseline'
import IconButton from '@mui/material/IconButton'
import InputBase from '@mui/material/InputBase'
import ListItemButton from '@mui/material/ListItemButton'
import Slider from '@mui/material/Slider'
import Tab from '@mui/material/Tab'
import Tabs from '@mui/material/Tabs'
import ToggleButton from '@mui/material/ToggleButton'
import { ThemeProvider } from '@mui/material/styles'
import { createRoot } from 'react-dom/client'
import { theme } from '../src/theme.ts'
import 'dockview-react/dist/styles/dockview.css'
import '../src/styles.css'

createRoot(document.getElementById('root')!).render(
  <ThemeProvider theme={theme}>
    <CssBaseline />
    <Button id="button" variant="contained">Build</Button>
    <IconButton id="icon">+</IconButton>
    <ListItemButton id="row">Room</ListItemButton>
    <Tabs value={0}><Tab id="tab" label="Log" /></Tabs>
    <ToggleButton id="toggle" value="dev">Dev</ToggleButton>
    <Chip id="chip" label="16 px" clickable />
    <ButtonBase id="header" data-focus-inset>Layers</ButtonBase>
    <button id="plain">Fit</button>
    <div id="shelltab" role="tab" tabIndex={0}>sample</div>
    <input id="check" type="checkbox" />
    <div className="dockview-theme-dark"><div id="docktab" className="dv-tab" role="tab" tabIndex={0}>Play</div></div>
    <div id="list" role="listbox" tabIndex={0}><div id="option" role="option" aria-selected>Slime</div></div>
    <Slider aria-label="Volume" defaultValue={5} />
    <InputBase inputProps={{ id: 'text' }} />
  </ThemeProvider>,
)
