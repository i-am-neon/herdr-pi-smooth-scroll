import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseLine } from "./lines.js";
import { promisify } from "node:util";

function findRows(box, view) {
  if (box.scrollView === view) return box.scrollContentLines;
  for (const child of box.children) {
    const rows = findRows(child, view);
    if (rows) return rows;
  }
}

export function snapshot(tui) {
  const frame = tui?.currentLayout;
  const view = frame?.primaryScrollView;
  const lines = view && findRows(frame.root, view);
  if (!lines) throw new Error("No fullscreen transcript available");
  const rows = lines.map(parseLine);
  const data = JSON.stringify({ rows, top: view.scrollTop, end: view.isFollowingEnd });
  if (Buffer.byteLength(data) > 7 * 1024 * 1024) throw new Error("Transcript exceeds the 7 MiB reader limit");
  return data;
}

// One local transfer on explicit request. No transcript file or network port.
export async function openReader(tui) {
  const id = process.env.HC_TERMINAL_ID;
  if (!/^t[a-z0-9]+$/i.test(id ?? "")) throw new Error("Open Pi in a local Herdr terminal");
  const data = snapshot(tui);
  const dir = join(homedir(), ".pi", "glide");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const socket = join(dir, id + ".sock");
  const server = createServer(client => {
    server.close();
    client.on("error", () => client.destroy());
    client.end(data);
  });
  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(socket, resolve);
    });
    const accepted = new Promise(resolve => server.once("connection", resolve));
    await promisify(execFile)("herdr-app", ["do", "mod.open", "--name", "glide"], { timeout: 3000 });
    let timeout;
    try {
      await Promise.race([accepted, new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error("Check the Smooth Scroll mod and focused pane")), 3500);
      })]);
    } finally {
      clearTimeout(timeout);
    }
  } finally {
    if (server.listening) server.close();
  }
}
