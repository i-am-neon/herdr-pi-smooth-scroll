import { motion } from "./motion.js";

// Pi 1.10 routes mouse events to overlays and nested scroll views first.
// Only defer the distance that actually reaches the primary transcript.
export function attach(tui, clock) {
  const methods = ["handleViewportInput", "routeWheel", "getPrimaryScrollView", "scrollBy"];
  if (tui.mode !== "fullscreen" || !methods.every(key => typeof tui[key] === "function")) return;

  let view, top, width, height, active = true, enabled = true, sequence = 0;
  const restores = [];
  const primary = () => tui.getPrimaryScrollView();
  function valid() {
    return active && enabled && view && view === primary() && top === view.scrollTop &&
      width === tui.terminal.columns && height === view.viewportHeight &&
      !tui.hasOverlay() && !tui.selectionPressActive && !tui.scrollbarDrag;
  }
  const animation = motion(lines => {
    if (!valid()) return false;
    const remainder = view.scrollBy(lines);
    top = view.scrollTop;
    return remainder === 0 && !(lines < 0 ? top === 0 : view.isFollowingEnd);
  }, clock);

  function ease(target, lines, duration) {
    if (!valid()) animation.stop();
    view = target;
    top = view.scrollTop;
    width = tui.terminal.columns;
    height = view.viewportHeight;
    sequence++;
    animation.push(lines, duration);
    return 0;
  }

  function wrap(key, factory) {
    const own = Object.hasOwn(tui, key);
    const original = tui[key];
    const wrapped = factory(original);
    tui[key] = wrapped;
    restores.push(() => {
      if (tui[key] !== wrapped) return;
      if (own) tui[key] = original;
      else delete tui[key];
    });
  }

  wrap("handleViewportInput", original => function (data) {
    // Don't let a pending tail move the viewport under a click, search or jump.
    const before = sequence;
    const result = original.call(this, data);
    // Pi has already resolved modifiers, remapped keys and nested views.
    // Ignore unpressed mouse motion and Kitty key releases.
    if (sequence === before && !/^\x1b\[<35;/.test(data) && !/:3[~u]$/.test(data)) animation.stop();
    return result;
  });
  const canEase = () => active && enabled && !tui.hasOverlay() &&
    !tui.selectionPressActive && !tui.scrollbarDrag && !tui.activeSearch;
  wrap("routeWheel", original => function (event, delta) {
    const target = primary();
    if (!canEase() || !target?.viewportHeight || typeof target.scrollBy !== "function")
      return original.call(this, event, delta);
    const scroll = target.scrollBy;
    const own = Object.hasOwn(target, "scrollBy");
    // Restore before the leading step, which itself calls scrollBy.
    function restore() {
      if (own) target.scrollBy = scroll;
      else delete target.scrollBy;
    }
    target.scrollBy = lines => {
      restore();
      return ease(target, lines, 96);
    };
    try {
      return original.call(this, event, delta);
    } finally {
      restore();
    }
  });
  wrap("scrollBy", original => function (lines) {
    const target = primary();
    if (canEase() && target?.viewportHeight && Math.abs(lines) > 1)
      return ease(target, lines, 168);
    animation.stop();
    return original.call(this, lines);
  });
  return {
    setEnabled(value) {
      animation.stop();
      enabled = value;
    },
    dispose() {
      active = false;
      animation.stop();
      for (const restore of restores) restore();
    },
  };
}
