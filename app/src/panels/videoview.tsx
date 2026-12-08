// VRAM, palette and OAM viewers under the Play panel's screen (US-024): what the
// game has in video memory on the frame shown, and where each tile came from.
import Box from '@mui/material/Box'
import MenuItem from '@mui/material/MenuItem'
import Tab from '@mui/material/Tab'
import Tabs from '@mui/material/Tabs'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { useEffect, useMemo, useRef, useState } from 'react'
import { TileIndex, bgLayers, colour15, describeSource, display, mapCell, objEntries, objOwner, objTileOffset, renderBg, renderObj, renderPalettes, renderTiles, rgbOf, tileColours, tileCount, tilePalettes } from '@pecten-studio/core'
import type { BgLayer, LiveView, ObjEntry, TileArea, Video } from '@pecten-studio/core'
import { fileUrl } from '../api.ts'
import { Checkbox } from '../fields.tsx'
import { useStudio } from '../store.ts'
import { colours } from '../colours.ts'

export type VideoTab = 'tiles' | 'palettes' | 'backgrounds' | 'sprites'
const TABS: [VideoTab, string][] = [['tiles', 'Tiles'], ['palettes', 'Palettes'], ['backgrounds', 'Backgrounds'], ['sprites', 'Sprites']]

/** The project's tiles by colour: tilesets, rooms' backgrounds and sprite sheets, made again when a file changes. */
function useTileIndex(): TileIndex | null {
  const docs = useStudio((s) => s.bundle?.docs)
  const revision = useStudio((s) => s.revision)
  const [index, setIndex] = useState<TileIndex | null>(null)
  useEffect(() => {
    if (!docs) return
    let live = true
    const pictures: { label: string; image: string; frame?: { width: number; height: number } }[] = []
    for (const tileset of Object.values(docs.tilesets)) pictures.push({ label: `tileset ${tileset.name}`, image: tileset.image })
    for (const room of Object.values(docs.rooms)) for (const bg of room.backgrounds ?? []) pictures.push({ label: `a background of room ${room.name}`, image: bg.image })
    // An .aseprite sheet is converted by the build; only PNGs can be read here.
    for (const sprite of Object.values(docs.sprites)) if (sprite.image.endsWith('.png')) pictures.push({ label: `sprite ${sprite.name}`, image: sprite.image, frame: sprite.frame })
    const load = (p: (typeof pictures)[number]) =>
      new Promise<void>((done) => {
        const image = new Image()
        image.onload = () => {
          const canvas = document.createElement('canvas')
          canvas.width = image.width
          canvas.height = image.height
          const context = canvas.getContext('2d', { willReadFrequently: true })!
          context.drawImage(image, 0, 0)
          next.add(p.label, p.image, { width: image.width, height: image.height, rgba: context.getImageData(0, 0, image.width, image.height).data }, p.frame)
          done()
        }
        image.onerror = () => done()
        image.src = fileUrl(p.image, revision)
      })
    const next = new TileIndex()
    void Promise.all(pictures.map(load)).then(() => live && setIndex(next))
    return () => {
      live = false
    }
  }, [docs, revision])
  return index
}

/** A picture drawn at a whole-number zoom, with the place under the pointer handed back in its own pixels. */
function Picture({ rgba, width, height, zoom, label, onHover, outline }: { rgba: Uint8ClampedArray; width: number; height: number; zoom: number; label: string; onHover: (at: { x: number; y: number } | null) => void; outline?: { x: number; y: number; w: number; h: number } | null }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const context = canvas.current?.getContext('2d')
    if (!context) return
    context.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0)
    if (outline) {
      // The screen's window over a background map, which may wrap around its edges.
      context.strokeStyle = colours.focus
      for (const dx of [0, -width]) for (const dy of [0, -height]) context.strokeRect(outline.x + dx + 0.5, outline.y + dy + 0.5, outline.w - 1, outline.h - 1)
    }
  }, [rgba, width, height, outline])
  return (
    <canvas
      ref={canvas}
      width={width}
      height={height}
      className="pixelated"
      aria-label={label}
      style={{ width: width * zoom, height: height * zoom, display: 'block', background: 'repeating-conic-gradient(#222 0 25%, #2a2a2a 0 50%) 0 0 / 16px 16px', cursor: 'crosshair' }}
      onMouseMove={(event) => {
        const box = event.currentTarget.getBoundingClientRect()
        onHover({ x: Math.floor(((event.clientX - box.left) / box.width) * width), y: Math.floor(((event.clientY - box.top) / box.height) * height) })
      }}
      onMouseLeave={() => onHover(null)}
    />
  )
}

const hex = (n: number, digits: number) => `0x${n.toString(16).toUpperCase().padStart(digits, '0')}`
const htmlColour = (c: number) => `#${rgbOf(c).map((v) => v.toString(16).padStart(2, '0')).join('')}`

function TilesView({ video, index, setInfo }: { video: Video; index: TileIndex | null; setInfo: (s: string | null) => void }) {
  const [area, setArea] = useState<TileArea>('bg')
  // -1: each tile in the bank the game draws it with now.
  const [bank, setBank] = useState(-1)
  const [bpp8, setBpp8] = useState(false)
  const used = useMemo(() => tilePalettes(video, area), [video, area])
  const sheet = useMemo(() => renderTiles(video, area, bpp8, bank < 0 ? used : bank), [video, area, bpp8, bank, used])
  return (
    <>
      <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
        <TextField select size="small" label="Area" value={area} onChange={(e) => setArea(e.target.value as TileArea)}>
          <MenuItem value="bg">Background tiles (0x06000000)</MenuItem>
          <MenuItem value="obj">Sprite tiles (0x06010000)</MenuItem>
        </TextField>
        <TextField select size="small" label="Palette" value={bank} disabled={bpp8} onChange={(e) => setBank(Number(e.target.value))}>
          <MenuItem value={-1}>As used</MenuItem>
          {Array.from({ length: 16 }, (_, n) => <MenuItem key={n} value={n}>{n}</MenuItem>)}
        </TextField>
        <Checkbox checked={bpp8} onChange={setBpp8}>8 bits a pixel</Checkbox>
      </Box>
      <Picture
        rgba={sheet.rgba}
        width={sheet.width}
        height={sheet.height}
        zoom={2}
        label="Tiles in video memory"
        onHover={(at) => {
          if (!at) return setInfo(null)
          const n = Math.floor(at.y / 8) * 32 + Math.floor(at.x / 8)
          if (n >= tileCount(area, bpp8)) return setInfo(null)
          const offset = (area === 'bg' ? 0 : 0x10000) + n * (bpp8 ? 64 : 32)
          const inUse = used[n] ?? -1
          const drawnIn = bank < 0 ? Math.max(0, inUse) : bank
          const colours = tileColours(video, offset, bpp8, drawnIn, area === 'obj')
          const empty = colours.every((c) => c < 0)
          const palette = bpp8 ? '8 bits a pixel' : bank < 0 ? (inUse < 0 ? 'not used on this frame' : `palette ${inUse}, as used`) : `drawn in palette ${bank}`
          setInfo(`${area === 'bg' ? 'Background' : 'Sprite'} tile ${n} at ${hex(0x06000000 + offset, 8)} · ${palette} · ${empty ? 'empty' : describeSource(index?.find(colours) ?? null)}`)
        }}
      />
    </>
  )
}

function PalettesView({ video, setInfo }: { video: Video; setInfo: (s: string | null) => void }) {
  const rgba = useMemo(() => renderPalettes(video), [video])
  return (
    <>
      <Typography variant="body2" color="text.secondary">Background palettes 0 to 15 above, sprite palettes 0 to 15 below, one row each. Colour 0 of each is transparent.</Typography>
      <Picture
        rgba={rgba}
        width={16}
        height={32}
        zoom={16}
        label="The 32 palettes"
        onHover={(at) => {
          if (!at) return setInfo(null)
          const n = at.y * 16 + at.x
          const c = colour15(video, n)
          setInfo(`${at.y < 16 ? 'Background' : 'Sprite'} palette ${at.y % 16}, colour ${at.x}${at.x === 0 ? ' (transparent)' : ''} · ${htmlColour(c)} · BGR555 ${hex(c, 4)}`)
        }}
      />
    </>
  )
}

function BackgroundsView({ video, index, setInfo }: { video: Video; index: TileIndex | null; setInfo: (s: string | null) => void }) {
  const layers = useMemo(() => bgLayers(video), [video])
  const [chosen, setChosen] = useState<number | null>(null)
  const bg: BgLayer = layers[chosen ?? Math.max(0, layers.findIndex((l) => l.on))]!
  const rgba = useMemo(() => (bg.note ? null : renderBg(video, bg)), [video, bg])
  const outline = useMemo(() => ({ x: bg.scrollX % bg.width, y: bg.scrollY % bg.height, w: 240, h: 160 }), [bg])
  return (
    <>
      <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
        <TextField select size="small" label="Layer" value={bg.index} onChange={(e) => setChosen(Number(e.target.value))}>
          {layers.map((l) => <MenuItem key={l.index} value={l.index}>BG{l.index}{l.on ? '' : ' (off)'}</MenuItem>)}
        </TextField>
        <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
          {bg.on ? 'On' : 'Off'} · priority {bg.priority} · {bg.width}×{bg.height} · {bg.bpp8 ? '8' : '4'} bits a pixel · tiles at {hex(0x06000000 + bg.tileBase, 8)} · map at {hex(0x06000000 + bg.mapBase, 8)} · scroll {bg.scrollX}, {bg.scrollY}
        </Typography>
      </Box>
      {bg.note || !rgba ? (
        <Typography variant="body2" color="text.secondary">Not drawn: {bg.note}.</Typography>
      ) : (
        <Picture
          rgba={rgba}
          width={bg.width}
          height={bg.height}
          zoom={bg.width > 256 ? 1 : 2}
          label={`Map of background BG${bg.index}; the outline is the screen`}
          outline={outline}
          onHover={(at) => {
            if (!at) return setInfo(null)
            const cell = mapCell(video, bg, at.x, at.y)
            const colours = tileColours(video, bg.tileBase + cell.tile * (bg.bpp8 ? 64 : 32), bg.bpp8, cell.palette, false, cell.hflip, cell.vflip)
            const flips = [cell.hflip && 'flipped across', cell.vflip && 'flipped up and down'].filter(Boolean)
            const empty = colours.every((c) => c < 0)
            setInfo(`BG${bg.index} cell ${Math.floor(at.x / 8)}, ${Math.floor(at.y / 8)} · tile ${cell.tile} · palette ${bg.bpp8 ? '(8 bits)' : cell.palette}${flips.length ? ` · ${flips.join(', ')}` : ''} · ${empty ? 'empty' : describeSource(index?.find(colours) ?? null)}`)
          }}
        />
      )}
    </>
  )
}

/** Where a sprite's top-left tile came from, as it is drawn (flips applied). */
function objSource(video: Video, obj: ObjEntry, index: TileIndex | null): string {
  const corner = objTileOffset(video, obj, obj.hflip ? obj.width / 8 - 1 : 0, obj.vflip ? obj.height / 8 - 1 : 0)
  const colours = tileColours(video, corner, obj.bpp8, obj.palette, true, obj.hflip, obj.vflip)
  return colours.every((c) => c < 0) ? 'its corner tile is empty' : describeSource(index?.find(colours) ?? null)
}

function SpritesView({ video, live, index, setInfo }: { video: Video; live: LiveView | null; index: TileIndex | null; setInfo: (s: string | null) => void }) {
  const [hidden, setHidden] = useState(false)
  const all = useMemo(() => objEntries(video), [video])
  const list = all.filter((o) => hidden || o.shown)
  const shown = all.filter((o) => o.shown).length
  const on = display(video).objOn
  return (
    <>
      <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
        <Typography variant="body2" color="text.secondary">{shown} of 128 shown{on ? '' : ' · sprites are switched off in DISPCNT'} · {display(video).obj1d ? '1D' : '2D'} tile layout</Typography>
        <Checkbox checked={hidden} onChange={setHidden}>Hidden ones too</Checkbox>
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        {list.map((obj) => (
          <Box key={obj.index} sx={{ border: 1, borderColor: 'divider', p: 0.5, opacity: obj.shown ? 1 : 0.5 }}>
            <Picture
              rgba={renderObj(video, obj)}
              width={obj.width}
              height={obj.height}
              zoom={obj.width > 32 || obj.height > 32 ? 1 : 2}
              label={`Sprite ${obj.index}`}
              onHover={(at) => {
                if (!at) return setInfo(null)
                const owner = live ? objOwner(live, obj) : null
                const flips = [obj.hflip && 'flipped across', obj.vflip && 'flipped up and down', obj.affine && 'affine'].filter(Boolean)
                setInfo(`Sprite ${obj.index}${obj.shown ? '' : ' (hidden)'} · ${obj.width}×${obj.height} at ${obj.x}, ${obj.y} · tile ${obj.tile} · palette ${obj.bpp8 ? '(8 bits)' : obj.palette} · priority ${obj.priority}${flips.length ? ` · ${flips.join(', ')}` : ''} · ${objSource(video, obj, index)}${owner ? ` · drawn over ${owner}` : ''}`)
              }}
            />
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', textAlign: 'center' }}>{obj.index}</Typography>
          </Box>
        ))}
      </Box>
    </>
  )
}

/** The four viewers, on the frame the Play panel last showed. */
export function VideoViewer({ video, live, tab, onTab }: { video: Video | null; live: LiveView | null; tab: VideoTab; onTab: (tab: VideoTab) => void }) {
  const index = useTileIndex()
  const [info, setInfo] = useState<string | null>(null)
  return (
    <Box role="region" aria-label="Video memory" sx={{ width: '100%', maxWidth: 1100, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <Tabs value={tab} onChange={(_, value: VideoTab) => onTab(value)} aria-label="Video memory views">
        {TABS.map(([value, name]) => <Tab key={value} value={value} label={name} />)}
      </Tabs>
      {/* One line, kept in place so the pictures do not jump as the pointer moves. */}
      <Typography variant="body2" sx={{ minHeight: '1.5em', fontVariantNumeric: 'tabular-nums' }} color={info ? 'text.primary' : 'text.secondary'}>
        {info ?? (index ? 'Point at a tile, colour or sprite to see what it is.' : 'Reading the project’s pictures…')}
      </Typography>
      {!video ? (
        <Typography variant="body2" color="text.secondary">Play the game to see its video memory.</Typography>
      ) : tab === 'tiles' ? (
        <TilesView video={video} index={index} setInfo={setInfo} />
      ) : tab === 'palettes' ? (
        <PalettesView video={video} setInfo={setInfo} />
      ) : tab === 'backgrounds' ? (
        <BackgroundsView video={video} index={index} setInfo={setInfo} />
      ) : (
        <SpritesView video={video} live={live} index={index} setInfo={setInfo} />
      )}
    </Box>
  )
}
