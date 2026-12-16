// Each input has a finite lifetime. Combining their eased positions avoids
// restarting an animation on every packet of a continuous trackpad gesture.
export function motion(move, clock = {
  now: () => performance.now(),
  schedule: fn => setTimeout(fn, 16),
  cancel: clearTimeout,
}) {
  let timer, direction, delivered;
  const pulses = [];

  function stop() {
    if (timer !== undefined) clock.cancel(timer);
    timer = undefined;
    pulses.length = 0;
    direction = delivered = 0;
  }

  function frame() {
    timer = undefined;
    const now = clock.now();
    let desired = 0;
    for (const pulse of pulses) {
      const t = Math.min(1, (now - pulse.at) / pulse.duration);
      desired += pulse.distance * t * (2 - t);
    }
    // Keep one immediate row for a new gesture, even for a single tick.
    const step = Math.max(1, Math.round(desired)) - delivered;
    if (step > 0) {
      delivered += step;
      if (!move(direction * step)) return stop();
    }
    for (let i = pulses.length - 1; i >= 0; i--) {
      const p = pulses[i];
      if (now - p.at >= p.duration) {
        delivered -= p.distance;
        pulses.splice(i, 1);
      }
    }
    if (pulses.length) timer = clock.schedule(frame);
    else stop();
  }

  function push(lines, duration) {
    if (!Number.isSafeInteger(lines) || !lines) return;
    const now = clock.now();
    if (Math.sign(lines) !== direction) {
      stop();
      direction = Math.sign(lines);
    }
    pulses.push({ at: now, distance: Math.abs(lines), duration });
    if (timer === undefined) frame();
  }
  stop();
  return { push, stop };
}
