import test from "node:test";
import assert from "node:assert/strict";
import { parseLine } from "../pi/lines.js";

test("message background, truecolor, emphasis, whitespace and Unicode survive", () => {
  const line = "\x1b]133;A\x07\x1b[48;2;1;20;255m  \x1b[1;38;2;87;100;128m桜 🌅\x1b[0m  ";
  assert.deepEqual(parseLine(line), {
    spans: [["  ", null, false], ["桜 🌅", "#576480", true]],
    background: "#0114ff",
  });
});

test("links keep their label, while image bytes and controls are discarded", () => {
  const line = "\x1b]8;;https://example.org\x1b\\label\x1b]8;;\x1b\\\x1b_Gdata;bytes\x1b\\\x07\x1b[2K";
  assert.deepEqual(parseLine(line).spans, [["label", null, false]]);
  assert.deepEqual(parseLine("\x1b[48;2;16;16;16m     ").spans, []);
});
