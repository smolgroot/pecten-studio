# The interface

The studio is dark and compact, in the style of an image editor.

![Dockable panels on a wide screen](/screenshots/studio-overview.png)

## Layout on wide screens

Panels are dockable: drag them, tab them together and split them.

| Panel | What it holds |
| --- | --- |
| **Project** | Everything in the game, see below. |
| **Document tabs** | One tab per open item: World, a room, a tileset, a sprite, Entities, Project settings, Play, Audio, Tools or one tool, or an image in the pixel editor. |
| **Properties** | The settings of whatever is open or selected: a room's name, size, tileset, music and backgrounds, a sprite's anchor and hitbox, and so on. |
| **Tiles & Layers** | In a room: its layers, the entity types to place and the collision classes. |
| **Problems**, **Build** and **Log** | Below the editor. Problems lists what is wrong; Build runs and streams the build; [Log](./build-and-play#log-panel) shows what the running game prints. |

The top bar shows the project name and, on the right, whether the built ROM is up to date and the number of errors and warnings, which a screen reader reads as one message ("3 errors, 1 warning") and announces when it changes. When a change needs a build, it says why and offers **Build dev**; see [ROM state in the top bar](./build-and-play#rom-state-in-the-top-bar). In the [desktop app](./desktop), the project tabs take the top bar's place and show the same on their right.

## The Project panel

<span id="the-project-panel"></span>

| Section | Contents |
| --- | --- |
| **World**, **Project settings**, **Play**, **Audio**, **Tools** | The fixed pages. World shows the number of rooms; Audio shows tracks and sound effects. |
| **Rooms** | Every room with its size in screens. **+** makes a new room (a room needs a tileset first). |
| **Tilesets** | PNGs of 8x8 tiles with collision classes. **+** makes one from a PNG. |
| **Sprites** | Sprite sheets with their frame size and number of animations. **+** makes one from a sheet. |
| **Entity types** | Every entity type with a small picture of its sprite, its behaviours and number of properties. Click one to open it on the [Entities page](./entities); **+** adds a type and opens it. |
| **Asset files** | Every PNG, audio and other file in `assets/`, with its size. **+** makes a new blank image to draw. Click a PNG to open it in the [pixel editor](./pixel-editor). |

The panel always fills the window's height and never scrolls as a whole. Each open section scrolls its own list, and the open sections share the height between them. Drag the line above a section to give it more or less room; double-click the line to share the height out evenly again. Click a section's title to fold it.

### The activity bar

The thin strip of icons on the far left works like VS Code's. The top button, or `Ctrl+B`, hides the Project panel to give the editor the room and brings it back. The magnifying glass [finds anything by name](#finding-by-name). Below them, the fixed pages (World, Project settings, Physics, Play, Audio, [Tools](./tools)) open in one click. The section icons (Rooms, Tilesets, Sprites, Entity types, Asset files) show the panel with that section open; clicking one whose section is already open folds it.

## Finding by name

Press `Ctrl+F` (`Cmd+F` on macOS), or click the magnifying glass on the activity bar, and type part of a name. The box finds rooms, tilesets, sprites, entity types, music tracks, sound effects, asset files and the fixed pages.

![Finding an item by a few letters of its name](/screenshots/finder.png)

- **A few letters are enough.** They have to be in order, but not next to each other: `cvrn` finds "Crystal Cavern". The letters that matched are highlighted.
- **Names come first**, best of all those where a word starts with what you typed. Below them come items whose id or file path matches.
- **Open a result** with `Enter` or a click; `Up` and `Down` move through the list, and `Escape` closes the box. A track or sound effect opens the Audio page with its row marked.
- **With nothing typed**, the box lists the items you opened last, so `Ctrl+F` then `Enter` goes back to the one before. The list is kept in your browser, for each project.

In a browser, `Ctrl+F` opens this box instead of the browser's own search of the page.

## Narrow screens and phones

One panel is shown at a time, switched with the tabs along the bottom (Project, the open item, Tiles, Properties, Build, Log, Problems). Swipe the row to reach the ones off screen. The magnifying glass at its end [finds anything by name](#finding-by-name). Touch targets are larger.

![The studio at phone width](/screenshots/mobile.png)

## Working by keyboard

`Tab` and `Shift+Tab` move between controls. A button, row, tab or toggle with the focus has a blue ring, so you can see what the keys will act on. Clicking with the mouse shows no ring. Text fields, number fields and drop-down lists have no ring.

## Addresses

The open item is kept in the address bar (`#room:entry`, `#entities:sentry-bot`), so a reload or a pasted link comes back to it.

The browser's back and forward move between the items you opened: after following a link, such as a problem to its entity type, back returns to where you were. Moving along the list of entity types with the arrow keys counts as one visit. The [desktop app](./desktop#projects-and-tabs) has keys for the same.

## Saving, undo and live reload

- **Autosave.** Every edit saves by itself a moment after you make it. If a save fails, the top bar says so and the edit stays on screen.
- **Undo and redo** work per document: `Ctrl+Z` and `Ctrl+Shift+Z`, up to 200 steps. Pixel images keep 100 steps.
- **Live reload.** Files changed on disk by something else (your pixel editor, git, a coding agent) show up in the studio straight away. Edits you have not saved yet are kept.
- **What an agent did** shows in the top bar when it works through [the studio's endpoint](./agents). An action that succeeded goes after a few seconds. One that failed stays until you dismiss it with the **x** beside it (Tab to it and press Enter), or until the agent's next action.
- **Agent edits are undoable.** Ctrl+Z in the studio undoes a coding agent's change to a document like any other step.

## Problems

Problems are collected across the whole project and listed in the Problems panel. Click one to open the item it belongs to, at the spot when the [last build said where](./build-and-play#build-problems). A problem about an entity type, its properties or its behaviours opens that type on the [Entities page](./entities). They cover:

- missing files and unknown references;
- rooms with the wrong amount of tile data;
- overlapping rooms on the world map, or rooms outside a sized map;
- sprite frames that are not a GBA size;
- tilesets and rooms over the 1024 background tiles or 16 background palettes, and images the build could not convert (see [Rooms](./rooms#tile-and-palette-budget));
- rooms whose entities need more than 128 sprites or 1024 sprite tiles, as a warning (see [Rooms](./rooms#sprite-budget));
- entity types' behaviours: unknown ones, and properties missing, unknown or out of range (see [Behaviours](./making-a-game#giving-a-type-its-behaviours));
- a value stored by a placed entity that does not fit its type's own property, such as a number for a boolean or an option the list does not have, and an integer default past 32 bits (see [Values that do not fit](./entities#property-misfit));
- references between entities: a target no entity has, a target of a type the property may not point at, an id two entities have, and a type a property may point at that the project does not have (see [References between entities](./rooms#entity-references));
- and more.

Fix them before you build; the build helper reports the limits the studio does not check yet (sprite colours, layers) when it runs. See [Build and Play](./build-and-play).

## Importing files

Images, music and sounds are chosen on your device and stored in the game folder (`assets/sprites/`, `assets/audio/`, and so on). A file is never replaced without asking. Your source files stay the source of truth: the studio reads and watches them and rewrites a PNG only when you draw on it in the pixel editor.
