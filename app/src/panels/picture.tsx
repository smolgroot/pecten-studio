// Taking a picture into a tool: opened, pasted (button or Ctrl+V), dropped, or a PNG of
// the game folder. The pixel art converter and the background pixelizer share it, so
// both take pictures the same way.
import ContentPasteOutlinedIcon from '@mui/icons-material/ContentPasteOutlined'
import FolderOpenOutlinedIcon from '@mui/icons-material/FolderOpenOutlined'
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import type { PixelImage } from '@pecten-studio/core'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { fileUrl } from '../api.ts'
import { Field, Fields, SelectInput } from '../fields.tsx'
import { useStudio } from '../store.ts'
import { Section } from './toolkit.tsx'

export interface Source {
  /** File name, or what it was pasted as. */
  name: string
  /** Size of the picture as it came in. */
  width: number
  height: number
  /** The pixels worked on, shrunk to at most MAX_SOURCE on a side so changes stay quick. */
  image: PixelImage
  /** For showing the original next to the result. */
  url: string
  /** Bumped per picture, so a view can reset its zoom. */
  key: number
}

/** Larger pictures are shrunk on the way in: a result is at most 512 px, so this keeps 2× of detail. */
const MAX_SOURCE = 1024
let sources = 0
/** Each tool's last picture, kept while the studio is open so switching tabs does not lose it. */
const lastSources = new Map<string, Source>()

async function loadSource(from: Blob | string, name: string): Promise<Source> {
  const url = typeof from === 'string' ? from : URL.createObjectURL(from)
  const image = new Image()
  image.src = url
  try {
    await image.decode()
  } catch {
    throw new Error(`${name} is not a picture the browser can open.`)
  }
  const { naturalWidth: width, naturalHeight: height } = image
  const scale = Math.min(1, MAX_SOURCE / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  const data = context.getImageData(0, 0, canvas.width, canvas.height)
  return { name, width, height, url, key: ++sources, image: { width: data.width, height: data.height, rgba: data.data } }
}

const imageFile = (items: DataTransferItemList | null | undefined): File | null => {
  for (const item of items ?? []) if (item.kind === 'file' && item.type.startsWith('image/')) return item.getAsFile()
  return null
}

export interface Picture {
  source: Source | null
  error: string | null
  open: (from: Blob | string, name: string) => void
  /** Reads the clipboard, for the Paste button. */
  paste: () => void
  /** For the view: a picture dropped on it. */
  onDrop: (event: DragEvent) => void
}

/** The picture a tool works on, remembered under `tool`. Ctrl+V anywhere takes one from the clipboard while the tool is open. */
export function usePicture(tool: string): Picture {
  const [source, setSource] = useState<Source | null>(() => lastSources.get(tool) ?? null)
  const [error, setError] = useState<string | null>(null)

  const open = useCallback(async (from: Blob | string, name: string) => {
    try {
      const next = await loadSource(from, name)
      const last = lastSources.get(tool)
      if (last?.url.startsWith('blob:')) URL.revokeObjectURL(last.url)
      lastSources.set(tool, next)
      setSource(next)
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [tool])

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const file = imageFile(event.clipboardData?.items)
      if (!file) return
      event.preventDefault()
      void open(file, 'pasted image')
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [open])

  const paste = async () => {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith('image/'))
        if (type) return void open(await item.getType(type), 'pasted image')
      }
      setError('There is no picture on the clipboard.')
    } catch {
      setError('The clipboard cannot be read from here: press Ctrl+V (⌘V) instead.')
    }
  }

  const onDrop = (event: DragEvent) => {
    const file = [...event.dataTransfer.files].find((f) => f.type.startsWith('image/'))
    if (!file) return
    event.preventDefault()
    void open(file, file.name)
  }

  return { source, error, open: (from, name) => void open(from, name), paste: () => void paste(), onDrop }
}

export function OpenButtons({ open, paste }: { open: (from: Blob, name: string) => void; paste: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/gif,image/webp,image/bmp"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) open(file, file.name)
        }}
      />
      <Button variant="outlined" startIcon={<FolderOpenOutlinedIcon />} onClick={() => input.current?.click()}>Open…</Button>
      <Button variant="outlined" startIcon={<ContentPasteOutlinedIcon />} onClick={paste}>Paste</Button>
    </>
  )
}

/** What the view shows before there is a picture. */
export function DropZone({ picture, hint }: { picture: Picture; hint: string }) {
  return (
    <Box sx={{ height: '100%', display: 'grid', placeItems: 'center', p: 4, bgcolor: 'background.sunken' }}>
      <Box sx={{ border: '1px dashed', borderColor: 'divider', borderRadius: 2, p: 5, maxWidth: 420, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
        <ImageOutlinedIcon sx={{ fontSize: 40, color: 'text.secondary' }} />
        <Typography sx={{ fontWeight: 600 }}>Drop a picture here</Typography>
        <Typography variant="body2" color="text.secondary">{hint}</Typography>
        <Box sx={{ display: 'flex', gap: 1 }}><OpenButtons open={picture.open} paste={picture.paste} /></Box>
        {picture.error && <Typography variant="body2" color="error">{picture.error}</Typography>}
      </Box>
    </Box>
  )
}

/** The side panel's first section: open, paste, a PNG of the game, and what came in. */
export function PictureSection({ picture }: { picture: Picture }) {
  const { source, error, open, paste } = picture
  const assets = useStudio((s) => s.bundle?.assets ?? [])
  const revision = useStudio((s) => s.revision)
  const pngs = useMemo(() => assets.filter((a) => a.path.toLowerCase().endsWith('.png')).map((a) => ({ value: a.path, label: a.path.replace(/^assets\//, '') })), [assets])
  const [picked, setPicked] = useState('')
  return (
    <Section title="Picture">
      <Fields>
        <Field label="">
          <OpenButtons open={open} paste={paste} />
        </Field>
        {pngs.length > 0 && (
          <Field label="From game">
            <SelectInput label="A PNG of the game" value={picked} options={pngs} onChange={(path) => { setPicked(path); open(fileUrl(path, revision), path.split('/').pop()!) }} />
          </Field>
        )}
        {source && (
          <Field label="Original">
            <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{source.name} · {source.width} × {source.height} px</Typography>
          </Field>
        )}
        {error && <Field label=""><Typography variant="body2" color="error">{error}</Typography></Field>}
      </Fields>
    </Section>
  )
}
