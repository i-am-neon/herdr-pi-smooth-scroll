# Herdr + Pi Smooth Scroll

Scroll the **live Pi conversation** by pixels in the Herdr Mac app. The transcript moves under your fingers while Pi’s own composer stays put. New replies follow the bottom until you scroll up to read.

![Trackpad-sized movements in a live Pi transcript with the composer fixed below](docs/glide.gif)

*Native Herdr captures from an offline fixture, replayed at 30 fps. [Dark](docs/dark.png) · [Light](docs/light.png) · [How we test](docs/testing.md)*

## Install

Tested with Herdr App 0.1.21, herdr-core 0.1.23, Pi 1.10.0 and Node 22 on macOS. Use Pi’s **fullscreen** mode and a personal Herdr layout with one active-tab block. If you use a built-in layout, clone it in Herdr first.

Run these commands in this checkout. Replace `personal-terminals` with your layout name from `herdr-app status`.

```sh
pi install "$PWD"
python3 tools/layout.py personal-terminals
```

The second command backs up your layout and existing mod files, installs the mod, then wraps the active-tab block. Keep the checkout in place. Pi loads the extension from it. Start Pi or run `/reload` in an existing session.

## Use

| Action | Result |
| --- | --- |
| Scroll over the conversation | Move in pixel increments with the trackpad, including momentum. |
| Drag the scrollbar | Skim a long session. |
| Drag across text | Select and copy on release. |
| Page Up / Page Down | Move by a screen with some overlap. |
| Ctrl + End | Return to the latest output and resume following. |
| `/glide off` · `/glide on` | Use the original terminal or restore native scrolling for this session. |

Native scrolling starts automatically in a single local Pi pane. Zoom a split pane to use it there. Other programs, unzoomed splits, transcript search and Pi overlays use the original terminal layout. No reader shortcut is needed.

## How it works

The Pi extension sends the rendered transcript and subsequent changes to a native Herdr view. The view draws only visible rows and applies the trackpad offset before rounding to display pixels. The terminal below it runs Pi’s editor, status and footer. Changing tabs disconnects the view and returns the transcript to Pi.

The connection uses an ephemeral loopback TCP port with a per-session random key. A private file under `~/.pi/glide` holds the connection details. The bridge keeps transcript content in memory. It sends neither the editor buffer nor link targets.

The extension uses Pi 1.10 fullscreen internals. Native text preserves line breaks, truecolor and bold. Inline images, clickable links and precise selection of complex Unicode clusters have limitations. Use `/glide off` for the full terminal renderer.

## Test or remove

Run `npm run verify` for [the offline checks](docs/testing.md). To remove the integration, run these commands in the checkout, then restart Pi.

```sh
python3 tools/layout.py personal-terminals --remove
pi remove "$PWD"
```

The layout command unwraps the original tab block and leaves the inactive mod folder in place. You can move `glide` out of Herdr’s `mods` folder once no layout references it.
