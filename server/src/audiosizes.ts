// The size of each track and sound effect, read from its files and kept until they change:
// a soundfont can be large, and the project is loaded after every edit.
import { readFile, stat } from 'node:fs/promises'
import { audioSizeKey, soundEffectSize, trackSize } from '@pecten-studio/core'
import type { Audio, AudioSize, AudioSizes } from '@pecten-studio/core'

export class AudioSizeCache {
  private known = new Map<string, { stamp: string; size: AudioSize }>()

  /** Sizes by `audioSizeKey`. An item with a missing file has none: validation says so. */
  async sizes(audio: Audio | undefined, resolve: (rel: string) => string): Promise<AudioSizes> {
    const found: AudioSizes = {}
    // A sound effect is told from a track by having no format.
    const items: Array<Audio['sfx'][number] & Partial<Pick<Audio['tracks'][number], 'format' | 'soundfont'>>> = [...(audio?.tracks ?? []), ...(audio?.sfx ?? [])]
    for (const item of items) {
      const key = audioSizeKey(item)
      try {
        const files = [item.file, ...(item.soundfont ? [item.soundfont] : [])].map(resolve)
        const stamp = (await Promise.all(files.map((file) => stat(file)))).map((info) => `${info.mtimeMs}:${info.size}`).join()
        let entry = this.known.get(key)
        if (entry?.stamp !== stamp) {
          const [file, soundfont] = await Promise.all(files.map((f) => readFile(f)))
          entry = { stamp, size: item.format ? trackSize(item.format, file!, soundfont) : soundEffectSize(file!) }
          this.known.set(key, entry)
        }
        found[key] = entry.size
      } catch {
        // Missing or outside the folder.
      }
    }
    return found
  }
}
