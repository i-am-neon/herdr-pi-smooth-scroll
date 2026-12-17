# Herdr + Pi Smooth Scroll

Scroll a live Pi conversation by the pixel in Herdr for macOS. Flick the trackpad to skim a long reply, then stop on a line of code and keep typing in Pi’s fixed composer. New text follows the bottom until you scroll up to read.

![Herdr + Pi Smooth Scroll with two mint light trails on a black trackpad](preview.png)

## What you see

Keep the existing tabs, sidebar and window controls. Inside the active Pi pane, give the conversation all the space above Pi’s editor, status and footer. Let the editor grow with a multiline draft. A thin scrollbar on the right shows where you are.

Use JetBrains Mono at Herdr’s terminal font size. At 15 px with normal line spacing, rows are 21 px high. Match the terminal’s horizontal padding and the current theme. Keep Pi’s line breaks, message backgrounds, bold text and truecolor code. The [dark mode screenshot](docs/dark.png) shows a dark background (#17191f) and light text (#e7ebf2).

## How it behaves

- A slow two-finger drag reveals partial rows at either edge. A flick carries the trackpad’s momentum. Drag the scrollbar to skip through a long session.
- At the bottom, follow replies as they stream. When the reader scrolls up, hold the view steady as new lines arrive. Scrolling back to the bottom resumes following.
- Page Up and Page Down move by a screen with some overlap. Ctrl + End returns to the latest output. Drag across text and release to copy it.
- Keep Pi’s composer and status visible while Pi is working, waiting or idle. Hand the whole pane back to Pi for search and overlays. Restore scrolling when they close.
- Activate in a single local Pi pane or a zoomed Pi split. Leave other programs and unzoomed splits in their usual layout.

## Built from

Install **both** parts from [the same checkout](https://github.com/i-am-neon/herdr-pi-smooth-scroll#install). Use Pi in fullscreen mode and a personal Herdr layout containing one active-tab block. Run these commands from the repository root, replacing `personal-terminals` with the layout name from `herdr-app status`.

```sh
pi install "$PWD"
python3 tools/layout.py personal-terminals
```

Keep the checkout in place and start Pi or run `/reload`. The installer backs up the layout and mod files, copies `mods/glide/` into Herdr’s app home and wraps the active tab in this column. Preserve the original block’s sizing and leave its siblings alone.

```text
glide-frame    column, no gap or resize handle
├─ glide-body  glide mod, props.original = original block ID
└─ glide-base  stack
   ├─ original active-tab block
   └─ glide-input  stack with a zero-height glide header at the bottom
      └─ glide-editor  active tab for Pi’s composer and footer
```

Use `focused()` and `panes()` to find the local Pi terminal. Use `layout.select` and `layout.resize` to switch the stack and fit the editor. When disconnected, collapse the conversation to 1 px and restore the original tab. The mod has `place: "none"` and needs no global key bindings.

Set `props.composer: true` on the input stack’s header mod. The stack gives it a separate slot from any existing pane header. Extend a transparent scroll target upwards from the bottom of the stack, clipped to the editor and footer. Forward wheel movement to the conversation for the same terminal before Herdr rounds it to whole rows. Leave clicks and typing with Pi.

The companion extension in `pi/live.js` uses `pi/bridge.js` to keep Pi’s fullscreen document mounted and send the changed rows. Strip terminal controls with `pi/lines.js`. In the native view, apply the wheel delta to a pixel offset, clip at the viewport edges and draw only visible rows plus one for partial lines. Report the first visible row and viewport height back to Pi for keyboard navigation.

## Watch out

- The mod reads `~/.pi/glide/<terminal-id>.json` and connects to Pi on `127.0.0.1` using the port and random key in that file. The connection stays on the Mac. The extension sends rendered transcript rows and editor height, keeping the draft text in Pi. The mod launches no programs.
- The installer targets a personal layout. Clone a built-in layout first. Check for an unrelated `glide` mod before installing. Copying the mod folder alone leaves the Pi extension and layout wiring missing.
- Tested with Herdr App 0.1.21, herdr-core 0.1.23, Pi 1.10.0 and Node 22. The extension depends on Pi’s fullscreen internals. For inline images, clickable links or precise selection of complex characters, use `/glide off`. Restore native scrolling with `/glide on`.

## Done when

- In both dark and light mode, a 7-point drag over either the conversation or the editor moves the transcript by one third of a 21-point row. The editor stays still and keeps the draft.
- An incoming reply leaves older text in place while you read. Return to the bottom and the next reply follows automatically.
- Search, a switch to a shell tab and a return to Pi each show the expected view. The [offline checks](https://github.com/i-am-neon/herdr-pi-smooth-scroll/blob/main/docs/testing.md) exercise these transitions with a sample conversation.
