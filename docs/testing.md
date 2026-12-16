# Testing native Pi scrolling

Use Node 22 and npm for unit tests. Native checks also need macOS, Python 3, `herdr-app`, `hc`, `pi` and ImageMagick 7 (`magick`) on PATH. Demo recording and playback checks use `ffmpeg` and `ffprobe`. There are no npm dependencies to install.

| Command | Coverage |
| --- | --- |
| `npm test` | Layout attach and detach, live updates, draft isolation, keyboard navigation, search and styling |
| `npm run check` | Unit tests plus Herdr’s mod checker in a scratch directory |
| `npm run verify` | Both checks, then real Pi and Herdr in a wide dark window and a narrow light window |
| `npm run demo` | Repeat verification, record and check the GIF, and regenerate both screenshots in `docs/` |
| `python3 tools/demo.py` | Check the existing GIF without opening Herdr or changing any files |

Close any manual test window with the script before running the suite. Run windows sequentially. On a Mac that may sleep, use `caffeinate -i npm run verify`.

## Manual test

```sh
python3 tools/lab.py open dark 980
python3 tools/lab.py shot
python3 tools/lab.py wheel -7
python3 tools/lab.py shot
python3 tools/lab.py probe
python3 tools/lab.py key pageup
python3 tools/lab.py close
```

Use `open light 760` to test a narrow light window. The launcher prints its scratch directory. Captures and logs stay there after close. A covered window can delay layout until a capture. Request a shot before inspecting the first offset.

In the window, try a slow two-finger drag, a flick and a reversal. Look for partial text rows along both edges. Keep a draft in the editor while scrolling. Type `stream` and press Enter to append six synthetic updates. When reading older messages, the first visible line should stay put. Scroll back to the end to follow output again.

## What counts as proof

A successful Page Up alone cannot establish pixel scrolling. The fixture passes a seven-point wheel delta through the native view’s wheel handler. It captures actual Herdr frames before and after, excludes the tab bar and composer, and compares every possible vertical displacement within one row. On a 2× display, the expected shift is 14 physical pixels for a 42-pixel row. A blank or broken view fails the comparison.

The suite checks typing, Page Up, Ctrl + End, incoming updates both while reading and following, search, switching to a shell tab, and the on/off commands. Test-only code in `tools/probe.js` exposes native measurements in the scratch home.

The lab uses a temporary HOME, XDG directories, Herdr app home, core session and Pi agent directory. It verifies the core identity before acting. It uses generated survey data, an offline provider and no model calls. The fixture runs under your normal macOS user.

## Demo playback

The 2.4-second loop starts moving on the second frame. Each flick covers seven rows, accelerates for 120 ms and coasts for one second. The return flick follows the same speed curve in the opposite direction. The script passes these offsets through Herdr’s wheel handler and captures the rendered window. The gallery artwork in `preview.png` stays separate from the demo.

The checker decodes the GIF, verifies a 20 ms delay for each frame and tracks the top edge of the blue prompt. A jump over eight pixels, a missed position or a discontinuity at the loop boundary fails the check. These measurements cover the encoded animation. Physical trackpad latency and display refresh rate depend on the Mac.

## Upgrade checks

Run `/reload` and confirm a local Pi tab uses the `glide-input` layout block while the editor stays visible. Switching back to a shell should restore its original block. If a previously installed JavaScript entry stays cached, restart Pi. The live integration relies on Pi’s fullscreen stack and scroll view internals. Recheck after upgrading Pi or Herdr.
