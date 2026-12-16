import { test } from "node:test";
import assert from "node:assert/strict";
import { present } from "../pi/bridge.js";

class Transcript {
  primary = true;
  viewportHeight = 31;
  scrollTop = 0;
  isFollowingEnd = true;
  updateLayout(count, rows) { this.viewportHeight = rows; }
  scrollTo(row) { this.scrollTop = row; this.isFollowingEnd = false; }
  scrollBy(rows) { this.scrollTop += rows; return 0; }
  scrollToStart() { this.scrollTop = 0; }
  scrollToEnd() { this.isFollowingEnd = true; }
}

function fixture() {
  const view = new Transcript();
  const entry = { component: view, minSize: 1, grow: 1, basis: 0 };
  const body = { scrollView: view, scrollContentLines: ["Heading", "Result"] };
  const editor = { lines: ["private draft"] };
  const tui = {
    layoutRoot: { entries: [entry, {}] },
    currentLayout: { root: { children: [body, { children: [editor] }] } },
    hasOverlay() { return false; },
    requestRender() {},
  };
  const sent = [];
  const surface = present(tui, message => sent.push(message));
  const paint = async () => {
    view.updateLayout(body.scrollContentLines.length, 0);
    await Promise.resolve();
  };
  return { view, entry, body, editor, tui, sent, surface, paint };
}

test("native layout keeps the dock mounted and never transmits draft text", async () => {
  const f = fixture();
  await f.paint();
  assert.equal(f.entry.maxSize, 0);
  assert.equal(f.sent[0].height, 1);
  assert.equal(f.sent[0].top, "end");
  assert.equal(f.sent[0].rows.length, 2);
  assert.ok(!JSON.stringify(f.sent).includes("private draft"));
  await f.paint();
  assert.equal(f.sent.length, 1);
});

test("streaming changes replace just the changed suffix and can shrink", async () => {
  const f = fixture();
  await f.paint();
  f.body.scrollContentLines = ["Heading", "Result two", "more"];
  await f.paint();
  assert.equal(f.sent[1].start, 1);
  assert.equal(f.sent[1].rows[0].spans[0][0], "Result two");
  assert.equal(f.sent[1].top, undefined);
  f.body.scrollContentLines = ["Heading"];
  await f.paint();
  assert.deepEqual(f.sent[2].rows, []);
  assert.equal(f.sent[2].start, 1);
});

test("multiline input resizes the dock without repeating the transcript", async () => {
  const f = fixture();
  await f.paint();
  f.editor.lines.push("second line");
  await f.paint();
  assert.equal(f.sent[1].height, 2);
  assert.equal(f.sent[1].start, 2);
  assert.deepEqual(f.sent[1].rows, []);
});

test("keyboard paging and native position updates avoid a feedback loop", async () => {
  const f = fixture();
  f.surface.position(26, 3);
  assert.equal(f.view.scrollTop, 3);
  assert.equal(f.sent.length, 0);
  await f.paint();
  assert.equal(f.view.viewportHeight, 26);
  assert.equal(f.view.scrollBy(-4), 0);
  assert.deepEqual(f.sent.at(-1), { lines: -4 });
  f.view.scrollToEnd();
  assert.deepEqual(f.sent.at(-1), { top: "end" });
});

test("search returns the full terminal until dismissed", async () => {
  const f = fixture();
  await f.paint();
  f.tui.activeSearch = {};
  await f.paint();
  assert.equal(f.entry.grow, 1);
  assert.equal(f.entry.maxSize, undefined);
  assert.deepEqual(f.sent.at(-1), { pause: true });
  f.tui.activeSearch = undefined;
  await f.paint();
  assert.equal(f.entry.maxSize, 0);
  assert.equal(f.sent.at(-1).height, 1);
});

test("disconnect restores the original methods, including pending renders", async () => {
  const f = fixture();
  const paint = f.paint();
  f.surface.close();
  await paint;
  assert.equal(f.sent.length, 0);
  assert.deepEqual(f.entry, { component: f.view, minSize: 1, grow: 1, basis: 0 });
  assert.equal(f.view.updateLayout, Transcript.prototype.updateLayout);
  assert.equal(f.view.scrollBy, Transcript.prototype.scrollBy);
});

test("incompatible renderers keep Pi's original layout", () => {
  const entry = { component: {}, minSize: 1 };
  assert.throws(() => present({ layoutRoot: { entries: [entry] } }, () => {}), /Unsupported/);
  assert.equal(entry.minSize, 1);
});
