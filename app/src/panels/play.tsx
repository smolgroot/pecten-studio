// Build and Play: run the project's build, read its log, and play the ROM it made in
// the browser on the Pecten emulator core.
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import PauseIcon from '@mui/icons-material/Pause'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import SkipNextIcon from '@mui/icons-material/SkipNext'
import SkipPreviousIcon from '@mui/icons-material/SkipPrevious'
import StopIcon from '@mui/icons-material/Stop'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Slider from '@mui/material/Slider'
import IconButton from '@mui/material/IconButton'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import ListSubheader from '@mui/material/ListSubheader'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Tooltip from '@mui/material/Tooltip'
import CheckIcon from '@mui/icons-material/Check'
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined'
import VolumeOffIcon from '@mui/icons-material/VolumeOff'
import VolumeUpIcon from '@mui/icons-material/VolumeUp'
import ViewListIcon from '@mui/icons-material/ViewList'
import MemoryIcon from '@mui/icons-material/Memory'
import SportsEsportsIcon from '@mui/icons-material/SportsEsports'
import KeyboardIcon from '@mui/icons-material/Keyboard'
import ZoomInIcon from '@mui/icons-material/ZoomIn'
import ViewSidebarOutlinedIcon from '@mui/icons-material/ViewSidebarOutlined'
import ViewAgendaOutlinedIcon from '@mui/icons-material/ViewAgendaOutlined'
import ZoomOutIcon from '@mui/icons-material/ZoomOut'
import Typography from '@mui/material/Typography'
import { useCallback, useEffect, useRef, useState } from 'react'
import { OVERLAYS, applyLive, splitVideo, drawShapes, indexSection, liveTaken, overlayShapes, pickAt, planLiveApply, readDebugMap, readLive, rowBox, rowKey, startAt, writeLive } from '@pecten-studio/core'
import type { DebugMap, LiveView, Loggable, Overlay, SectionIndex, StartSpot, Video } from '@pecten-studio/core'
import { api, fileUrl } from '../api.ts'
import type { PatchResult, RomInfo, ToolchainReport } from '../api.ts'
import { dataUseLine } from '../datause.ts'
import { useGameLog } from '../gamelog.ts'
import { breakdownLine } from '../romsize.ts'
import { useStickToBottom } from '../stick.ts'
import { useStudio } from '../store.ts'
import { ui } from '../theme.ts'
import { EntityList } from './inspector.tsx'
import type { RowKey } from './inspector.tsx'
import { Message } from './views.tsx'
import { RewindHistory, secondsBack, shortcutFor } from '../rewind.ts'
import { VideoViewer } from './videoview.tsx'
import type { VideoTab } from './videoview.tsx'
import { ControlsLegend, Divider, SHELLS, Shell, remember, remembered } from './playchrome.tsx'
import type { ShellColour } from './playchrome.tsx'
import { colours } from '../colours.ts'

/** What the entity list reads a ROM with: its debug map and level data, or why it cannot. */
interface Inspectable {
  map: DebugMap | null
  section: SectionIndex | null
  message: string | null
}

function inspectable(bytes: Uint8Array): Inspectable {
  const found = readDebugMap(bytes)
  if (!found) return { map: null, section: null, message: 'This ROM has no debug map, as release builds do not: play the dev ROM to see its entities.' }
  if ('problem' in found) return { map: null, section: null, message: `The entity list cannot read this ROM: ${found.problem}.` }
  return { map: found.map, section: indexSection(bytes), message: null }
}

/** Says what this folder still needs before it can build, and offers to set up its crate. */
function BuildSetup() {
  const [report, setReport] = useState<ToolchainReport | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const refresh = useCallback(() => api.toolchain().then(setReport).catch(() => undefined), [])
  useEffect(() => void refresh(), [refresh])

  const missing = report?.items.filter((item) => !item.ok) ?? []
  if (!report || (report.hasCrate && missing.length === 0)) return null
  const setUp = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.setupCrate()
      await refresh()
      await useStudio.getState().load()
    } catch (problem) {
      setError((problem as Error).message)
    }
    setBusy(false)
  }
  return (
    <Box sx={{ px: 2, py: 1, display: 'flex', flexDirection: 'column', gap: 1, borderBottom: 1, borderColor: 'divider' }}>
      {!report.hasCrate && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
          <Typography variant="body2" color="text.secondary">This folder has no game crate yet, so there is nothing to build.</Typography>
          {report.canSetUp && <Button variant="outlined" disabled={busy} onClick={() => void setUp()}>Set up game crate</Button>}
        </Box>
      )}
      {missing.map((item) => (
        <Typography key={item.name} variant="body2" color="warning.main">
          {item.name} is missing. Install it with: <Box component="code" sx={{ userSelect: 'all', color: 'text.primary' }}>{item.install}</Box>
        </Typography>
      ))}
      {missing.length > 0 && <Box><Button variant="text" onClick={() => void refresh()}>Check again</Button></Box>}
      {error && <Typography variant="body2" color="error" role="alert">{error}</Typography>}
    </Box>
  )
}

/** Where each built ROM's bytes go: see design/US-032.md. */
function RomSizes({ roms }: { roms: Partial<Record<'dev' | 'release', RomInfo>> }) {
  const lines = (['dev', 'release'] as const).flatMap((mode) => (roms[mode]?.breakdown ? [{ mode, text: breakdownLine(mode, roms[mode].breakdown) }] : []))
  if (!lines.length) return null
  return (
    <Box sx={{ px: 2, py: 0.75, borderBottom: 1, borderColor: 'divider' }}>
      {lines.map((line) => (
        <Typography key={line.mode} variant="body2" color="text.secondary">{line.text}</Typography>
      ))}
    </Box>
  )
}

/** How much of each built ROM's level data section is used: see design/US-006.md. */
function DataUse({ roms }: { roms: Partial<Record<'dev' | 'release', RomInfo>> }) {
  const lines = (['dev', 'release'] as const).flatMap((mode) => (roms[mode] ? [{ mode, ...dataUseLine(mode, roms[mode].data) }] : []))
  if (!lines.length) return null
  return (
    <Box sx={{ px: 2, py: 0.75, borderBottom: 1, borderColor: 'divider' }}>
      {lines.map((line) => (
        <Typography key={line.mode} variant="body2" color={line.warning ? 'warning.main' : 'text.secondary'} title={line.warning ? 'Little room is left: an edit that adds data may need a full build. Raise the level data reserve in Project settings, then build.' : undefined}>
          {line.text}
        </Typography>
      ))}
    </Box>
  )
}

/** Build buttons, status line and the streamed log. */
export function BuildPanel() {
  const build = useStudio((s) => s.build)
  const runBuild = useStudio((s) => s.runBuild)
  const stopBuild = useStudio((s) => s.stopBuild)
  const select = useStudio((s) => s.select)
  const ready = useStudio((s) => !!s.bundle?.docs.project)
  const output = useStickToBottom(build?.log.length)

  const status = !build
    ? ''
    : build.running
      ? `Building (${build.mode})…`
      : build.stopped
        ? 'Build stopped'
        : build.exitCode === null
          ? ''
          : build.exitCode === 0
            ? `Build finished in ${build.seconds}s`
            : `Build failed (exit ${build.exitCode}) after ${build.seconds}s`
  const failed = !!build && !build.running && !build.stopped && build.exitCode !== null && build.exitCode !== 0
  return (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, px: 2, py: 1, flexWrap: 'wrap', borderBottom: 1, borderColor: 'divider' }}>
        <Button variant="contained" disabled={!ready || build?.running} onClick={() => void runBuild('dev')}>Build dev</Button>
        <Button variant="outlined" disabled={!ready || build?.running} onClick={() => void runBuild('release')}>Build release</Button>
        <Button variant="outlined" color="error" startIcon={<StopIcon />} disabled={!build?.running} onClick={() => void stopBuild()}>Stop</Button>
        <Button variant="outlined" startIcon={<PlayArrowIcon />} onClick={() => select({ kind: 'play' })}>Play…</Button>
        <Typography color={failed ? 'error' : 'text.secondary'} noWrap sx={{ flex: 1, minWidth: 0 }}>{status}</Typography>
      </Box>
      <BuildSetup />
      <RomSizes roms={build?.roms ?? {}} />
      <DataUse roms={build?.roms ?? {}} />
      <Box
        ref={output.ref}
        onScroll={output.onScroll}
        sx={{ flex: 1, minHeight: 0, overflow: 'auto', p: 2, fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: ui(11), whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', bgcolor: 'background.sunken' }}
      >
        {build?.command && <Box sx={{ color: 'text.secondary' }}>$ {build.command}</Box>}
        {build?.log.map((line, i) => (
          <Box key={i} sx={{ color: /^\s*(error|\x1b\[31)/.test(line) ? 'error.main' : /^\s*warning/.test(line) ? 'warning.main' : 'text.primary' }}>{line}</Box>
        ))}
        {!build?.command && <Typography variant="body2" color="text.secondary">No build has run in this session. The commands are set in Project settings.</Typography>}
      </Box>
    </Box>
  )
}

const GBA_FRAME_MS = (1000 * 280_896) / 16_777_216
const KEYS: Record<string, number> = { KeyX: 1, KeyZ: 2, ShiftLeft: 4, ShiftRight: 4, Enter: 8, ArrowRight: 16, ArrowLeft: 32, ArrowUp: 64, ArrowDown: 128, KeyS: 256, KeyA: 512 }
const WORKLET = `
class P extends AudioWorkletProcessor {
  constructor() { super(); this.q = []; this.pos = 0; this.n = 0
    this.port.onmessage = (e) => { this.q.push(e.data); this.n += e.data.length / 2; while (this.n > 12000) { this.n -= this.q.shift().length / 2; this.pos = 0 } } }
  process(_i, outputs) {
    const [l, r] = outputs[0]
    for (let i = 0; i < l.length; i++) {
      const b = this.q[0]
      if (!b) { l[i] = 0; if (r) r[i] = 0; continue }
      l[i] = b[this.pos]; if (r) r[i] = b[this.pos + 1]
      this.pos += 2; this.n--
      if (this.pos >= b.length) { this.q.shift(); this.pos = 0 }
    }
    return true
  }
}
registerProcessor('gba-audio', P)
`

interface Emulator extends Loggable {
  step_frame: () => Uint8Array
  set_pressed_keys: (keys: number) => void
  take_audio_samples: () => Int16Array
  audio_sample_rate: () => number
  read_ram: (addr: number, len: number) => Uint8Array
  write_ram: (addr: number, data: Uint8Array) => void
  patch_rom: (offset: number, data: Uint8Array) => void
  save_state: () => Uint8Array
  load_state: (data: Uint8Array) => void
  frame: () => Uint8Array
  /** Missing from cores older than US-024. */
  read_video?: () => Uint8Array
  free: () => void
}

/** Frames between reads of video memory while the game runs: ten a second is enough to watch. */
const VIDEO_EVERY = 6

/** What each overlay is called on its switch. */
const OVERLAY_NAMES: Record<Overlay, string> = { hitboxes: 'Hitboxes', collision: 'Collision', camera: 'Camera', rooms: 'Rooms' }

/** Frames a game has to take a live change before it is restarted with the new ROM instead. */
const LIVE_PATIENCE = 30
type PectenModule = { default: () => Promise<unknown>; WasmEmulator: new (rom: Uint8Array, bootIntro: boolean) => Emulator }

let pecten: Promise<PectenModule> | undefined
function loadPecten(): Promise<PectenModule> {
  pecten ??= (async () => {
    const mod = (await import(/* @vite-ignore */ new URL('/wasm/pecten.js', location.origin).href)) as PectenModule
    await mod.default()
    return mod
  })()
  pecten.catch(() => (pecten = undefined))
  return pecten
}

/**
 * The emulator: runs a ROM from the game folder, restarting it when the file is
 * rebuilt. When only level data changed (a patch), Live apply puts it into the game
 * that is running instead: see design/US-003.md.
 */
export function PlayView() {
  const build = useStudio((s) => s.build)
  const roms = build?.roms ?? {}
  const [mode, setMode] = useState<'dev' | 'release'>('dev')
  const rom: RomInfo | undefined = roms[mode] ?? roms.dev ?? roms.release
  const revision = useStudio((s) => s.revision)
  const canvas = useRef<HTMLCanvasElement>(null)
  const keys = useRef(0)
  const emulator = useRef<Emulator | null>(null)
  const audio = useRef<{ context: AudioContext; node: AudioWorkletNode } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [restarts, setRestarts] = useState(0)
  const [autoRestart, setAutoRestart] = useState(true)
  const [patchOnChange, setPatchOnChange] = useState(true)
  const [liveApply, setLiveApply] = useState(true)
  /** What became of the last ROM change: applied live, or why the game restarted. */
  const [applied, setApplied] = useState<string | null>(null)
  /** The ROM the emulator is running, as live apply changed it. */
  const loadedBytes = useRef<Uint8Array | null>(null)
  /** A live change the game has not taken yet, and the frames it has left to. */
  const pendingLive = useRef<{ map: DebugMap; generation: number; frames: number; rom: RomInfo } | null>(null)
  /** Where the game was asked to start ("Play from here"), kept for restarts the studio makes itself. */
  const startSpot = useRef<StartSpot | null>(null)
  const [startNote, setStartNote] = useState<string | null>(null)
  const playFrom = useStudio((s) => s.playFrom)
  const clearPlayFrom = useStudio((s) => s.clearPlayFrom)
  const [patch, setPatch] = useState<PatchResult | null>(null)
  const patchedRevision = useRef(revision)
  const building = build?.running ?? false
  const [sound, setSound] = useState(false)
  const loadedModified = useRef(0)
  const touch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
  // The entity list: what the running ROM can be read with, and the last frame read.
  const inspecting = useRef<Inspectable>({ map: null, section: null, message: null })
  const [inspectMessage, setInspectMessage] = useState<string | null>(null)
  const [live, setLive] = useState<LiveView | null>(null)
  const liveRef = useRef<LiveView | null>(null)
  const [selected, setSelected] = useState<RowKey | null>(null)
  const selectedRef = useRef<RowKey | null>(null)
  selectedRef.current = selected
  const [showEntities, setShowEntities] = useState(true)
  const showEntitiesRef = useRef(showEntities)
  showEntitiesRef.current = showEntities
  // The overlays drawn over the game screen: each its own switch, drawn by the studio
  // into the picture, so the game does not know. See design/US-022.md.
  const [overlays, setOverlays] = useState<ReadonlySet<Overlay>>(new Set())
  const overlaysRef = useRef(overlays)
  overlaysRef.current = overlays
  const [camera, setCamera] = useState<{ x: number; y: number } | null>(null)
  // Pause, step and rewind: the frames of the last 12 seconds. See design/US-023.md.
  const history = useRef<RewindHistory | null>(null)
  const [paused, setPaused] = useState(false)
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  // Video memory viewers. See design/US-024.md.
  const [showVideo, setShowVideo] = useState(false)
  const showVideoRef = useRef(showVideo)
  showVideoRef.current = showVideo
  const [videoTab, setVideoTab] = useState<VideoTab>('tiles')
  const [video, setVideo] = useState<{ video: Video; live: LiveView | null } | null>(null)
  const videoCountdown = useRef(0)
  const toggleVideo = () => {
    const on = !showVideo
    setShowVideo(on)
    videoCountdown.current = 0
    // Paused, no frame comes to fill it: read the one on the screen now.
    const core = emulator.current
    setVideo(on && core?.read_video ? { video: splitVideo(core.read_video()), live: liveRef.current } : null)
  }
  const [timeline, setTimeline] = useState<{ frame: number; oldest: number; newest: number } | null>(null)
  // The handheld drawn around the screen, kept per browser.
  const [shell, setShellState] = useState<boolean>(() => remembered('shell', touch))
  const [shellColour, setShellColourState] = useState<ShellColour>(() => remembered('shellColour', 'graphite'))
  // How big the screen is drawn: 0 fits the panel, else whole game pixels per pixel.
  const [zoom, setZoomState] = useState<number>(() => remembered('zoom', 0))
  const setZoom = (z: number) => { const next = Math.max(0, Math.min(6, z)); setZoomState(next); remember('zoom', next) }
  // The entity list and video memory: in a column of their own beside the game, so
  // they can be read while playing, or under it as before.
  const [side, setSideState] = useState<boolean>(() => remembered('side', true))
  const setSide = (on: boolean) => { setSideState(on); remember('side', on) }
  const [sideWidth, setSideWidthState] = useState<number>(() => remembered('sideWidth', 380))
  const dragSide = (event: React.PointerEvent<HTMLElement>) => {
    const startX = event.clientX
    const startW = sideWidth
    const target = event.currentTarget
    target.setPointerCapture(event.pointerId)
    let last = startW
    const move = (e: PointerEvent) => { last = Math.max(260, Math.min(1100, startW + startX - e.clientX)); setSideWidthState(last) }
    const up = () => { target.removeEventListener('pointermove', move); target.removeEventListener('pointerup', up); remember('sideWidth', last) }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
  }
  const [legend, setLegendState] = useState<boolean>(() => remembered('legend', true))
  const setShell = (on: boolean) => { setShellState(on); remember('shell', on) }
  const setShellColour = (colour: ShellColour) => { setShellColourState(colour); remember('shellColour', colour) }
  const setLegend = (on: boolean) => { setLegendState(on); remember('legend', on) }
  const [settings, setSettings] = useState<HTMLElement | null>(null)
  /** The buttons held, for lighting them on the shell. */
  const [held, setHeld] = useState(0)
  const hold = (bit: number, down: boolean) => {
    keys.current = down ? keys.current | bit : keys.current & ~bit
    setHeld(keys.current)
  }
  const readWith = (bytes: Uint8Array) => {
    inspecting.current = inspectable(bytes)
    setInspectMessage(inspecting.current.message)
  }

  // Start on request, and again when the ROM file changes while following builds.
  const start = useCallback(async (info: RomInfo) => {
    setError(null)
    try {
      const [mod, response] = await Promise.all([loadPecten(), fetch(fileUrl(info.path, info.modified))])
      if (!response.ok) throw new Error(`cannot read ${info.path}`)
      const bytes = new Uint8Array(await response.arrayBuffer())
      emulator.current?.free()
      emulator.current = new mod.WasmEmulator(bytes, false)
      loadedBytes.current = bytes
      readWith(bytes)
      liveRef.current = null
      setLive(null)
      pendingLive.current = null
      loadedModified.current = info.modified
      // Before the first frame, so the game reads the spot as it begins.
      const spot = startSpot.current
      if (spot) {
        const found = readDebugMap(bytes)
        const problem = startAt(emulator.current, found && 'map' in found ? found.map : null, Object.keys(useStudio.getState().bundle?.docs.rooms ?? {}), spot)
        if (problem) {
          startSpot.current = null
          setStartNote(null)
          throw new Error(`Cannot play from here: ${problem.problem}.`)
        }
        setStartNote(`Started in room “${spot.room}” at ${spot.x}, ${spot.y}.`)
      } else setStartNote(null)
      // A new run of the game, a new log.
      useGameLog.getState().clear()
      history.current = new RewindHistory(emulator.current, useGameLog.getState())
      setPaused(false)
      setTimeline(null)
      setRunning(true)
    } catch (e) {
      setError((e as Error).message)
      setRunning(false)
    }
  }, [])
  // A changed ROM goes into the running game when only its level data changed;
  // anything else restarts it. Runs between frames, as every callback here does.
  const update = useCallback(async (info: RomInfo) => {
    const core = emulator.current
    const running = loadedBytes.current
    if (!core || !running) return start(info)
    try {
      loadedModified.current = info.modified
      const response = await fetch(fileUrl(info.path, info.modified))
      if (!response.ok) throw new Error(`cannot read ${info.path}`)
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (emulator.current !== core) return
      const plan = planLiveApply(running, bytes)
      if (plan.kind === 'same') return
      if (plan.kind === 'restart') {
        setApplied(`Restarted: ${plan.reason}.`)
        return start(info)
      }
      const generation = applyLive(core, plan)
      // The frames before do not replay on the new data.
      history.current?.restart()
      if (pausedRef.current && history.current) showTimeline(history.current)
      loadedBytes.current = bytes
      // Entities may have new numbers, types or properties: name them from the new data.
      readWith(bytes)
      pendingLive.current = { map: plan.map, generation, frames: LIVE_PATIENCE, rom: info }
      setApplied(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [start])
  // "Play from here" in the map editor: start again at its spot.
  useEffect(() => {
    if (!playFrom || !rom) return
    startSpot.current = playFrom.spot
    clearPlayFrom()
    void start(rom)
  }, [playFrom, rom, start, clearPlayFrom])
  const romPath = rom?.path
  const romModified = rom?.modified
  useEffect(() => {
    if (running && autoRestart && rom && rom.modified !== loadedModified.current) void (liveApply ? update(rom) : start(rom))
  }, [rom, running, autoRestart, liveApply, start, update, revision])

  // While the game runs, each saved change puts the level data into the ROM, which
  // restarts it as above. What cannot go in that way says why and offers a build.
  useEffect(() => {
    if (!running || !patchOnChange || building || revision === patchedRevision.current) return
    const timer = setTimeout(() => {
      patchedRevision.current = revision
      api.patch(mode).then(
        (result) => setPatch((last) => (result.status === 'unchanged' && last?.status === 'patched' ? last : result)),
        (e: Error) => setError(e.message),
      )
    }, 150)
    return () => clearTimeout(timer)
  }, [revision, running, patchOnChange, building, mode])
  useEffect(() => {
    if (building) setPatch(null)
  }, [building])

  // A frame on the screen with the entity list and overlays read from it: after the
  // loop runs, and after a step or a seek while paused.
  const present = (core: Emulator, frame: Uint8ClampedArray<ArrayBuffer>) => {
    const context2d = canvas.current?.getContext('2d')
    if (!context2d) return
    context2d.putImageData(new ImageData(frame, 240, 160), 0, 0)
    const { map, section } = inspecting.current
    const listed = showEntitiesRef.current
    const drawn = overlaysRef.current
    const viewing = showVideoRef.current && (pausedRef.current || --videoCountdown.current <= 0)
    let view: LiveView | null = null
    if (map && (listed || drawn.size > 0 || viewing)) view = readLive(core, map, section)
    if (viewing) {
      videoCountdown.current = VIDEO_EVERY
      if (!core.read_video) {
        setShowVideo(false)
        setError('This copy of the emulator core cannot read video memory: run scripts/sync-pecten.sh with a newer Pecten core.')
      } else setVideo({ video: splitVideo(core.read_video()), live: view })
    }
    if (!view || (!listed && drawn.size === 0)) return
    liveRef.current = view
    if (listed) setLive(view)
    if (drawn.size > 0) {
      // Painted into the picture of this frame, which the next one replaces whole.
      drawShapes(frame, overlayShapes(view, section, drawn))
      context2d.putImageData(new ImageData(frame, 240, 160), 0, 0)
    }
    setCamera(drawn.has('camera') && view.state === 'running' ? (last) => (last && last.x === view.camera.x && last.y === view.camera.y ? last : { ...view.camera }) : null)
    const row = listed && view.state === 'running' ? view.rows.find((r) => rowKey(r) === selectedRef.current) : undefined
    if (row && view.state === 'running') {
      // The selected one's box, outlined on the screen so a pick can be seen.
      const [x, y, w, h] = rowBox(row)
      context2d.strokeStyle = colours.focus
      context2d.strokeRect(x - view.camera.x + 0.5, y - view.camera.y + 0.5, Math.max(w - 1, 1), Math.max(h - 1, 1))
    }
  }
  const presentRef = useRef(present)
  presentRef.current = present

  // Pause, step and step back, between frames as everything here is.
  const showTimeline = (h: RewindHistory) => setTimeline({ frame: h.frame, oldest: h.oldest, newest: h.newest })
  const control = useCallback((what: 'pause' | 'step' | 'back' | number) => {
    const core = emulator.current
    const h = history.current
    if (!core || !h) return
    if (what === 'pause') {
      const pausing = !pausedRef.current
      pausedRef.current = pausing
      setPaused(pausing)
      if (pausing) showTimeline(h)
      else setTimeline(null)
      // The worklet plays what it was sent; nothing more is sent while paused.
      core.take_audio_samples()
      return
    }
    pausedRef.current = true
    setPaused(true)
    try {
      let pixels: Uint8Array | { problem: string }
      // Forward through frames kept replays them; past the newest, a new frame with the buttons held.
      if (what === 'step' && h.frame < h.newest) pixels = h.seek(h.frame + 1)
      else if (what === 'step') {
        pixels = h.step(keys.current)
        core.take_audio_samples()
      } else pixels = h.seek(what === 'back' ? h.frame - 1 : what)
      if ('problem' in pixels) return
      presentRef.current(core, new Uint8ClampedArray(pixels))
      showTimeline(h)
    } catch (e) {
      setError(`The emulator stopped: ${(e as Error).message}`)
      setRunning(false)
    }
  }, [])

  // The frame loop, paced by the display clock at the console's 59.73 Hz.
  useEffect(() => {
    if (!running) return
    let next = performance.now()
    let request = 0
    const tick = (now: number) => {
      const core = emulator.current
      if (core) {
        try {
          let stepped = 0
          let frame: Uint8ClampedArray<ArrayBuffer> | null = null
          const present = presentRef.current
          // Paused, the clock is held so Resume does not catch up.
          if (pausedRef.current) next = now + GBA_FRAME_MS
          for (let n = 0; n < 4 && !pausedRef.current && now >= next - 2; n++) {
            stepped++
            const pixels = history.current!.step(keys.current)
            const pending = pendingLive.current
            if (pending) {
              if (liveTaken(core, pending.map, pending.generation)) {
                pendingLive.current = null
                setApplied('Applied live.')
              } else if (--pending.frames <= 0) {
                // The game does not read its inbox (made before live apply, or it does
                // not call debug::Live::poll): it would go on with the old data.
                pendingLive.current = null
                setApplied('Restarted: the game did not take the change live.')
                void start(pending.rom)
                break
              }
            }
            frame = new Uint8ClampedArray(pixels)
            const samples = core.take_audio_samples()
            if (audio.current && samples.length) {
              const floats = new Float32Array(samples.length)
              for (let i = 0; i < samples.length; i++) floats[i] = samples[i]! / 32768
              audio.current.node.port.postMessage(floats, [floats.buffer])
            }
            next += GBA_FRAME_MS
          }
          if (now - next > 250) next = now
          // Shown once the frames due are done: one read a frame at the console's
          // pace, and React sees only the last of a catch-up.
          if (stepped && frame && emulator.current === core) present(core, frame)
        } catch (e) {
          setError(`The emulator stopped: ${(e as Error).message}`)
          setRunning(false)
          return
        }
      }
      request = requestAnimationFrame(tick)
    }
    request = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(request)
  }, [running, restarts])

  useEffect(() => {
    const down = (event: KeyboardEvent, on: boolean) => {
      // A release counts wherever the focus went, or a key held while the finder opens stays down.
      if (on && event.target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)) return
      // + and - zoom the screen, from Fit (0) through 1× to 6×; plain keys only, so
      // the browser's own Ctrl and Cmd zoom is left alone.
      if (on && !event.ctrlKey && !event.metaKey && !event.altKey && /^[-+=_]$/.test(event.key)) {
        event.preventDefault()
        const zoomIn = event.key === '+' || event.key === '='
        setZoomState((z) => {
          const next = zoomIn ? (z === 0 ? 3 : Math.min(6, z + 1)) : z === 0 ? 2 : Math.max(1, z - 1)
          remember('zoom', next)
          return next
        })
        return
      }
      const shortcut = on ? shortcutFor(event) : null
      if (shortcut) {
        event.preventDefault()
        control(shortcut)
        return
      }
      const bit = KEYS[event.code]
      if (bit === undefined || event.ctrlKey || event.metaKey || event.altKey) return
      keys.current = on ? keys.current | bit : keys.current & ~bit
      setHeld(keys.current)
      event.preventDefault()
    }
    const onDown = (event: KeyboardEvent) => down(event, true)
    const onUp = (event: KeyboardEvent) => down(event, false)
    const release = () => {
      keys.current = 0
      setHeld(0)
    }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', release)
      emulator.current?.free()
      emulator.current = null
      void audio.current?.context.close()
      audio.current = null
    }
  }, [control])

  const enableSound = async () => {
    const core = emulator.current
    if (!core || audio.current) return
    try {
      const context = new AudioContext({ sampleRate: core.audio_sample_rate() })
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }))
      await context.audioWorklet.addModule(url)
      URL.revokeObjectURL(url)
      const node = new AudioWorkletNode(context, 'gba-audio', { outputChannelCount: [2] })
      node.connect(context.destination)
      audio.current = { context, node }
      setSound(true)
    } catch (e) {
      setError(`Sound is not available here: ${(e as Error).message}`)
    }
  }

  if (!rom) {
    return <Message>No ROM has been built yet. Run “Build dev” in the Build panel; the ROM path is set in Project settings.</Message>
  }
  const state = !running ? 'Stopped' : paused ? 'Paused' : 'Running'
  const stateColour = !running ? colours.textSecondary : paused ? colours.warning : colours.success
  const restartFresh = () => { startSpot.current = null; void start(rom) }
  const atOldest = paused && !!timeline && timeline.frame <= timeline.oldest
  const tip = (title: string, key?: string) => (key ? <>{title} <Box component="span" sx={{ opacity: 0.7 }}>({key})</Box></> : title)
  const screen = (
    <Box sx={{ position: 'relative', width: '100%', height: '100%', bgcolor: '#000' }}>
      <canvas
        ref={canvas}
        width={240}
        height={160}
        className="pixelated"
        aria-label="Game screen: click a thing to select it in the entity list"
        onClick={(event) => {
          if (!showEntitiesRef.current || !liveRef.current) return
          const box = event.currentTarget.getBoundingClientRect()
          const row = pickAt(liveRef.current, Math.floor(((event.clientX - box.left) / box.width) * 240), Math.floor(((event.clientY - box.top) / box.height) * 160))
          setSelected(row ? rowKey(row) : null)
        }}
        style={{ width: '100%', height: '100%', display: 'block', cursor: showEntities ? 'crosshair' : undefined }}
      />
      {!running && (
        <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', bgcolor: 'rgba(0,0,0,.55)' }}>
          <IconButton aria-label="Start the game" onClick={restartFresh} sx={{ width: 64, height: 64, bgcolor: 'primary.main', color: 'primary.contrastText', '&:hover': { bgcolor: 'primary.dark' } }}>
            <PlayArrowIcon sx={{ fontSize: 40 }} />
          </IconButton>
        </Box>
      )}
      {paused && (
        <Box sx={{ position: 'absolute', top: 6, right: 6, px: 0.75, py: '1px', borderRadius: '4px', bgcolor: 'rgba(0,0,0,.7)', color: 'warning.main', fontSize: ui(10), fontWeight: 600, letterSpacing: 1, pointerEvents: 'none' }}>PAUSED</Box>
      )}
    </Box>
  )
  return (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', bgcolor: 'background.sunken' }}>
      {/* Toolbar: run, transport, what is drawn, and the options behind the cog. */}
      <Box role="toolbar" aria-label="Play controls" sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 0.75, flexWrap: 'wrap', borderBottom: 1, borderColor: 'divider', bgcolor: 'background.default' }}>
        <Button variant="contained" size="small" startIcon={running ? <RestartAltIcon /> : <PlayArrowIcon />} onClick={restartFresh}>{running ? 'Restart' : 'Play'}</Button>
        <Tooltip title="Reset the console: start again from power-on">
          <span><IconButton size="small" aria-label="Reset" disabled={!running} onClick={() => { startSpot.current = null; setRestarts((n) => n + 1); void start(rom) }}><RestartAltIcon fontSize="small" /></IconButton></span>
        </Tooltip>
        <Divider />
        <Box sx={{ display: 'flex', alignItems: 'center', bgcolor: 'background.bar', borderRadius: '16px', px: 0.5 }}>
          <Tooltip title={tip('Step back', ',')}><span><IconButton size="small" aria-label="Step back" disabled={!running || atOldest} onClick={() => control('back')}><SkipPreviousIcon fontSize="small" /></IconButton></span></Tooltip>
          <Tooltip title={tip(paused ? 'Resume' : 'Pause', 'P')}>
            <span><IconButton size="small" aria-label={paused ? 'Resume' : 'Pause'} disabled={!running} onClick={() => control('pause')} sx={{ color: paused ? 'warning.main' : undefined }}>{paused ? <PlayArrowIcon /> : <PauseIcon />}</IconButton></span>
          </Tooltip>
          <Tooltip title={tip('Step', '.')}><span><IconButton size="small" aria-label="Step" disabled={!running} onClick={() => control('step')}><SkipNextIcon fontSize="small" /></IconButton></span></Tooltip>
        </Box>
        {roms.dev && roms.release && (
          <ToggleButtonGroup size="small" exclusive value={mode} aria-label="ROM" onChange={(_, value: 'dev' | 'release' | null) => { if (value) { setMode(value); setRunning(false) } }}>
            <ToggleButton value="dev" sx={{ py: 0.25, px: 1 }}>Dev</ToggleButton>
            <ToggleButton value="release" sx={{ py: 0.25, px: 1 }}>Release</ToggleButton>
          </ToggleButtonGroup>
        )}
        <Divider />
        <ToggleButtonGroup size="small" value={[...overlays]} aria-label="Overlays on the game screen" onChange={(_, value: Overlay[]) => setOverlays(new Set(value))}>
          {OVERLAYS.map((overlay) => <ToggleButton key={overlay} value={overlay} sx={{ py: 0.25, px: 1 }}>{OVERLAY_NAMES[overlay]}</ToggleButton>)}
        </ToggleButtonGroup>
        <Box sx={{ flex: 1 }} />
        <Tooltip title={sound ? 'Sound is on' : 'Turn sound on'}>
          <span><IconButton size="small" aria-label="Sound" disabled={!running || sound} onClick={() => void enableSound()} sx={{ color: sound ? 'primary.main' : undefined }}>{sound ? <VolumeUpIcon fontSize="small" /> : <VolumeOffIcon fontSize="small" />}</IconButton></span>
        </Tooltip>
        <Tooltip title={showEntities ? 'Hide the entity list' : 'Show the entity list'}>
          <IconButton size="small" aria-label="Entities" aria-pressed={showEntities} onClick={() => setShowEntities(!showEntities)} sx={{ color: showEntities ? 'primary.main' : undefined }}><ViewListIcon fontSize="small" /></IconButton>
        </Tooltip>
        <Tooltip title={showVideo ? 'Hide video memory' : 'Show video memory: tiles, palettes, background maps and sprites'}>
          <IconButton size="small" aria-label="Video memory" aria-pressed={showVideo} onClick={toggleVideo} sx={{ color: showVideo ? 'primary.main' : undefined }}><MemoryIcon fontSize="small" /></IconButton>
        </Tooltip>
        <Box role="group" aria-label="Zoom" sx={{ display: 'flex', alignItems: 'center', bgcolor: 'background.bar', borderRadius: '16px', px: 0.5 }}>
          <Tooltip title={tip('Zoom out', '-')}><span><IconButton size="small" aria-label="Zoom out" disabled={zoom === 1} onClick={() => setZoom(zoom === 0 ? 2 : zoom - 1)}><ZoomOutIcon fontSize="small" /></IconButton></span></Tooltip>
          <Tooltip title={zoom === 0 ? 'Fitted to the panel: click for 1×' : 'Click to fit the panel'}>
            <Box component="button" onClick={() => setZoom(zoom === 0 ? 1 : 0)} sx={{ minWidth: 34, bgcolor: 'transparent', border: 0, color: 'text.primary', cursor: 'pointer', fontSize: ui(11), fontVariantNumeric: 'tabular-nums', fontFamily: 'inherit' }}>{zoom === 0 ? 'Fit' : `${zoom}×`}</Box>
          </Tooltip>
          <Tooltip title={tip('Zoom in', '+')}><span><IconButton size="small" aria-label="Zoom in" disabled={zoom === 6} onClick={() => setZoom(zoom === 0 ? 3 : zoom + 1)}><ZoomInIcon fontSize="small" /></IconButton></span></Tooltip>
        </Box>
        <Tooltip title={side ? 'Put the entity list and video memory under the game' : 'Put the entity list and video memory beside the game'}>
          <IconButton size="small" aria-label="Side panel" aria-pressed={side} onClick={() => setSide(!side)} sx={{ color: side ? 'primary.main' : undefined }}>{side ? <ViewSidebarOutlinedIcon fontSize="small" /> : <ViewAgendaOutlinedIcon fontSize="small" />}</IconButton>
        </Tooltip>
        <Tooltip title={shell ? 'Hide the handheld' : 'Show the game in a handheld'}>
          <IconButton size="small" aria-label="Handheld" aria-pressed={shell} onClick={() => setShell(!shell)} sx={{ color: shell ? 'primary.main' : undefined }}><SportsEsportsIcon fontSize="small" /></IconButton>
        </Tooltip>
        <Tooltip title="Play options">
          <IconButton size="small" aria-label="Play options" onClick={(event) => setSettings(event.currentTarget)}><SettingsOutlinedIcon fontSize="small" /></IconButton>
        </Tooltip>
        <Menu anchorEl={settings} open={!!settings} onClose={() => setSettings(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
          <ListSubheader sx={{ lineHeight: 2.5 }}>When the project changes</ListSubheader>
          {([
            ['Restart on rebuild', 'Start the new ROM when a build finishes', autoRestart, setAutoRestart],
            ['Patch on change', 'Put saved level data into the ROM without a build', patchOnChange, setPatchOnChange],
            ['Live apply', 'Give a patch to the running game instead of restarting', liveApply, setLiveApply],
          ] as const).map(([label, hint, on, set]) => (
            <MenuItem key={label} onClick={() => set(!on)} role="menuitemcheckbox" aria-checked={on}>
              <ListItemIcon>{on && <CheckIcon fontSize="small" />}</ListItemIcon>
              <ListItemText primary={label} secondary={hint} />
            </MenuItem>
          ))}
          <ListSubheader sx={{ lineHeight: 2.5 }}>Look</ListSubheader>
          <MenuItem onClick={() => setShell(!shell)} role="menuitemcheckbox" aria-checked={shell}>
            <ListItemIcon>{shell && <CheckIcon fontSize="small" />}</ListItemIcon>
            <ListItemText primary="Handheld around the screen" />
          </MenuItem>
          <Box sx={{ display: 'flex', gap: 1, px: 2, py: 1, pl: 7 }} role="radiogroup" aria-label="Handheld colour">
            {(Object.keys(SHELLS) as ShellColour[]).map((colour) => (
              <Tooltip key={colour} title={SHELLS[colour].name}>
                <Box
                  component="button"
                  role="radio"
                  aria-checked={shellColour === colour}
                  aria-label={SHELLS[colour].name}
                  onClick={() => { setShellColour(colour); setShell(true) }}
                  sx={{ width: 22, height: 22, p: 0, borderRadius: '50%', cursor: 'pointer', bgcolor: SHELLS[colour].body, border: '2px solid', borderColor: shellColour === colour ? 'primary.main' : 'edge' }}
                />
              </Tooltip>
            ))}
          </Box>
          <MenuItem onClick={() => setLegend(!legend)} role="menuitemcheckbox" aria-checked={legend}>
            <ListItemIcon>{legend && <CheckIcon fontSize="small" />}</ListItemIcon>
            <ListItemText primary="Keyboard controls under the screen" />
          </MenuItem>
        </Menu>
      </Box>
      {/* Notices: what happened to the last change, or what stopped the game. */}
      {(error || startNote || patch?.status === 'needs-build' || patch?.status === 'invalid' || (overlays.size > 0 && !showEntities && inspectMessage)) && (
        <Box sx={{ px: 2, py: 0.75, display: 'flex', flexDirection: 'column', gap: 0.5, borderBottom: 1, borderColor: 'divider' }}>
          {error && <Typography variant="body2" color="error" role="alert">{error}</Typography>}
          {startNote && <Typography variant="body2" color="text.secondary">{startNote} Play or Reset starts from the start room.</Typography>}
          {patch?.status === 'needs-build' && (
            <Box role="status" sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
              <Typography variant="body2" color="warning.main">Needs a build: {patch.reasons.join('; ')}.</Typography>
              <Button size="small" variant="contained" disabled={building} onClick={() => void api.build(mode).catch((e: Error) => setError(e.message))}>Build {mode}</Button>
            </Box>
          )}
          {patch?.status === 'invalid' && <Typography variant="body2" color="error" role="alert">Not patched: {patch.problems.join('; ')}</Typography>}
          {overlays.size > 0 && !showEntities && inspectMessage && <Typography variant="body2" color="text.secondary">{inspectMessage}</Typography>}
        </Box>
      )}
      {/* Beside: the game and the side column scroll apart, so the lists stay in view. */}
      {side && (showEntities || showVideo) ? (
        <Box sx={{ flex: 1, minHeight: 0, display: 'flex' }}>
          <Box sx={{ flex: 1, minWidth: 0, overflow: 'auto', p: 2, display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
        <Box sx={{ ...(zoom === 0 ? { flex: '1 1 360px', maxWidth: shell ? 560 : 720 } : { flex: '0 0 auto', width: shell ? (240 * zoom * 320) / 240 : 240 * zoom + 2 }), display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {shell ? (
            <Shell colour={shellColour} held={held} hold={hold} powered={running}>{screen}</Shell>
          ) : (
            <Box sx={{ aspectRatio: '3 / 2', border: 1, borderColor: 'divider', borderRadius: '4px', overflow: 'hidden', boxShadow: '0 8px 24px rgba(0,0,0,.4)' }}>{screen}</Box>
          )}
          {paused && timeline && (
            <Box sx={{ px: 1.5, py: 1, bgcolor: 'background.default', border: 1, borderColor: 'divider', borderRadius: '6px' }}>
              <Slider
                size="small"
                min={timeline.oldest}
                max={timeline.newest}
                value={timeline.frame}
                onChange={(_, value) => control(value as number)}
                valueLabelDisplay="auto"
                valueLabelFormat={(f) => secondsBack(f, timeline.newest)}
                aria-label="Frames kept: drag to go back"
                aria-valuetext={secondsBack(timeline.frame, timeline.newest)}
              />
              <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                Paused · {secondsBack(timeline.frame, timeline.newest)} · {((timeline.newest - timeline.oldest) / 59.73).toFixed(1)} s kept · Resume goes on from here, and drops the frames after it.
              </Typography>
            </Box>
          )}
          {overlays.has('camera') && camera && <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums', textAlign: 'center' }}>Camera {camera.x}, {camera.y}: the cross is the middle of the view.</Typography>}
          {legend && <ControlsLegend />}
        </Box>
          </Box>
          <Box role="separator" aria-orientation="vertical" aria-label="Resize the side panel" onPointerDown={dragSide} sx={{ width: 5, flex: '0 0 auto', cursor: 'col-resize', bgcolor: 'background.bar', touchAction: 'none', '&:hover': { bgcolor: 'primary.main' } }} />
          <Box sx={{ width: sideWidth, flex: '0 0 auto', minHeight: 0, overflow: 'auto', p: 1.5, display: 'flex', flexDirection: 'column', gap: 1.5, bgcolor: 'background.default' }}>
            {showEntities && <Box sx={{ flex: showVideo ? '0 0 60%' : 1, minHeight: 240, display: 'flex', flexDirection: 'column' }}><EntityList
            fill
            view={live}
            selected={selected}
            onSelect={setSelected}
            message={inspectMessage}
            // Between frames, as the loop only steps on the display clock: the game uses it on its next frame.
            onChange={(key, field, value) => {
              const core = emulator.current
              const map = inspecting.current.map
              if (!core || !map) return 'the game is not running'
              const problem = writeLive(core, map, key, field, value)?.problem ?? null
              // A value the buttons do not replay: the frames before it are let go.
              if (!problem) {
                history.current?.restart()
                if (pausedRef.current && history.current) showTimeline(history.current)
              }
              return problem
            }}
          /></Box>}
            {showVideo && <VideoViewer video={video?.video ?? null} live={video?.live ?? null} tab={videoTab} onTab={setVideoTab} />}
          </Box>
        </Box>
      ) : (
        <Box sx={{ flex: 1, minHeight: 0, overflow: 'auto', p: 2, display: 'flex', gap: 2, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'flex-start' }}>
        <Box sx={{ ...(zoom === 0 ? { flex: '1 1 360px', maxWidth: shell ? 560 : 720 } : { flex: '0 0 auto', width: shell ? (240 * zoom * 320) / 240 : 240 * zoom + 2 }), display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {shell ? (
            <Shell colour={shellColour} held={held} hold={hold} powered={running}>{screen}</Shell>
          ) : (
            <Box sx={{ aspectRatio: '3 / 2', border: 1, borderColor: 'divider', borderRadius: '4px', overflow: 'hidden', boxShadow: '0 8px 24px rgba(0,0,0,.4)' }}>{screen}</Box>
          )}
          {paused && timeline && (
            <Box sx={{ px: 1.5, py: 1, bgcolor: 'background.default', border: 1, borderColor: 'divider', borderRadius: '6px' }}>
              <Slider
                size="small"
                min={timeline.oldest}
                max={timeline.newest}
                value={timeline.frame}
                onChange={(_, value) => control(value as number)}
                valueLabelDisplay="auto"
                valueLabelFormat={(f) => secondsBack(f, timeline.newest)}
                aria-label="Frames kept: drag to go back"
                aria-valuetext={secondsBack(timeline.frame, timeline.newest)}
              />
              <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                Paused · {secondsBack(timeline.frame, timeline.newest)} · {((timeline.newest - timeline.oldest) / 59.73).toFixed(1)} s kept · Resume goes on from here, and drops the frames after it.
              </Typography>
            </Box>
          )}
          {overlays.has('camera') && camera && <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums', textAlign: 'center' }}>Camera {camera.x}, {camera.y}: the cross is the middle of the view.</Typography>}
          {legend && <ControlsLegend />}
        </Box>
        {showEntities && (
          <EntityList
            view={live}
            selected={selected}
            onSelect={setSelected}
            message={inspectMessage}
            // Between frames, as the loop only steps on the display clock: the game uses it on its next frame.
            onChange={(key, field, value) => {
              const core = emulator.current
              const map = inspecting.current.map
              if (!core || !map) return 'the game is not running'
              const problem = writeLive(core, map, key, field, value)?.problem ?? null
              // A value the buttons do not replay: the frames before it are let go.
              if (!problem) {
                history.current?.restart()
                if (pausedRef.current && history.current) showTimeline(history.current)
              }
              return problem
            }}
          />
        )}
        {showVideo && (
          <Box sx={{ flexBasis: '100%', display: 'flex', justifyContent: 'center' }}>
            <VideoViewer video={video?.video ?? null} live={video?.live ?? null} tab={videoTab} onTab={setVideoTab} />
          </Box>
        )}
        </Box>
      )}
      {/* Status bar: the game's state, the ROM it runs, and the last change it took. */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 1.5, py: 0.5, borderTop: 1, borderColor: 'divider', bgcolor: 'background.default', color: 'text.secondary', fontSize: ui(11), fontVariantNumeric: 'tabular-nums', minWidth: 0 }}>
        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, color: 'text.primary' }}>
          <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: stateColour, boxShadow: running && !paused ? `0 0 6px ${stateColour}` : undefined }} />
          {state}
        </Box>
        <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }} title={romPath}>{romPath} · {(rom.size / 1024).toFixed(0)} KB · built {new Date(romModified ?? 0).toLocaleTimeString()}</Box>
        <Box sx={{ flex: 1 }} />
        {patch?.status === 'patched' && (
          <Box component="span" sx={{ whiteSpace: 'nowrap' }}>Patched in {patch.ms} ms · level data {patch.used.toLocaleString()} of {patch.capacity.toLocaleString()} bytes{applied ? ` · ${applied}` : ''}</Box>
        )}
        {!legend && (
          <Tooltip title="Show the keyboard controls"><IconButton size="small" aria-label="Keyboard controls" onClick={() => setLegend(true)}><KeyboardIcon sx={{ fontSize: 16 }} /></IconButton></Tooltip>
        )}
      </Box>
    </Box>
  )
}
