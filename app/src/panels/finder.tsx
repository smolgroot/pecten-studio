// The finder (US-137): a box over the page that opens anything in the project by name, as a
// code editor's does. What it finds and in what order is in ../finder.ts.
import AudiotrackIcon from '@mui/icons-material/Audiotrack'
import CategoryOutlinedIcon from '@mui/icons-material/CategoryOutlined'
import DirectionsRunIcon from '@mui/icons-material/DirectionsRun'
import GridOnIcon from '@mui/icons-material/GridOn'
import MapOutlinedIcon from '@mui/icons-material/MapOutlined'
import SearchIcon from '@mui/icons-material/Search'
import Box from '@mui/material/Box'
import Dialog from '@mui/material/Dialog'
import IconButton from '@mui/material/IconButton'
import InputBase from '@mui/material/InputBase'
import Typography from '@mui/material/Typography'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { create } from 'zustand'
import { findItems, finderItems, isFindKey, isMac, recentItems } from '../finder.ts'
import type { FinderItem, FinderMatch } from '../finder.ts'
import { selectionKey, useStudio } from '../store.ts'
import { BAR, ui } from '../theme.ts'
import { TypePicture } from './entities.tsx'
import { ActivityButton, AssetIcon, SHORTCUTS, iconSx, roomSx, spriteSx, tilesetSx } from './panels.tsx'

/** Rows drawn at most: past these, typing another letter is quicker than scrolling. */
const SHOWN = 50
const LIST_ID = 'finder-results'
const optionId = (index: number) => `finder-result-${index}`

const useFinder = create<{ isOpen: boolean }>(() => ({ isOpen: false }))
const openFinder = () => useFinder.setState({ isOpen: true })

/** Opens the finder: on the activity bar, or with `touch` at the end of a phone's tabs. */
export function FinderButton({ touch = false }: { touch?: boolean }) {
  const title = `Find by name (${isMac() ? '⌘F' : 'Ctrl+F'})`
  if (!touch) return <ActivityButton title={title} active={false} onClick={openFinder}><SearchIcon /></ActivityButton>
  return <IconButton aria-label={title} onClick={openFinder} sx={{ flexShrink: 0, width: 44, height: 44 }}><SearchIcon /></IconButton>
}

/** Listens for the key, and shows the box while it is open. */
export function Finder() {
  const isOpen = useFinder((s) => s.isOpen)
  useEffect(() => {
    const mac = isMac()
    const onKey = (event: KeyboardEvent) => {
      if (!isFindKey(event, mac)) return
      // Always, so the browser's own find bar never opens over the box.
      event.preventDefault()
      openFinder()
    }
    // Before the page's own handlers, so it works from any field or editor.
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      useFinder.setState({ isOpen: false })
    }
  }, [])
  return isOpen ? <FinderBox /> : null
}

function FinderBox() {
  const docs = useStudio((s) => s.bundle!.docs)
  const assets = useStudio((s) => s.bundle!.assets)
  const recent = useStudio((s) => s.recent)
  const openKey = useStudio((s) => (s.sound ? `${s.sound.kind}:${s.sound.id}` : selectionKey(s.selection)))
  const [typed, setTyped] = useState('')
  const [active, setActive] = useState(0)
  const list = useRef<HTMLDivElement>(null)

  const items = useMemo(() => finderItems(docs, assets), [docs, assets])
  const searching = typed.trim() !== ''
  const found = useMemo(
    (): FinderMatch[] => (searching ? findItems(typed, items) : recentItems(recent, items, openKey).map((item) => ({ item, on: 'label', positions: [] }))),
    [searching, typed, items, recent, openKey],
  )
  const rows = found.slice(0, SHOWN)
  // The project can change on disk while the box is open and leave fewer rows.
  const current = Math.min(active, rows.length - 1)

  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [current, rows.length])

  const close = () => useFinder.setState({ isOpen: false })
  const pick = ({ target }: FinderItem) => {
    // Closed first, which gives the focus back: if that came after, the dock would bring
    // the tab that had the focus forward again.
    flushSync(close)
    const { show, showSound } = useStudio.getState()
    if ('sound' in target) showSound(target.sound)
    else show(target.selection)
  }
  const onKeyDown = (event: ReactKeyboardEvent) => {
    // An input method is still composing: the keys are its own.
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (rows.length) setActive((current + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (rows[current]) pick(rows[current].item)
    }
  }

  const message = !searching
    ? rows.length ? 'Opened recently' : 'Type part of a name, an id or a file path.'
    : !found.length ? `Nothing is called “${typed.trim()}”.`
      : found.length > SHOWN ? `The first ${SHOWN} of ${found.length} results` : `${found.length} ${found.length === 1 ? 'result' : 'results'}`

  return (
    <Dialog
      open
      onClose={close}
      transitionDuration={0}
      slotProps={{
        // Dark and out of focus, so a busy map or tileset does not compete with the results.
        backdrop: { sx: { bgcolor: 'rgba(0, 0, 0, 0.65)', backdropFilter: 'blur(6px)' } },
        paper: { 'aria-label': 'Finder', sx: { m: 2, mt: { xs: 2, md: '10vh' }, width: 'min(640px, calc(100% - 20px))', maxWidth: 'none', maxHeight: '70vh' } },
      }}
      sx={{ '& .MuiDialog-container': { alignItems: 'flex-start' } }}
    >
      <InputBase
        autoFocus
        fullWidth
        value={typed}
        placeholder="Find a room, sprite, sound or file"
        onChange={(event) => { setTyped(event.target.value); setActive(0) }}
        onKeyDown={onKeyDown}
        startAdornment={<SearchIcon sx={iconSx} />}
        slotProps={{
          input: {
            role: 'combobox',
            'aria-label': 'Find by name',
            'aria-autocomplete': 'list',
            'aria-expanded': rows.length > 0,
            'aria-controls': LIST_ID,
            'aria-activedescendant': rows.length ? optionId(current) : undefined,
            autoComplete: 'off',
            spellCheck: false,
          },
        }}
        sx={{ flexShrink: 0, px: 2, minHeight: { xs: 44, md: ui(34) }, borderBottom: 1, borderColor: 'divider' }}
      />
      <Typography role="status" variant="body2" sx={{ flexShrink: 0, px: 2, py: 0.75, color: 'text.secondary' }}>{message}</Typography>
      <Box ref={list} id={LIST_ID} role="listbox" aria-label="Results" sx={{ overflowY: 'auto', minHeight: 0 }}>
        {rows.map(({ item, on, positions }, index) => (
          <Box
            key={item.key}
            id={optionId(index)}
            role="option"
            aria-selected={index === current}
            // The focus stays in the field, so Escape and the arrows keep working.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => pick(item)}
            sx={{
              display: 'flex', alignItems: 'center', px: 2, minHeight: { xs: BAR.touchRow, md: ui(26) }, cursor: 'pointer',
              '&:hover': { bgcolor: 'action.hover' },
              '&[aria-selected=true]': { bgcolor: 'action.selected', boxShadow: 'inset 3px 0 0 var(--studio-focus)' },
            }}
          >
            <ItemIcon item={item} />
            <Typography noWrap sx={{ flexShrink: 0, maxWidth: '60%' }}>{on === 'label' ? <Marked text={item.label} positions={positions} /> : item.label}</Typography>
            <Typography noWrap variant="body2" sx={{ flex: 1, minWidth: 0, mx: 2, color: 'text.secondary' }}>
              {on !== 'label' ? <Marked text={on} positions={positions} /> : 'selection' in item.target && item.target.selection.kind === 'asset' ? item.target.selection.id : null}
            </Typography>
            <Typography noWrap variant="body2" sx={{ flexShrink: 0, color: 'text.secondary' }}>{item.kindLabel}</Typography>
          </Box>
        ))}
      </Box>
    </Dialog>
  )
}

/** The text with the letters that matched picked out, by weight as well as colour. */
function Marked({ text, positions }: { text: string; positions: number[] }) {
  const parts: ReactNode[] = []
  let at = 0
  for (let i = 0; i < positions.length; i++) {
    const start = positions[i]!
    while (positions[i + 1] === positions[i]! + 1) i++
    const end = positions[i]! + 1
    parts.push(text.slice(at, start), <Box key={start} component="mark" sx={{ bgcolor: 'transparent', color: 'primary.main', fontWeight: 700 }}>{text.slice(start, end)}</Box>)
    at = end
  }
  return <>{parts}{text.slice(at)}</>
}

/** The same icon the item has in the Project panel. */
function ItemIcon({ item: { target } }: { item: FinderItem }) {
  const docs = useStudio((s) => s.bundle!.docs)
  if ('sound' in target) return <AudiotrackIcon sx={iconSx} />
  const { kind, id } = target.selection
  if (kind === 'room') return <MapOutlinedIcon sx={roomSx} />
  if (kind === 'tileset') return <GridOnIcon sx={tilesetSx} />
  if (kind === 'sprite') return <DirectionsRunIcon sx={spriteSx} />
  if (kind === 'asset') return <AssetIcon path={id!} />
  const type = kind === 'entities' && id ? docs.project?.entityTypes.find((t) => t.id === id) : undefined
  if (type) return <Box sx={{ mr: 1.5, flexShrink: 0, display: 'flex' }}><TypePicture type={type} sprite={type.sprite ? docs.sprites[type.sprite] : undefined} size={18} /></Box>
  const Icon = SHORTCUTS.find((s) => s.selection.kind === kind)?.Icon ?? CategoryOutlinedIcon
  return <Icon sx={iconSx} />
}
