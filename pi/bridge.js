import { createServer } from "node:net";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile, rename, readFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";
import { parseLine } from "./lines.js";

// Keep Pi's document and input dock mounted. While the native surface is
// attached, only the dock consumes terminal rows. Pi still handles its keys.
export function present(tui, send) {
  const root = tui.layoutRoot;
  const entry = root?.entries?.[0];
  const view = entry?.component;
  if (!view?.primary || !view.updateLayout || !root.entries[1]) throw Error("Unsupported Pi layout");
  const old = { ...entry };
  const restores = [];
  let last = [], lastHeight, closed = false, pending = false, suspended = false;
  let visible = Math.max(5, view.viewportHeight);
  function layout(native) {
    for (const key of ["minSize", "maxSize", "grow"]) {
      if (native) entry[key] = 0;
      else if (Object.hasOwn(old, key)) entry[key] = old[key];
      else delete entry[key];
    }
    tui.requestRender(true);
  }
  function hook(key, fn) {
    const own = Object.hasOwn(view, key);
    const original = view[key];
    const handler = (...args) => fn(original.bind(view), ...args);
    view[key] = handler;
    restores.push(() => {
      if (view[key] !== handler) return;
      if (own) view[key] = original;
      else delete view[key];
    });
  }
  function publish() {
    pending = false;
    if (closed) return;
    const frame = tui.currentLayout?.root;
    const body = frame?.children[0];
    if (body?.scrollView !== view || !body.scrollContentLines) return;
    // Give terminal-owned dialogs and transcript search the full window.
    const pause = Boolean(tui.hasOverlay() || tui.activeSearch);
    if (pause !== suspended) {
      suspended = pause;
      layout(!pause);
      if (pause) send({ pause: true });
      lastHeight = undefined;
    }
    if (suspended) return;
    const lines = body.scrollContentLines;
    const dock = frame.children[1];
    const height = dock.children.reduce((sum, box) => sum + (box.lines?.length ?? box.rect.height), 0);
    if (last === lines && height === lastHeight) return;
    let start = 0;
    while (start < lines.length && lines[start] === last[start]) start++;
    if (height !== lastHeight || start < lines.length || lines.length !== last.length) {
      const top = lastHeight === undefined ? (view.isFollowingEnd ? "end" : view.scrollTop) : undefined;
      send({ start, rows: lines.slice(start).map(parseLine), height, top });
    }
    last = lines;
    lastHeight = height;
  }
  hook("updateLayout", (original, count, rows, render) => {
    original(count, suspended ? rows : visible, render);
    if (!pending) {
      pending = true;
      queueMicrotask(publish);
    }
  });
  for (const key of ["scrollBy", "scrollTo", "scrollToStart", "scrollToEnd"]) {
    hook(key, (original, ...args) => {
      const result = original(...args);
      if (!suspended) {
        if (key === "scrollBy") send({ lines: args[0] });
        else send({ top: view.isFollowingEnd ? "end" : view.scrollTop });
      }
      return result;
    });
  }
  const seek = Object.getPrototypeOf(view).scrollTo;
  layout(true);
  return {
    position(rows, top) {
      if (closed || suspended || !Number.isSafeInteger(rows) || rows < 1 || rows > 10000) return;
      visible = rows;
      if (Number.isSafeInteger(top)) seek.call(view, top);
      else if (top === "end") seek.call(view, Number.MAX_SAFE_INTEGER);
    },
    close() {
      closed = true;
      for (const restore of restores) restore();
      layout(false);
    },
  };
}

// A private per-terminal rendezvous file contains no conversation data.
// Only one local Herdr view is attached at a time.
export async function listen(tui, id) {
  const dir = join(homedir(), ".pi", "glide");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const descriptor = join(dir, id + ".json");
  const key = randomBytes(32).toString("hex");
  let active, surface;
  function reset() {
    active?.destroy();
    active = undefined;
    surface?.close();
    surface = undefined;
  }
  const server = createServer(socket => {
    socket.on("error", () => socket.destroy());
    socket.on("close", () => { if (active === socket) reset(); });
    socket.setTimeout(3000, () => socket.destroy());
    let buffer = "";
    socket.on("data", chunk => {
      buffer += chunk;
      if (buffer.length > 4096) return socket.destroy();
      let nl;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 1);
        try {
          if (active !== socket) {
            if (line !== key) return socket.destroy();
            socket.setTimeout(0);
            reset();
            active = socket;
            surface = present(tui, message => {
              if (socket.destroyed) return;
              if (socket.writableLength > 8 * 1024 * 1024) return socket.destroy();
              socket.write(JSON.stringify(message) + "\n");
            });
          } else {
            const { rows, top } = JSON.parse(line);
            surface.position(rows, top);
          }
        } catch {
          socket.destroy();
          return;
        }
      }
    });
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const data = JSON.stringify({ port: server.address().port, key });
  const temp = descriptor + "." + process.pid;
  try {
    await writeFile(temp, data, { mode: 0o600, flag: "wx" });
    await rename(temp, descriptor);
  } catch (error) {
    server.close();
    throw error;
  }
  return async () => {
    server.close();
    reset();
    if (await readFile(descriptor, "utf8").catch(() => "") === data)
      await unlink(descriptor).catch(() => {});
  };
}
