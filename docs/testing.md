# Testing Herdr + Pi Smooth Scroll

Run from the checkout on macOS. The JavaScript tests need Node 22 and npm. Native checks use `herdr-app`, `hc`, `pi`, Python 3 and ImageMagick 7 (`magick`) on PATH. Recording also needs FFmpeg. There are no npm dependencies to install.

| Command | Coverage |
| --- | --- |
| `npm test` | Deterministic motion, direction changes, frame stalls, bounds, interruption, teardown and transcript conversion |
| `npm run check` | Unit tests and Herdr’s mod checker in a temporary directory |
| `npm run verify` | All of the above, then real Herdr and Pi in dark and light windows |
| `npm run demo` | Repeat verification and replace the GIF and two PNGs in this directory |

Run one window at a time. Keep the Mac awake during startup and capture. For a longer run use `caffeinate -i npm run verify`. Close a manual fixture before starting the suite.

## Try a gesture

```sh
python3 tools/lab.py open dark 980
python3 tools/lab.py wheel -20
python3 tools/lab.py key pageup
python3 tools/lab.py reader
python3 tools/lab.py shot
python3 tools/lab.py probe
python3 tools/lab.py dismiss
python3 tools/lab.py close
```

Use `open light 760` to check the narrow layout. While the window is open, `python3 tools/lab.py status` prints the fixture path, current pane and visible terminal text. Look in that directory for `frames.jsonl`, `shot.png` and the Herdr log. Closing the window through the script stops its core and leaves the temporary evidence available.

For a hands-on pass, scroll the transcript with one short flick, then reverse direction before it settles. Start typing while a page moves. The motion should stop and the editor should keep your draft. Press **Ctrl + Shift + Y** and drag the trackpad slowly in the reader. Check that a partial row can rest at the top edge. Press **Esc** and check the draft again.

## What the suite measures

The offline fixture installs this checkout into a temporary Pi home and opens a generated trail survey. Its provider rejects model calls. The launcher redirects HOME, the XDG directories, Herdr’s app home, the core session and Pi’s agent directory. It compares core identities before acting. This isolates configuration and session data. It is still a normal local process with your user permissions.

- Herdr delivers Page Up and the reader shortcut to the test terminal. The fixture feeds SGR wheel reports directly into Pi’s fullscreen input handler. Sampling the viewport every 4 ms checks direction, distance, intermediate positions, follow mode and the on/off switch.
- The test mod subclasses the reader in the temporary home. It calls the same navigation method as the reader buttons and reports the native list’s measured offset, viewport and content height. Herdr captures validate visible movement. A covered window can defer layout, so the suite requests a frame before reading back the offset.
- The checks avoid desktop-wide input. They do not measure physical trackpad momentum, display frame rate or input latency. The README GIF steps the real window one row at a time and replays the captures at 25 fps. Use the live measurements for timing.

## Compatibility

The adapter in [viewport.js](../pi/viewport.js) relies on Pi’s fullscreen methods. Test upgrades with `npm run verify`. If motion stops after an upgrade, check `tuiMode` and the adapter’s method guard first. If the reader cannot open, confirm that Pi is local, its pane has focus, and the mod lives under the same Herdr app home as the running window.
