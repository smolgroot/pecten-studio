// The background pixelizer: a picture in (picture.tsx), framed to a background size and
// fitted tile by tile to the GBA's 16 palettes of 15 colours. The image work is in core's
// bgpixel.ts and runs in a worker (bgpixel.worker.ts).
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined'
import GridOnIcon from '@mui/icons-material/GridOn'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { BG_MAX_SIZE, BG_PALETTES, BG_PIXEL_SIZES, BG_SIZES, DEFAULT_BGPIXEL, MAX_BG_TILES, artLookup, bgSize, canAddBackground, defaultSlot, pixelizeBackground, roomBudgetWith, roomSpace, slotParallax, slugify } from '@pecten-studio/core'
import type { Background, BackgroundSlot, BgFraming, BgPixelOptions, BgPixelResult, PixelDither, PixelImage, Room } from '@pecten-studio/core'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { api } from '../api.ts'
import type { BgPixelReply, BgPixelRequest } from '../bgpixel.worker.ts'
import { Checkbox, Field, Fields, NumberInput, SelectInput, TextInput } from '../fields.tsx'
import { placeBackground } from '../placebackground.ts'
import { useStudio } from '../store.ts'
import { BAR, ui } from '../theme.ts'
import { BudgetReadout } from './budget.tsx'
import { DropZone, PictureSection, usePicture } from './picture.tsx'
import type { Source } from './picture.tsx'
import { PixelCanvas, Range, Section, canvasPng, downloadBlob, rgbaCanvas } from './toolkit.tsx'
import { GridOverlay, ToolButton, Viewport } from './views.tsx'
import { colours } from '../colours.ts'

// ---------------------------------------------------------------------------------------
// Options

const STORAGE_KEY = 'pecten-studio:bgpixel'
function loadOptions(): BgPixelOptions {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<BgPixelOptions> | null
    // Where the crop sits belongs to the picture it was set for.
    if (saved) return { ...DEFAULT_BGPIXEL, ...saved, panX: 0, panY: 0 }
  } catch { /* storage unavailable */ }
  return DEFAULT_BGPIXEL
}

const FRAMINGS: ReadonlyArray<{ value: BgFraming; label: string }> = [
  { value: 'fill', label: 'Fill (crop to the size)' },
  { value: 'fit', label: 'Fit (show it all, with bars)' },
  { value: 'stretch', label: 'Stretch (out of shape)' },
]
const DITHERS: ReadonlyArray<{ value: PixelDither; label: string }> = [
  { value: 'none', label: 'None' },
  { value: 'ordered', label: 'Ordered (pattern)' },
  { value: 'diffusion', label: 'Diffusion (Floyd–Steinberg)' },
]
const FOLDERS = [
  { value: 'assets/backgrounds', label: 'assets/backgrounds' },
  { value: 'assets', label: 'assets' },
] as const
type Folder = (typeof FOLDERS)[number]['value']

type Setter = (patch: Partial<BgPixelOptions>) => void

/** The room the result is counted with and may be added to, and where in it. */
interface Placing {
  room: string
  slot: BackgroundSlot
  parallax: Background['parallax']
}

/** The slots of a room a picture can go in: free, or in place of each background. */
function slotOptions(room: Room): Array<{ value: string; label: string }> {
  const backgrounds = room.backgrounds ?? []
  return [
    ...(canAddBackground(room) ? [{ value: 'add', label: backgrounds.length ? 'Added in front' : 'As its background' }] : []),
    ...backgrounds.map((b, i) => ({ value: String(i), label: `In place of ${b.image.split('/').pop()}` })),
  ]
}

// ---------------------------------------------------------------------------------------
// The fit, in a worker

/**
 * The result for the latest options. One job runs at a time; options that change while
 * it runs wait, and only the newest of them runs next, so dragging a slider never queues
 * up work.
 */
function usePixelized(source: Source | null, options: BgPixelOptions): { result: BgPixelResult | null; busy: boolean; error: string | null } {
  const [result, setResult] = useState<BgPixelResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const worker = useRef<Worker | null>(null)
  const latest = useRef({ source, running: false, pending: null as BgPixelOptions | null, sentKey: -1, id: 0 })
  latest.current.source = source

  const post = (message: BgPixelRequest) => worker.current?.postMessage(message)
  const send = (next: BgPixelOptions) => {
    const state = latest.current
    const current = state.source
    if (!current || !worker.current) return
    state.running = true
    state.pending = null
    if (state.sentKey !== current.key) {
      post({ kind: 'source', key: current.key, image: current.image })
      state.sentKey = current.key
    }
    post({ kind: 'job', id: ++state.id, key: current.key, options: next })
  }

  useEffect(() => {
    const created = new Worker(new URL('../bgpixel.worker.ts', import.meta.url), { type: 'module' })
    worker.current = created
    created.onmessage = (event: MessageEvent<BgPixelReply>) => {
      const state = latest.current
      state.running = false
      const reply = event.data
      // A result for a picture that has since been replaced is dropped.
      if (reply.key === state.source?.key) {
        if ('error' in reply) setError(reply.error)
        else { setResult(reply.result); setError(null) }
      }
      if (state.pending) send(state.pending)
      else setBusy(false)
    }
    created.onerror = (event) => {
      latest.current.running = false
      setBusy(false)
      setError(`The pixelizer stopped: ${event.message || 'unknown error'}.`)
    }
    return () => {
      created.terminate()
      worker.current = null
      latest.current.sentKey = -1
      latest.current.running = false
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!source) { setResult(null); return }
    setBusy(true)
    if (latest.current.running) latest.current.pending = options
    else send(options)
  }, [source, options]) // eslint-disable-line react-hooks/exhaustive-deps

  return { result: result && source ? result : null, busy, error }
}

// ---------------------------------------------------------------------------------------
// The tool

export function BackgroundPixelizer() {
  const [options, setOptions] = useState<BgPixelOptions>(loadOptions)
  const picture = usePicture('bg-pixelizer')
  const { source } = picture
  const [grid, setGrid] = useState(false)
  const narrow = !useMediaQuery('(min-width:800px)')
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(options)) } catch { /* storage unavailable */ }
  }, [options])
  const set: Setter = (patch) => setOptions((o) => ({ ...o, ...patch }))
  // A new picture starts in the middle.
  const seen = useRef(source?.key)
  useEffect(() => {
    if (source && seen.current !== source.key) {
      seen.current = source.key
      setOptions((o) => ({ ...o, panX: 0, panY: 0 }))
    }
  }, [source])

  // Count with the open room, if a room was open last.
  const docs = useStudio((s) => s.bundle?.docs)
  const art = useStudio((s) => s.bundle?.art)
  const opened = useStudio((s) => (s.selection.kind === 'room' ? s.selection.id : undefined))
  const [placing, setPlacing] = useState<Placing | null>(() => {
    const room = opened ? docs?.rooms[opened] : undefined
    return room && opened ? { room: opened, slot: defaultSlot(room), parallax: slotParallax(room, defaultSlot(room)) } : null
  })
  const room = placing ? docs?.rooms[placing.room] : undefined
  const choose = (id: string) => {
    const next = id ? docs?.rooms[id] : undefined
    setPlacing(next ? { room: id, slot: defaultSlot(next), parallax: slotParallax(next, defaultSlot(next)) } : null)
  }
  const lookup = useMemo(() => artLookup(art ?? {}), [art])
  const space = useMemo(() => (docs && placing && room ? roomSpace(docs, placing.room, lookup, placing.slot) : null), [docs, placing, room, lookup])
  // "Leave room for the tileset": the limit follows the room. Off, it is the author's.
  const [autoTiles, setAutoTiles] = useState(true)
  const limit = autoTiles ? space?.tiles ?? MAX_BG_TILES : options.tiles
  const effective = useMemo(() => ({ ...options, tiles: limit }), [options, limit])

  const { result, busy, error } = usePixelized(source, effective)
  const cost = result?.cost
  const total = docs && placing && cost && !('error' in cost) ? roomBudgetWith(docs, placing.room, lookup, cost, placing.slot) : null
  const tools = <ToolButton title="Show 8 × 8 tile grid" active={grid} disabled={!result} onClick={() => setGrid(!grid)}><GridOnIcon /></ToolButton>
  const alone = cost && !('error' in cost) && total ? ` · alone ${cost.tiles} tiles, ${cost.palettes} palettes` : ''
  const info = result ? `${result.width} × ${result.height} px${alone}${busy ? ' · working…' : ''}` : busy ? 'Working…' : ''
  const status = !cost ? null : 'error' in cost ? (
    <Box component="span" role="status" sx={{ color: 'error.main' }}>not convertible: {cost.error}</Box>
  ) : total && room ? (
    <BudgetReadout
      tiles={total.tiles}
      palettes={total.palettes}
      detail={`In ${room.name}: the ${total.tilesetTiles} tiles that the rooms drawn with its tileset use, and ${total.pictureTiles} different tiles of its backgrounds with this one (${cost.tiles} of them this one's). Palettes: ${total.tilesetPalettes} for the tileset, ${total.picturePalettes} for the backgrounds (${cost.palettes} this one's). Video memory holds ${MAX_BG_TILES} background tiles and ${BG_PALETTES} palettes.`}
    />
  ) : (
    <BudgetReadout
      tiles={cost.tiles}
      palettes={cost.palettes}
      detail={`As a room's only background: ${cost.tiles} different tiles (a tile that repeats counts once) and ${cost.palettes} palettes, counted as the build counts them. Video memory holds ${MAX_BG_TILES} background tiles and ${BG_PALETTES} palettes, shared with the room's tileset.`}
    />
  )

  return (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: narrow ? 'column' : 'row', minHeight: 0 }}>
      <Box sx={{ width: narrow ? 'auto' : ui(300), flexShrink: 0, overflow: 'auto', borderRight: narrow ? 0 : 1, borderBottom: narrow ? 1 : 0, borderColor: 'divider', bgcolor: 'background.paper', maxHeight: narrow ? '45%' : 'none' }}>
        <PictureSection picture={picture} />
        <SizeSection options={options} set={set} />
        <AdjustSection options={options} set={set} />
        <PaletteSection options={options} set={set} result={result} />
        <RoomSection placing={placing} setPlacing={setPlacing} choose={choose} />
        <TileSection options={options} set={set} auto={autoTiles} setAuto={setAutoTiles} limit={limit} space={space} room={room} />
        <SaveSection source={source} result={result} placing={placing} room={room} />
      </Box>
      <Box sx={{ flex: 1, minWidth: 0, minHeight: 0 }} onDragOver={(event) => event.preventDefault()} onDrop={picture.onDrop}>
        {source ? (
          <Viewport key={`${source.key}:${options.width}x${options.height}`} initialZoom={Math.max(1, Math.min(8, Math.floor(640 / Math.max(options.width, options.height))))} maxZoom={16} tools={tools} info={error ?? info} status={status}>
            {(zoom) => result && <Result source={source} result={result} options={options} set={set} zoom={zoom} grid={grid} />}
          </Viewport>
        ) : (
          <DropZone picture={picture} hint="Or paste one with Ctrl+V (⌘V), open a file, or pick a PNG of the game on the left. A painting, a render or a photo: it is cropped to a background size and its colours fitted tile by tile." />
        )}
      </Box>
    </Box>
  )
}

function Result({ source, result, options, set, zoom, grid }: { source: Source; result: BgPixelResult; options: BgPixelOptions; set: Setter; zoom: number; grid: boolean }) {
  const draw = useMemo(() => (canvas: HTMLCanvasElement) => {
    canvas.width = result.width
    canvas.height = result.height
    canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(result.rgba), result.width, result.height), 0, 0)
  }, [result])
  // In Fill, dragging the picture moves the crop: the pan runs −1 to 1 across what is cut off.
  const drag = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null)
  const fill = options.framing === 'fill'
  const { width: sw, height: sh } = source.image
  const scale = Math.max(result.width / sw, result.height / sh) * Math.max(1, Math.min(4, options.zoom))
  const spareX = sw - result.width / scale
  const spareY = sh - result.height / scale
  const onMove = (event: ReactPointerEvent) => {
    const start = drag.current
    if (!start) return
    // Screen pixels to source pixels, against half the spare width (a pan of 1).
    const toPan = (moved: number, spare: number) => (spare > 0.5 ? (-moved / zoom / scale) / (spare / 2) : 0)
    const clamp = (v: number) => Math.max(-1, Math.min(1, v))
    set({ panX: clamp(start.panX + toPan(event.clientX - start.x, spareX)), panY: clamp(start.panY + toPan(event.clientY - start.y, spareY)) })
  }
  const width = result.width * zoom
  const height = result.height * zoom
  return (
    <Box
      sx={{ position: 'relative', width, height, flexShrink: 0, cursor: fill ? (drag.current ? 'grabbing' : 'grab') : undefined, touchAction: fill ? 'none' : undefined }}
      title={fill ? 'Drag to move the crop' : undefined}
      onPointerDown={(event) => {
        if (!fill) return
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { x: event.clientX, y: event.clientY, panX: options.panX, panY: options.panY }
      }}
      onPointerMove={onMove}
      onPointerUp={() => { drag.current = null }}
      onPointerCancel={() => { drag.current = null }}
    >
      <PixelCanvas draw={draw} style={{ width, height }} />
      {grid && <GridOverlay stepX={8 * zoom} stepY={8 * zoom} colour="rgba(255,255,255,0.22)" />}
    </Box>
  )
}

// ---------------------------------------------------------------------------------------
// Side panel

function SizeSection({ options, set }: { options: BgPixelOptions; set: Setter }) {
  const custom = (width: number, height: number) => set(bgSize(width, height))
  return (
    <Section title="Size and framing">
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, px: 2, pt: 1.5 }}>
        {BG_SIZES.map((size) => {
          const on = options.width === size.width && options.height === size.height
          return <Chip key={size.label} label={size.label === 'Screen' ? 'Screen 240 × 160' : size.label} size="small" clickable color={on ? 'primary' : 'default'} variant={on ? 'filled' : 'outlined'} onClick={() => set({ width: size.width, height: size.height })} />
        })}
      </Box>
      <Fields>
        <Field label="Size">
          <NumberInput label="Width in pixels" value={options.width} min={8} max={BG_MAX_SIZE} onCommit={(width) => custom(width, options.height)} />
          <Typography variant="body2" color="text.secondary">×</Typography>
          <NumberInput label="Height in pixels" value={options.height} min={8} max={BG_MAX_SIZE} onCommit={(height) => custom(options.width, height)} />
        </Field>
        <Field label=""><Typography variant="body2" color="text.secondary">Whole 8 × 8 tiles, up to {BG_MAX_SIZE} a side.</Typography></Field>
        <Field label="Framing"><SelectInput label="Framing" value={options.framing} options={FRAMINGS} onChange={(framing) => set({ framing })} /></Field>
        {options.framing === 'fill' && <Range label="Zoom" value={options.zoom} min={1} max={4} step={0.1} onChange={(zoom) => set({ zoom: Math.round(zoom * 10) / 10 })} />}
        {options.framing === 'fill' && <Field label=""><Typography variant="body2" color="text.secondary">Drag the picture to move the crop.</Typography></Field>}
        {options.framing === 'fit' && (
          <Field label="Bars">
            <input type="color" aria-label="Colour of the bars" value={options.fill} onChange={(event) => set({ fill: event.target.value })} style={{ width: ui(22), height: ui(22), padding: 0, border: `1px solid ${colours.edge}`, background: 'none', flexShrink: 0 }} />
          </Field>
        )}
        <Field label="Pixel size">
          <Box sx={{ display: 'flex', gap: 1 }}>
            {BG_PIXEL_SIZES.map((n) => (
              <Chip key={n} label={n} size="small" clickable color={options.pixel === n ? 'primary' : 'default'} variant={options.pixel === n ? 'filled' : 'outlined'} onClick={() => set({ pixel: n })} />
            ))}
          </Box>
        </Field>
        <Field label=""><Typography variant="body2" color="text.secondary">Screen pixels a block of the picture covers. Blocks line up with the tiles.</Typography></Field>
      </Fields>
    </Section>
  )
}

function AdjustSection({ options, set }: { options: BgPixelOptions; set: Setter }) {
  return (
    <Section title="Adjust">
      <Fields>
        <Range label="Brightness" value={options.brightness} min={-100} max={100} onChange={(brightness) => set({ brightness })} />
        <Range label="Contrast" value={options.contrast} min={-100} max={100} onChange={(contrast) => set({ contrast })} />
        <Range label="Saturation" value={options.saturation} min={-100} max={100} onChange={(saturation) => set({ saturation })} />
        <Range label="Smoothing" value={options.smoothing} min={0} max={100} onChange={(smoothing) => set({ smoothing })} />
        <Field label=""><Typography variant="body2" color="text.secondary">Smoothing evens out noise and keeps edges, so each tile needs fewer colours.</Typography></Field>
      </Fields>
    </Section>
  )
}

function PaletteSection({ options, set, result }: { options: BgPixelOptions; set: Setter; result: BgPixelResult | null }) {
  return (
    <Section title="GBA palettes">
      <Fields>
        <Range label="Palettes" value={options.palettes} min={1} max={16} onChange={(palettes) => set({ palettes })} />
        <Range label="Colours" value={options.colours} min={2} max={15} onChange={(colours) => set({ colours })} />
        <Field label="Dither"><SelectInput label="Dither" value={options.dither} options={DITHERS} onChange={(dither) => set({ dither })} /></Field>
        <Field label=""><Typography variant="body2" color="text.secondary">Each 8 × 8 tile uses one palette. Colours is how many each palette holds, of 15. The room's tileset needs palettes too.</Typography></Field>
        {result && (
          <Field label="Result">
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: '3px' }} title="The palettes the build will make, as the GBA shows them">
              {result.palettes.map((palette, p) => (
                <Box key={p} sx={{ display: 'flex', gap: '2px' }}>
                  {palette.map((c) => <Box key={c} title={c} sx={{ width: ui(10), height: ui(10), bgcolor: c, border: '1px solid rgba(255,255,255,0.15)' }} />)}
                </Box>
              ))}
            </Box>
          </Field>
        )}
      </Fields>
    </Section>
  )
}

function RoomSection({ placing, setPlacing, choose }: { placing: Placing | null; setPlacing: (p: Placing) => void; choose: (id: string) => void }) {
  const rooms = useStudio((s) => s.bundle?.docs.rooms ?? {})
  const options = useMemo(() => [{ value: '', label: 'None: count it alone' }, ...Object.entries(rooms).map(([id, r]) => ({ value: id, label: r.name }))], [rooms])
  const room = placing ? rooms[placing.room] : undefined
  return (
    <Section title="Room">
      <Fields>
        <Field label="Count with"><SelectInput label="Count with room" value={placing?.room ?? ''} options={options} onChange={choose} /></Field>
        {placing && room && (
          <>
            <Field label="Place">
              <SelectInput
                label="Where in the room"
                value={String(placing.slot)}
                options={slotOptions(room)}
                onChange={(v) => {
                  const slot: BackgroundSlot = v === 'add' ? 'add' : Number(v)
                  setPlacing({ ...placing, slot, parallax: slotParallax(room, slot) })
                }}
              />
            </Field>
            <Field label="Parallax">
              <NumberInput label="Scroll speed across, in percent of the camera's" value={placing.parallax.x} min={0} max={100} onCommit={(x) => setPlacing({ ...placing, parallax: { ...placing.parallax, x } })} />
              <Typography variant="body2" color="text.secondary">×</Typography>
              <NumberInput label="Scroll speed down, in percent of the camera's" value={placing.parallax.y} min={0} max={100} onCommit={(y) => setPlacing({ ...placing, parallax: { ...placing.parallax, y } })} />
            </Field>
          </>
        )}
        <Field label=""><Typography variant="body2" color="text.secondary">{placing ? 'The bar counts the picture with this room’s tileset and its other background, as the room’s budget does. Parallax is how fast it scrolls across and down, in percent of the camera: less for what is farther away.' : 'Pick a room to count the picture with its tileset and other background, and to add it to that room.'}</Typography></Field>
      </Fields>
    </Section>
  )
}

function TileSection({ options, set, auto, setAuto, limit, space, room }: { options: BgPixelOptions; set: Setter; auto: boolean; setAuto: (v: boolean) => void; limit: number; space: { tiles: number; palettes: number } | null; room: Room | undefined }) {
  return (
    <Section title="Tiles">
      <Fields>
        <Field label="">
          <Checkbox checked={auto} onChange={(on) => { if (!on) set({ tiles: limit }); setAuto(on) }}>{room ? `Leave room for ${room.name}’s tileset` : `Up to ${MAX_BG_TILES}, all video memory holds`}</Checkbox>
        </Field>
        <Field label="Tile limit">
          <NumberInput label="Most different tiles" value={limit} min={1} max={MAX_BG_TILES} disabled={auto} onCommit={(tiles) => set({ tiles })} />
        </Field>
        <Field label="">
          <Typography variant="body2" color="text.secondary">
            The most alike tiles are merged until the picture has no more different tiles than this, of the 1024 video memory holds. {room && space ? `${room.name} leaves ${space.tiles} tiles and ${space.palettes} palettes for it.` : ''}
            {room && space && options.palettes > space.palettes ? ` Lower Palettes to ${space.palettes} to fit beside the tileset.` : ''}
          </Typography>
        </Field>
      </Fields>
    </Section>
  )
}

function SaveSection({ source, result, placing, room }: { source: Source | null; result: BgPixelResult | null; placing: Placing | null; room: Room | undefined }) {
  const bundle = useStudio((s) => s.bundle)
  const load = useStudio((s) => s.load)
  const select = useStudio((s) => s.select)
  const [name, setName] = useState('')
  const [folder, setFolder] = useState<Folder>('assets/backgrounds')
  const [status, setStatus] = useState<{ ok: boolean; text: string; path?: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [addToRoom, setAddToRoom] = useState(true)
  const adding = addToRoom && !!placing && !!room
  const base = source ? source.name.replace(/\.[^.]+$/, '') : 'background'
  const title = name || base
  const path = `${folder}/${slugify(title) || 'background'}.png`
  const exists = !!bundle?.assets.some((a) => a.path === path)
  const blob = () => canvasPng(rgbaCanvas(result!.width, result!.height, result!.rgba))

  const save = async () => {
    if (!bundle || !result) return
    if (exists && !window.confirm(`${path} already exists. Replace it?`)) return
    setBusy(true)
    try {
      await api.upload(path, await blob(), exists)
      await load()
      if (adding) {
        const why = placeBackground(placing.room, path, placing.slot, placing.parallax)
        setStatus(why ? { ok: false, text: `Saved ${path}, but not added to the room: ${why}.`, path } : { ok: true, text: `Saved ${path} and set it as a background of ${room.name}. Undo in the room takes it out.`, path })
      } else {
        setStatus({ ok: true, text: `Saved ${path}.`, path })
      }
    } catch (error) {
      setStatus({ ok: false, text: (error as Error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title="Save">
      <Fields>
        <Field label="Name"><TextInput label="File name" value={name} placeholder={title} onCommit={setName} /></Field>
        <Field label="Folder"><SelectInput label="Folder" value={folder} options={FOLDERS} onChange={setFolder} /></Field>
        <Field label="File"><Typography variant="body2" color={exists ? 'warning.main' : 'text.secondary'} sx={{ overflowWrap: 'anywhere' }}>{path}{exists ? ' (exists, will be replaced)' : ''}</Typography></Field>
        <Field label="">
          <Checkbox checked={adding} onChange={setAddToRoom}>{room ? `Add to ${room.name}` : 'Add to room (pick one under Room)'}</Checkbox>
        </Field>
        <Field label="">
          <Button variant="contained" startIcon={<SaveOutlinedIcon />} disabled={busy || !result || !bundle?.initialised} onClick={() => void save()}>Save to project</Button>
          <Button variant="outlined" startIcon={<DownloadOutlinedIcon />} disabled={!result} onClick={() => void blob().then((b) => downloadBlob(b, path.split('/').pop()!))}>PNG</Button>
        </Field>
        {status && (
          <Field label="">
            <Typography variant="body2" color={status.ok ? 'success.main' : 'error'} sx={{ overflowWrap: 'anywhere' }}>{status.text}</Typography>
            {status.path && <Button size="small" onClick={() => select({ kind: 'asset', id: status.path })}>Open</Button>}
            {status.ok && adding && <Button size="small" onClick={() => select({ kind: 'room', id: placing.room })}>Open room</Button>}
          </Field>
        )}
      </Fields>
      <Typography variant="body2" color="text.secondary" sx={{ px: 2, pb: 3, minHeight: BAR.row }}>
        Without Add to room, add the PNG to a room as a background in the room&apos;s properties. It holds only GBA colours, packed the way the build packs them, so the counts above are the build&apos;s.
      </Typography>
    </Section>
  )
}

// ---------------------------------------------------------------------------------------
// Gallery card

/** A sunset over hills, drawn in code, to show the conversion on the card. */
function demoPicture(): PixelImage {
  const w = 160, h = 96
  const rgba = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const sky = y / h
      let c = [250 - sky * 120, 140 - sky * 60, 90 + sky * 110]
      if (Math.hypot(x - 110, y - 46) < 14) c = [255, 230, 150]
      const far = 60 + Math.sin(x / 17) * 8
      const near = 74 + Math.sin(x / 9 + 1) * 6
      if (y > far) c = [110 - (y - far), 80, 130]
      if (y > near) c = [50 + Math.sin(x / 3) * 10, 90 - (y - near), 60]
      rgba.set([...c.map(Math.round), 255], i)
    }
  }
  return { width: w, height: h, rgba }
}

export function BgPixelPreview() {
  const [before, after] = useMemo(() => {
    const picture = demoPicture()
    return [picture, pixelizeBackground(picture, { ...DEFAULT_BGPIXEL, width: 80, height: 48, pixel: 2, palettes: 4, colours: 6 })]
  }, [])
  const drawBefore = useMemo(() => (canvas: HTMLCanvasElement) => {
    canvas.width = before.width
    canvas.height = before.height
    canvas.getContext('2d')!.drawImage(rgbaCanvas(before.width, before.height, before.rgba), 0, 0)
  }, [before])
  const drawAfter = useMemo(() => (canvas: HTMLCanvasElement) => {
    canvas.width = after.width
    canvas.height = after.height
    canvas.getContext('2d')!.drawImage(rgbaCanvas(after.width, after.height, after.rgba), 0, 0)
  }, [after])
  return (
    <Box sx={{ height: 120, bgcolor: '#26304a', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
      <PixelCanvas draw={drawBefore} style={{ height: 60, width: 100, imageRendering: 'auto' }} />
      <ArrowForwardIcon sx={{ color: 'text.secondary' }} />
      <PixelCanvas draw={drawAfter} style={{ height: 60, width: 100 }} />
    </Box>
  )
}
