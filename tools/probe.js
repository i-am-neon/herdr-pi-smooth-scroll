// Test-only subclass. Exercise the native scroll handle
// while the fixture is covered, without sending input to the desktop.
import { appHome, readTextFile, writeTextFile, watchFolder } from "herdr";

import Glide from "./glide.js";

export default class Probe extends Glide {
  init(props, cx) {
    super.init(props, cx);
    probe(this, cx);
  }
}

function probe(view, cx) {
  const path = appHome() + "/probe";
  cx.spawn(async cx => {
    for (;;) {
      await watchFolder(path);
      const value = await readTextFile(path + "/request");
      if (!value || value === view.lastRequest) continue;
      view.lastRequest = value;
      const { key, id } = JSON.parse(value);
      if (key) view.move(key);
      cx.notify();
      cx.timer.after(125, cx => {
        const state = { y: view.scroll.offset().y, height: view.scroll.viewport_size().height,
          content: view.scroll.content_size().height, count: view.rows.length };
        cx.spawn(async () => {
          await writeTextFile(path + "/" + id + ".json", JSON.stringify(state), null);
        });
      });
    }
  });
}
