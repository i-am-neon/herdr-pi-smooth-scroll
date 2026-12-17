import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { Buffer } from "buffer";
import { connect } from "net";
import { checking, focused, home, nextCommand, panes, props, readTextFile, run, settings, theme } from "herdr";

export default class Conversation extends View {
  init(_, cx) {
    this.rows = [];
    this.height = this.y = 0;
    this.line = 21;
    this.follow = true;
    const config = props();
    this.original = config?.original;
    this.composer = config?.composer;
    if (checking()) {
      // Exercise event registration and the row builder in herdr-app check.
      this.live = true;
      this.height = 200;
      this.rows = [{ spans: [["Check", null, true]] }];
      return;
    }
    if (!this.original && !this.composer) return;
    // Herdr broadcasts mod commands to both copies. Drain both queues, but
    // only the live conversation for this terminal may apply the movement.
    cx.spawn(async cx => {
      for (;;) {
        const [action, id, amount] = (await nextCommand()).split(":");
        if (action !== "wheel" || !this.live || this.peer?.id !== id) continue;
        const pixels = Number(amount);
        if (Number.isFinite(pixels) && this.target() === id) this.scroll(pixels, cx);
      }
    });
    if (this.composer) return;
    this.show(false);
    // Hidden or covered tabs can change without a paint. Retest liveness
    // slowly there. Visible tab changes also schedule sync from render().
    cx.timer.every(1000, cx => this.sync(cx));
    this.sync(cx);
  }

  show(live, rows = 6) {
    const s = settings();
    const padding = s.terminal_padding;
    const vertical = Array.isArray(padding) ? padding[0] : padding || 0;
    const px = Math.ceil(Math.max(5, rows) * (s.font_size || 15) * 1.48 * (s.terminal_line_height || 1) + 2 * vertical);
    if (live === this.live && (!live || px === this.px)) return;
    this.live = live;
    this.px = px;
    run("layout.select", { stack: "glide-base", child: live ? "glide-input" : this.original });
    run("layout.resize", { id: "glide-base", ...(live ? { px } : { weight: 1 }) });
    run("layout.resize", { id: "glide-body", ...(live ? { weight: 1 } : { px: 1 }) });
  }

  target() {
    const f = focused();
    const active = panes().filter(p => p.tab === f?.tab);
    const pane = active.find(p => p.pane === f?.pane);
    if (pane?.app !== "pi" || (active.length !== 1 && !pane.zoomed)) return;
    if (f.terminal === pane.terminal && /^t[a-z0-9]+$/i.test(f.terminal)) return f.terminal;
  }

  close() {
    try { this.peer?.socket?.close(); } catch {}
    this.peer = undefined;
  }

  sync(cx) {
    const id = this.target();
    if (this.peer?.id === id) return;
    if (id && this.retry === id && Date.now() < this.retryAt) return;
    this.close();
    this.rows = [];
    this.follow = true;
    this.show(false);
    this.selection = this.drag = undefined;
    cx.notify();
    if (!id) return;
    const peer = this.peer = { id };
    cx.spawn(async cx => {
      try {
        const info = await readTextFile(home() + "/.pi/glide/" + id + ".json");
        if (!info || this.peer !== peer) return;
        const { port, key } = JSON.parse(info);
        const socket = peer.socket = await connect("127.0.0.1", port);
        if (this.peer !== peer) return;
        await socket.write(key + "\n");
        let data = "";
        while (this.peer === peer) {
          let bytes;
          try { bytes = await socket.read(65536); }
          catch (error) {
            // Herdr times out a read after 30 quiet seconds. Keep the
            // viewport and wheel handler mounted while the user reads.
            if (error.message === "socket read failed: timed out") continue;
            throw error;
          }
          if (!bytes || !bytes.length) break;
          // Buffer complete UTF-8 frames, even across a split code point.
          data += Buffer.from(bytes).toString("latin1");
          let nl;
          while ((nl = data.indexOf("\n")) !== -1) {
            const frame = JSON.parse(Buffer.from(data.slice(0, nl), "latin1").toString("utf8"));
            data = data.slice(nl + 1);
            if (this.peer !== peer || this.target() !== id) return;
            if (frame.pause) this.show(false);
            if (frame.rows) {
              if (frame.start > this.rows.length) throw Error("Transcript out of sync");
              if (this.selection && this.selection[1].row >= frame.start) this.selection = undefined;
              this.rows.length = frame.start;
              for (const row of frame.rows) this.rows.push(row);
              this.show(true, frame.height);
              this.retry = undefined;
            }
            if (frame.top !== undefined) {
              this.follow = frame.top === "end";
              if (!this.follow) this.y = frame.top * this.line;
            }
            if (frame.lines) this.scroll(frame.lines * this.line, cx);
            this.clamp();
            cx.notify();
          }
        }
      } catch (e) { console.log("glide", String(e)); }
      finally {
        try { peer.socket?.close(); } catch {}
        if (this.peer === peer) {
          this.retry = peer.id;
          this.retryAt = Date.now() + 800;
          this.peer = undefined;
          this.rows = [];
          this.show(false);
          cx.notify();
        }
      }
    });
  }

  max() { return Math.max(0, this.rows.length * this.line - this.height); }
  clamp() {
    this.y = this.follow ? this.max() : Math.max(0, Math.min(this.max(), this.y));
  }
  report(cx) {
    if (this.reporting || !this.peer?.socket) return;
    this.reporting = true;
    cx.timer.after(60, cx => {
      this.reporting = false;
      if (!this.live || !this.peer?.socket || !this.height) return;
      const socket = this.peer.socket;
      const rows = Math.max(1, Math.floor(this.height / this.line));
      const top = this.follow ? "end" : Math.floor(this.y / this.line);
      cx.spawn(async () => {
        try { await socket.write(JSON.stringify({ rows, top }) + "\n"); } catch {}
      });
    });
  }

  wheel(event, cx) {
    const s = settings();
    const dy = event.delta_lines?.y != null ? event.delta_lines.y * this.line : event.delta.y / (s.zoom || 1);
    if (!dy) return;
    const pixels = -dy * (s.terminal_scroll_speed || 1);
    if (!this.composer) return this.scroll(pixels, cx);
    const id = this.target();
    if (id) run(`glide.wheel:${id}:${pixels}`);
  }

  scroll(pixels, cx) {
    const next = Math.min(this.max(), Math.max(0, this.y + pixels));
    if (next === this.y) return;
    this.y = next;
    this.follow = this.y >= this.max() - 0.01;
    this.report(cx);
    cx.notify();
  }

  point(x, y) {
    const row = Math.min(this.rows.length - 1, Math.max(0, Math.floor((this.y + y) / this.line)));
    return { row, col: Math.max(0, Math.round((x - this.pad) / this.cell)) };
  }

  select(a, b, cx) {
    this.selection = a.row < b.row || (a.row === b.row && a.col < b.col) ? [a, b] : [b, a];
    cx.notify();
  }

  release(cx) {
    if (this.drag?.start && this.selection) {
      const [a, b] = this.selection;
      const text = this.rows.slice(a.row, b.row + 1).map(({ spans }, i) => {
        const line = spans.map(span => span[0]).join("");
        return Array.from(line).slice(i ? 0 : a.col, a.row + i === b.row ? b.col : undefined).join("");
      }).join("\n");
      if (text) cx.write_to_clipboard(text);
    }
    this.drag = undefined;
  }

  row({ spans, background }, index, t) {
    let item = h_flex().absolute().top(index * this.line - this.y).left(0).w_full().h(this.line)
      .items_center().bg(background ?? t.background).whitespace_nowrap().pl(this.pad);
    if (this.selection) {
      const [a,b] = this.selection;
      if (index >= a.row && index <= b.row) {
        const left = index === a.row ? a.col : 0;
        const right = index === b.row ? b.col : spans.reduce((n, span) => n + Array.from(span[0]).length, 0);
        if (right > left) item = item.child(div().absolute().left(this.pad + left * this.cell)
          .w((right - left) * this.cell).h(this.line).bg(t.selection ?? t.selected));
      }
    }
    return item.children(spans.map(([text, color, bold]) => div().flex_none()
      .text_color(color ?? t.terminal_foreground ?? t.foreground)
      .when(bold, el => el.font_bold()).child(text)));
  }

  render(cx) {
    if (this.original && this.peer?.id !== this.target() && !this.scheduled) {
      this.scheduled = true;
      cx.timer.after(1, cx => { this.scheduled = false; this.sync(cx); });
    }
    const t = theme(), s = settings();
    const size = s.font_size || 15;
    this.line = Math.round(size * 1.42 * (s.terminal_line_height || 1));
    const onWheel = (event, cx) => {
      cx.stop_propagation();
      this.wheel(event, cx);
    };
    // The input stack clips this transparent hit area to the dock. Anchor
    // it at the bottom so it covers growing drafts without taking a row.
    if (this.composer) {
      if (!this.target()) return div();
      const height = window.viewport_size().height / (s.zoom || 1);
      return div().size_full().relative().child(div().absolute().bottom(0).left(0)
        .w_full().h(height).on_scroll_wheel(onWheel));
    }
    const bg = t.background;
    this.pad = Array.isArray(s.terminal_padding) ? s.terminal_padding[1] : s.terminal_padding ?? 10;
    this.cell = size * 0.6;
    if (!this.live || (!checking() && this.peer?.id !== this.target())) return div().size_full().bg(bg);
    this.clamp();
    const first = Math.floor(this.y / this.line);
    const rows = this.rows.slice(first, first + Math.ceil(this.height / this.line) + 1);
    const thumb = Math.max(24, this.height * this.height / (this.rows.length * this.line || 1));
    return div().id("pi-live").size_full().relative().overflow_hidden().bg(bg)
      .font_family("JetBrains Mono").text_size(size).cursor_text()
      .on_mouse_down("left", (e, cx) => {
        if (!e.local_position || !this.rows.length) return;
        cx.stop_propagation();
        const zoom = settings().zoom || 1;
        const x = e.local_position.x / zoom, y = e.local_position.y / zoom;
        if (x > this.width - 12 && this.max()) {
          const top = (this.height - thumb) * this.y / this.max();
          const offset = y >= top && y <= top + thumb ? y - top : thumb / 2;
          this.drag = { offset };
          this.scroll((y - offset) * this.max() / Math.max(1, this.height - thumb) - this.y, cx);
        } else {
          const start = this.point(x, y);
          this.drag = { start };
          this.select(start, start, cx);
        }
      })
      .on_mouse_move((e, cx) => {
        if (!this.drag || e.pressed_button !== "left") return;
        const zoom = settings().zoom || 1;
        const y = e.local_position.y / zoom;
        if (this.drag.start) this.select(this.drag.start, this.point(e.local_position.x / zoom, y), cx);
        else this.scroll((y - this.drag.offset) * this.max() / Math.max(1, this.height - thumb) - this.y, cx);
      })
      .on_window_mouse_up("left", (_, cx) => this.release(cx))
      .on_mouse_down_out((_, cx) => {
        if (this.selection) { this.selection = undefined; cx.notify(); }
      })
      .on_size_change((sz, cx) => {
        this.width = sz.width / (settings().zoom || 1);
        this.height = sz.height / (settings().zoom || 1);
        this.clamp();
        this.report(cx);
        cx.notify();
      })
      .on_scroll_wheel(onWheel)
      .children(rows.map((row, i) => this.row(row, first + i, t)))
      .when(this.max() > 0, el => el.child(div().absolute().right(3).top((this.height - thumb) * this.y / this.max())
        .w(4).h(thumb).rounded(2).bg(t.muted).opacity(0.55).cursor_pointer()));
  }
}
