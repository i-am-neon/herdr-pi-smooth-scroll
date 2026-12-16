# Herdr + Pi Smooth Scroll

Smooth scrolling for Pi in the Herdr Mac app.

Scroll through a long answer without losing your place. The Pi extension eases wheel bursts and page jumps in the live terminal. Press **Ctrl + Shift + Y** to read the same transcript in a native Herdr panel with pixel scrolling. **Esc** returns to your draft.

![Scrolling through a Pi coding session in Herdr, opening the reader and returning to the prompt](docs/glide.gif)

*Real Herdr window, offline session. The GIF replays captured positions at 25 fps. [Dark](docs/dark.png) · [Light](docs/light.png) · [How we test](docs/testing.md)*

## Install

Tested on macOS with Herdr App 0.1.21, herdr-core 0.1.23, Pi 1.10.0 and Node 22. The reader needs a local Herdr pane with `herdr-app` on its PATH.

Clone the project and install both parts.

```sh
git clone https://github.com/i-am-neon/herdr-pi-smooth-scroll.git &&
  cd herdr-pi-smooth-scroll &&
  mod="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/glide" &&
  mkdir -p "$(dirname "$mod")" &&
  mkdir "$mod" &&
  cp herdr/glide/main.js herdr/glide/mod.json "$mod/" &&
  pi install "$PWD"
```

Start Pi in Herdr or run `/reload` in an existing session. Use Pi’s **fullscreen** mode. Keep the checkout in place because Pi loads the extension directly from it. The install stops if a mod named `glide` already exists.

## Use

| In Pi | What happens |
| --- | --- |
| Trackpad or wheel | The first row moves immediately. Bursts ease out over 96 ms. Reverse direction to cancel the tail. |
| Page Up / Page Down | Move Pi’s usual page distance over 168 ms. |
| `/glide` or **Ctrl + Shift + Y** | Open the native reader at your current position. |
| `/glide off` · `/glide on` | Toggle easing for this session. The reader stays available. |

In the reader, use the trackpad, scrollbar, arrow keys, Page Up or Page Down. **Top** and **Latest** jump to either end. **Esc** closes the panel without moving Pi.

### Two ways to scroll

Pi’s terminal draws whole rows. The extension spreads movement across frames and leaves Pi in charge of selection, search, input routing and following new output. It uses Pi 1.10’s fullscreen renderer internals, which can change between releases.

The native reader uses Herdr’s virtual list. It shows a **snapshot** of the rendered transcript, including code colors and tool output. Reopen it for new output. It keeps the terminal’s line breaks and omits inline images and link targets. Use Pi for editing, copying and search.

Only opening the reader transfers transcript text. The extension sends it once over a local Unix socket under `~/.pi/glide`. The mod reads it with macOS’s `/usr/bin/nc`. No transcript file, network service or API key is required. The reader accepts up to 7 MiB of formatted data.

## Try it without installing

Run `python3 tools/lab.py open dark` for a disposable Herdr window with a sample conversation. Close it with `python3 tools/lab.py close`. See [Testing](docs/testing.md) for prerequisites, measurements and demo capture.

## Remove

From this checkout, run `pi remove "$PWD"`. Move the `glide` folder out of Herdr’s `mods` directory and restart Pi.
