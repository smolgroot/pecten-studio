// Runs the background pixelizer off the main thread: a 512 × 512 fit takes seconds, and
// the sliders should keep moving meanwhile. The picture is sent once; each job after
// that is only the options.
import { pixelizeBackground } from '@pecten-studio/core'
import type { BgPixelOptions, BgPixelResult, PixelImage } from '@pecten-studio/core'

export type BgPixelRequest = { kind: 'source'; key: number; image: PixelImage } | { kind: 'job'; id: number; key: number; options: BgPixelOptions }
export type BgPixelReply = { id: number; key: number; result: BgPixelResult } | { id: number; key: number; error: string }

let source: { key: number; image: PixelImage } | null = null
const scope = self as unknown as { onmessage: ((event: MessageEvent<BgPixelRequest>) => void) | null; postMessage: (message: BgPixelReply, transfer?: Transferable[]) => void }

scope.onmessage = (event) => {
  const message = event.data
  if (message.kind === 'source') {
    source = { key: message.key, image: message.image }
    return
  }
  if (!source || source.key !== message.key) return scope.postMessage({ id: message.id, key: message.key, error: 'The picture did not reach the pixelizer: open it again.' })
  try {
    const result = pixelizeBackground(source.image, message.options)
    scope.postMessage({ id: message.id, key: message.key, result }, [result.rgba.buffer])
  } catch (error) {
    scope.postMessage({ id: message.id, key: message.key, error: (error as Error).message })
  }
}
