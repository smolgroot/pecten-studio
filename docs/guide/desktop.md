# Desktop app

The desktop app is the same studio in its own window. It opens any folder as a project and keeps several projects open at once, one tab each.

## Install it

The desktop app is available for Linux on x64. Download it from the [latest release](https://github.com/smolgroot/pecten-studio/releases/latest).

**AppImage**, which needs no installation:

```sh
chmod +x pecten-studio-*.AppImage
./pecten-studio-*.AppImage
./pecten-studio-*.AppImage ../my-game     # and open a folder
```

If it stops with a FUSE error, start it with `APPIMAGE_EXTRACT_AND_RUN=1` set in the environment.

On a Wayland desktop the app runs through XWayland, so the window gets its title bar and icon from the desktop. To run it as a native Wayland window, start it with `--ozone-platform=wayland`. On GNOME 50 that window has no title bar.

**Debian or Ubuntu package**, which adds the app to the desktop menu:

```sh
sudo apt install ./pecten-studio-*.deb
pecten-studio-desktop ../my-game
```

Each release also has a `SHA256SUMS.txt`. To check a download, run `sha256sum --check --ignore-missing SHA256SUMS.txt` in the folder that holds both files.

Editing needs nothing else. [Building a game](#building-a-game) needs the Rust tools.

## Run it from a checkout

```sh
pnpm install
pnpm desktop:dev                # run the app; the studio page rebuilds as you edit it
pnpm desktop:dev ../my-game     # and open a folder
```

To make installable Linux packages:

```sh
pnpm desktop:dist
```

The AppImage and `.deb` are written to `desktop/release/`.

## Projects and tabs

| Action | How |
| --- | --- |
| Open a folder | **File > Open Folder** or Ctrl+O, the **+** in the tab bar, or a folder on the command line |
| Switch project | Click its tab, or Ctrl+Tab and Ctrl+Shift+Tab |
| Reach the tabs from the keyboard, and go back to the page | F6; on a tab, the [arrow keys, Enter and Delete](../reference/shortcuts#desktop-app) |
| Reach a tab that does not fit | The arrow buttons at either end of the tabs, or the mouse wheel over them |
| Close a document | Its **x** in the page, or **File > Close Document** (Ctrl+W) |
| Go back and forward between the items you opened | **View > Back** and **Forward**: Alt+Left and Alt+Right, or Cmd+[ and Cmd+] on macOS |
| Close a project | Its **x**, a middle click on the tab, Delete on a focused tab, or **File > Close Project** (Ctrl+Shift+W) |

Ctrl+W closes the document tab in front (a room, a sprite, a tileset), as in a code editor; with no document tab open it does nothing. Closing the whole project takes Ctrl+Shift+W.

When there are more tabs than fit, a button at each end of them says how many are out of sight on that side, and brings the next one into view. The current project's tab is always scrolled into view.

Opening a folder that is already open shows its tab. Starting the app again with a folder adds it to the window that is already running. The tabs that were open come back the next time the app starts.

Each project runs on its own: its undo history, build and emulator are separate from the others. A build keeps running while you work in another tab, and a mark on the tab shows its state: a spinner while the project is starting or building, a tick when the last build passed, and a cross when it failed or the project's server stopped. With motion reduced in the system settings, the spinner stays still. The right of the tab row shows the current project's [status](#status-in-the-tab-row); in a narrow window or at a high zoom it can take a second row. The game in Play pauses while its tab is hidden.

Closing a tab writes any edit not yet saved. Closing a tab that is building asks first, because it stops the build.

## Status in the tab row

At the right of the tab row, the app shows what the top bar shows in the browser: errors and warnings, the [ROM state](./build-and-play#rom-state-in-the-top-bar) with its **Build dev** or **Patch** button, what a coding agent just did, and why an edit was not saved.

These messages are cut to fit. Click one, or focus it and press Enter, to read it in full in a panel under the tab row. The panel stays until you close it with its **x** or Escape. A **Not saved** message always shows at least its first sentence, taking room from the other items and, if it must, from the tabs, which then scroll.

When the tabs need the room, the other messages give way to the error and warning counts, the **Build dev** or **Patch** button and a single sign. Press the sign to read them.

## Zoom

To make the text and controls larger or smaller, use the **View** menu:

| Action | How |
| --- | --- |
| Larger | **View > Zoom In** or Ctrl+= |
| Smaller | **View > Zoom Out** or Ctrl+- |
| Back to 100 % | **View > Actual Size** or Ctrl+0 |

The zoom goes from 50 % to 300 %. It applies to the tab bar and to every project, including ones you open later, and it is kept for the next start.

## Building a game

A folder needs a Rust game crate before it can build. If it has none, the **Build** panel offers **Set up game crate**. This adds:

- `Cargo.toml`, `build.rs`, `rust-toolchain.toml`, `.cargo/config.toml`, `.gitignore` and a starter `src/main.rs` that shows the start room;
- a copy of the studio's Rust crates in `vendor/`, so the game builds wherever the folder is;
- build commands in Project settings, if they are still the defaults.

It never replaces a file that exists.

The Build panel also says when `rustup`, the pinned Rust nightly, `rust-src` or `agb-gbafix` is missing, with the command that installs it. Builds use the `PATH` of your login shell, so tools installed there are found even when the app is started from the desktop menu.

## Coding agents

Every open project has its own MCP endpoint. **Project > Copy MCP Endpoint** copies the one for the current tab. A project keeps its port between launches, so the address stays valid. The first project gets port 4517 when it is free, and later ones get the next free port.

What the agent did shows at the right of the tab row. A failed action stays until the agent's next one, or until you dismiss it with its **x** or **View > Dismiss Agent Message** (Ctrl+Shift+M).

The `pecten-studio mcp` command is not part of the packaged app. Use the endpoint, or run the command from a checkout.

## Publishing a release

Pushing a version tag builds the app and publishes it:

```sh
git tag v0.2.0
git push origin v0.2.0
```

The **Release** GitHub Actions workflow runs the type checks and tests, builds the AppImage and `.deb` with the tag's version, and creates a GitHub Release with generated notes and checksums. A tag with a suffix, such as `v0.2.0-rc.1`, makes a pre-release. The same tag also publishes this documentation.
