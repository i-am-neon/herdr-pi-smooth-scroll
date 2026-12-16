import { View, div } from "gpui-kit";
import { h_flex, v_flex, Scrollbar, VirtualListScrollHandle, v_virtual_list } from "gpui-base";
import { checking, closeOverlay, exec, focused, home, props, settings, theme } from "herdr";

const ROW = 24;

function columns(text) {
  let width = 0;
  for (const char of text) {
    if (/\p{Mark}/u.test(char)) continue;
    width += /[\p{Ideographic}\p{Extended_Pictographic}ぁ-ヿ가-힣！-～]/u.test(char) ? 2 : 1;
  }
  return width;
}

export default class Glide extends View {
  init(_, cx) {
    this.scroll = VirtualListScrollHandle.new();
    this.handle = cx.focus_handle();
    this.rows = [];
    this.message = "Opening transcript…";
    if (checking()) return;
    const id = focused()?.terminal;
    this.handle.focus();
    cx.spawn(async cx => {
      try {
        if (!/^t[a-z0-9]+$/i.test(id ?? "")) throw new Error();
        const result = await exec("/usr/bin/nc", ["-d", "-U", home() + "/.pi/glide/" + id + ".sock"], { timeout: 3500 });
        const data = JSON.parse(result.stdout);
        this.rows = data.rows;
        this.width = this.rows.reduce((max, row) =>
          Math.max(max, row.spans.reduce((sum, [text]) => sum + columns(text), 0)), 0);
        this.message = "Empty transcript";
        if (data.end) this.scroll.scroll_to_bottom();
        else this.pendingTop = data.top;
      } catch {
        this.message = "Open this reader with /glide in a local Pi pane.";
      }
      cx.notify();
    });
  }

  // Herdr's default scroll_to_item only reveals an item if it is offscreen.
  // Centering the middle row keeps the same top line as the terminal.
  position(top, height) {
    const middle = Math.max(0, Math.floor(height / (ROW * 2)));
    const target = Math.min(this.rows.length - 1, Math.max(0, top) + middle);
    if (target >= 0) this.scroll.scroll_to_item(target, "center");
  }

  move(key) {
    const height = this.scroll.viewport_size().height;
    const at = Math.round(this.scroll.offset().y / ROW);
    const page = Math.max(1, Math.floor(height / ROW) - 2);
    const step = { up: -1, down: 1, pageup: -page, pagedown: page, space: page }[key];
    if (key === "escape") closeOverlay(props().overlay);
    else if (key === "end") this.scroll.scroll_to_bottom();
    else if (key === "home") this.scroll.scroll_to_item(0);
    else if (step) this.position(at + step, height);
    else return false;
    return true;
  }

  render(cx) {
    const t = theme();
    const button = (label, key) => div().id(key).cursor_pointer().px(8).py(4).rounded(5)
      .text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_click((_, cx) => { this.move(key); cx.notify(); }).child(label);
    const row = ({ spans, background }, index) => h_flex().w_full().h(ROW)
      .items_center().bg(background ?? t.background).whitespace_nowrap()
      .child(div().w(50).flex_none().text_size(11).text_color(t.dim).text_right().pr(12)
        .child(String(index + 1)))
      .children(spans.map(([text, color, bold]) => div().flex_none().text_color(color ?? t.foreground)
        .when(bold, el => el.font_bold()).child(text)));
    return v_flex().id("glide").size_full().track_focus(this.handle)
      .bg(t.background).text_color(t.foreground).text_size(13)
      .on_key_down((event, cx) => {
        if (this.move(event.key)) { cx.stop_propagation(); cx.notify(); }
      })
      .child(h_flex().h(44).flex_none().items_center().px(16).gap(8).bg(t.surface)
        .border_b(1).border_color(t.border)
        .child(div().font_semibold().child("Herdr + Pi Smooth Scroll"))
        .child(div().flex_1().text_color(t.muted).child("Pi   /   " + this.rows.length + " lines"))
        .child(button("Top", "home")).child(button("Latest", "end")).child(button("Esc", "escape")))
      .child(!this.rows.length ? div().p(24).child(this.message) :
        div().flex_1().min_h(0).relative().font_family("JetBrains Mono").text_size(14)
          .id("reader").on_size_change((size, cx) => {
            if (this.pendingTop === undefined || !size.height) return;
            this.position(this.pendingTop, size.height / settings().zoom);
            this.pendingTop = undefined;
            cx.notify();
          })
          .child(div().id("glide-x").size_full().overflow_x_scrollbar()
            .child(div().w_full().min_w(this.width * 8.6 + 72).h_full()
              .child(v_virtual_list("glide-rows", this.rows.length, ROW, i => String(i),
                range => this.rows.slice(range.start, range.end).map((line, i) => row(line, range.start + i)))
                .track_scroll(this.scroll).size_full())))
          .child(Scrollbar.vertical("glide-rows").viewport_from_layout().absolute().inset_0()));
  }
}
