import { stripVTControlCharacters } from "node:util";

function rgb(params) {
  return "#" + params.map(n => n.toString(16).padStart(2, "0")).join("");
}

// Keep text, truecolor and emphasis. Never forward terminal control strings
// (including link targets and image payloads) to the native text renderer.
export function parseLine(input) {
  const source = input.replace(/\x1b[\]_P^X][\s\S]*?(?:\x07|\x1b\\|$)/g, "");
  const spans = [];
  let color = null, background = null, bold = false, start = 0;
  function add(text) {
    const clean = stripVTControlCharacters(text).replace(/[\x00-\x1f\x7f-\x9f]/g, "");
    if (!clean) return;
    const last = spans.at(-1);
    if (last && last[1] === color && last[2] === bold) last[0] += clean;
    else spans.push([clean, color, bold]);
  }
  for (const match of source.matchAll(/\x1b\[([\d;]*)m/g)) {
    add(source.slice(start, match.index));
    start = match.index + match[0].length;
    const codes = match[1].split(";").map(Number);
    for (let i = 0; i < codes.length; i++) {
      const code = codes[i];
      if (code === 0 || code === 39) color = null;
      if (code === 0 || code === 22) bold = false;
      if (code === 1) bold = true;
      if (code !== 38 && code !== 48) continue;
      if (codes[i + 1] === 5) { i += 2; continue; }
      if (codes[i + 1] !== 2) continue;
      const channels = codes.slice(i + 2, i + 5);
      if (channels.length === 3 && channels.every(n => n <= 255)) {
        if (code === 38) color = rgb(channels);
        // Pi pads message panels to the terminal edge. Carry the panel color
        // across the reader, while leaving inline highlights as ordinary text.
        else if (!spans.length) background = rgb(channels);
      }
      i += 4;
    }
  }
  add(source.slice(start));
  while (spans.length) {
    const last = spans.at(-1);
    last[0] = last[0].trimEnd();
    if (last[0]) break;
    spans.pop();
  }
  return { spans, background };
}
