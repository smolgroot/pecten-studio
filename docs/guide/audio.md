# Audio

Open **Audio** in the Project panel.

![The Audio page listing five tracker music tracks](/screenshots/audio.png)

## Import

Press **Import music or sounds**. Files go to `assets/audio/`.

| Format | Becomes |
| --- | --- |
| **XM**, **MOD** (tracker music) | A music track |
| **MIDI** with an **SF2** soundfont | A music track (agb needs a soundfont to turn notes into sound) |
| **WAV** | A sound effect |

## Manage

- Name tracks and effects.
- Remove them from the project with the bin; **the file stays on disk**.
- For a MIDI track, pick which soundfont it uses. XM and MOD show "instruments in the file".
- Give a room a music track in the room's [Properties](./rooms#room-properties).

## Size in the ROM

Each track and sound effect shows about how much of the ROM it takes, and the total is above the lists. The figure is worked out from the files, so it is there before any build and follows a file you change.

| Item | What takes the space |
| --- | --- |
| **WAV** | One byte for each sample, whatever the file's bit depth. A stereo file takes twice as much as a mono one. |
| **XM**, **MOD** | The instrument samples, as 8-bit and up to their loop end, and 20 bytes for each pattern row of each channel. |
| **MIDI** | Every sample in the soundfont, whether the file plays it or not, and 20 bytes for each tick of each channel. |

A MIDI track can be far larger than it looks. Use a small soundfont that holds only what you play, and save the file with few ticks per quarter note. Two tracks on one soundfont each carry a copy of it.

A non-looping MOD sample counts as 2 bytes, because that is all the build keeps of it: use XM for one-shot instruments such as drums.

**size unknown** means the file is missing or cannot be converted; point at it for the reason.

## Reading a MIDI file

Select a `.mid` file under **Asset files**, or press the piano button on a MIDI track, to see it as a piano roll. The view is read only.

- The track list gives each track's channel, instrument and note count. Click a track to pick it out, or use the eye to hide it. Instrument names follow General MIDI numbering, which your soundfont may not match.
- The ruler shows bars, tempo, time signature and markers. The lane under the notes shows velocity.
- Point at a note for its pitch, velocity, track, bar and length.
- **Ctrl + wheel** zooms time and **Ctrl + Shift + wheel** zooms the keys. The fit button shows the whole file again.

## Listening

Sound effects play in the studio. Music formats are converted when the ROM is built, so you hear them in the [Play](./build-and-play) panel, not in the Audio list. There is no waveform view yet.

## In the game

The build helper generates `audio::TRACKS`, `SFX` and index constants; see [Making a game with it](./making-a-game).
