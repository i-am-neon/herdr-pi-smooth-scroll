# ![Herdr + Pi Smooth Scroll](preview.png)

Native, pixel-level scrolling for **live Pi conversations** in Herdr on macOS. Read earlier messages while you draft your next reply.

## Features

- **Scroll by the pixel** over the conversation or the composer. Drag slowly with two fingers or flick to coast with macOS trackpad momentum.
- **Keep typing as you scroll** with Pi’s composer fixed at the bottom and your draft in view.
- **Follow live replies** automatically at the bottom. Scroll up to keep your place while Pi continues writing.
- **Navigate by keyboard** with <kbd>Page Up</kbd> and <kbd>Page Down</kbd>. Press <kbd>Ctrl</kbd> + <kbd>End</kbd> to jump to the latest output and resume following.
- **Skim long conversations** by dragging the scrollbar. Drag across text and release to copy it.

## Demo

![A live Pi conversation scrolling smoothly above the fixed composer in Herdr](docs/glide.gif)

*Two short flicks in an offline Pi session. The GIF replays native Herdr frames at 50 fps. [Dark](docs/dark.png) · [Light](docs/light.png) · [How we test](docs/testing.md)*

## Install

The Herdr mod and its companion Pi extension work together. Both are in this repo. See the [Herdr recipe](RECIPE.md) for the layout and behavior.

Tested with Herdr App 0.1.21, herdr-core 0.1.23, Pi 1.10.0 and Node 22 on macOS. The layout installer requires Python 3. Use Pi’s **fullscreen** mode and a personal Herdr layout with one active-tab block. If you use a built-in layout, clone it in Herdr first.

Replace `personal-terminals` with your layout name from `herdr-app status`.

```sh
git clone https://github.com/i-am-neon/herdr-pi-smooth-scroll.git
cd herdr-pi-smooth-scroll
pi install "$PWD"
python3 tools/layout.py personal-terminals
```

The layout installer backs up your layout and existing mod files, installs the mod, then wraps the active-tab block. Keep the checkout in place. Pi loads the extension from it. Start Pi or run `/reload` in an existing session.

To update an existing installation, pull the latest changes and rerun the layout command with the same layout name. It updates the mod and composer in place.

Native scrolling starts automatically in a single local Pi pane. In a split layout, zoom the Pi pane to activate it. Other programs, unzoomed splits, transcript search and Pi overlays use the original terminal layout.

Use `/glide off` to switch back to the original terminal for this session and `/glide on` to restore native scrolling.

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
