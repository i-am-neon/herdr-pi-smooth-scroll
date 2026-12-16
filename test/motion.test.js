import test from "node:test";
import assert from "node:assert/strict";
import { motion } from "../pi/motion.js";
import { attach } from "../pi/viewport.js";

function ticker() {
  let now = 0, pending;
  return {
    now: () => now,
    schedule(fn) {
      assert.equal(pending, undefined, "one frame at a time");
      pending = fn;
      return fn;
    },
    cancel(fn) {
      assert.equal(fn, pending);
      pending = undefined;
    },
    tick(ms = 16) {
      now += ms;
      const fn = pending;
      pending = undefined;
      fn?.();
    },
    get idle() { return !pending; },
  };
}

test("a page moves immediately, eases to rest and never overshoots", () => {
  const clock = ticker(), steps = [];
  const animator = motion(n => { steps.push(n); return true; }, clock);
  animator.push(36, 168);
  assert.deepEqual(steps, [1]);
  for (let i = 0; i < 12; i++) clock.tick();
  assert.ok(steps.length >= 8 && steps[1] > steps.at(-1));
  assert.ok(steps.every(n => n > 0));
  assert.equal(steps.reduce((a, b) => a + b), 36);
  assert.ok(clock.idle);
});

test("mixed wheel and page bursts conserve distance across frame stalls", () => {
  for (const direction of [-1, 1]) {
    const clock = ticker();
    let delivered = 0, requested = 0;
    const animator = motion(n => {
      delivered += n;
      assert.equal(Math.sign(n), direction);
      assert.ok(Math.abs(delivered) <= Math.abs(requested));
      return true;
    }, clock);
    for (let i = 0; i < 600; i++) {
      const amount = direction * (1 + i % 5);
      requested += amount;
      animator.push(amount, i % 7 ? 96 : 168);
      if (i % 3 === 0) clock.tick(i % 31 === 0 ? 250 : i % 21);
    }
    clock.tick(1000);
    assert.equal(delivered, requested);
    assert.ok(clock.idle);
  }
});

test("opposite intent discards the old tail, and stop cancels the new one", () => {
  const clock = ticker(), steps = [];
  const animator = motion(n => { steps.push(n); return true; }, clock);
  animator.push(-20, 96);
  animator.push(10, 96);
  assert.deepEqual(steps, [-1, 1]);
  animator.stop();
  clock.tick(200);
  assert.deepEqual(steps, [-1, 1]);
  assert.ok(clock.idle);
});

function harness() {
  const clock = ticker();
  const view = {
    scrollTop: 50, viewportHeight: 20,
    get isFollowingEnd() { return this.scrollTop === 100; },
    scrollBy(lines) {
      const dest = this.scrollTop + lines;
      this.scrollTop = Math.max(0, Math.min(dest, 100));
      return dest - this.scrollTop;
    },
  };
  const tui = {
    mode: "fullscreen", terminal: { columns: 80 },
    hasOverlay: () => false, getPrimaryScrollView: () => view,
    handleViewportInput(key) {
      if (key === "next") this.scrollBy(18);
      if (key === "wheel") this.routeWheel({}, -9);
    },
    routeWheel(event, delta) {
      if (event.error) throw new Error("renderer error");
      if (!event.consumed) return view.scrollBy(delta);
    },
    scrollBy(lines) { view.scrollBy(lines); },
  };
  const original = { ...tui };
  const control = attach(tui, clock);
  return { tui, original, view, clock, control };
}

test("nested views, overlays and active selections keep their own input", () => {
  const { tui, view, clock } = harness();
  const scroll = view.scrollBy;
  tui.routeWheel({ consumed: true }, 8);
  assert.equal(view.scrollTop, 50);
  assert.throws(() => tui.routeWheel({ error: true }, 9), /renderer error/);
  assert.equal(view.scrollBy, scroll);
  tui.selectionPressActive = true;
  tui.routeWheel({}, 4);
  tui.selectionPressActive = false;
  tui.hasOverlay = () => true;
  tui.scrollBy(12);
  assert.equal(view.scrollTop, 66);
  assert.ok(clock.idle);
});

test("typing, external jumps, resizing, and closing the session stop pending frames", () => {
  for (const interrupt of ["type", "jump", "resize", "close", "overlay", "off"]) {
    const { tui, view, clock, control } = harness();
    tui.handleViewportInput("next");
    assert.equal(view.scrollTop, 51);
    if (interrupt === "type") tui.handleViewportInput("a");
    if (interrupt === "jump") view.scrollTop = 10;
    if (interrupt === "resize") tui.terminal.columns++;
    if (interrupt === "overlay") tui.hasOverlay = () => true;
    if (interrupt === "close") control.dispose();
    if (interrupt === "off") control.setEnabled(false);
    clock.tick(200);
    assert.equal(view.scrollTop, interrupt === "jump" ? 10 : 51);
    assert.ok(clock.idle);
  }
});

test("the end follows output again and does not accumulate momentum", () => {
  const { tui, view, clock } = harness();
  view.scrollTop = 98;
  tui.handleViewportInput("next");
  clock.tick();
  assert.ok(view.isFollowingEnd && clock.idle);
  tui.handleViewportInput("wheel");
  assert.equal(view.scrollTop, 99);
  clock.tick(200);
  assert.equal(view.scrollTop, 91);
});

test("disable and teardown preserve Pi's behavior, including later extensions", () => {
  const { tui, original, view, clock, control } = harness();
  control.setEnabled(false);
  tui.handleViewportInput("wheel");
  assert.equal(view.scrollTop, 41);
  assert.ok(clock.idle);
  const later = () => 42;
  tui.routeWheel = later;
  control.dispose();
  assert.equal(tui.routeWheel, later);
  assert.equal(tui.scrollBy, original.scrollBy);
  assert.equal(tui.handleViewportInput, original.handleViewportInput);
  assert.equal(attach({ mode: "regular" }), undefined);
  assert.equal(attach({ mode: "fullscreen" }), undefined);
});
