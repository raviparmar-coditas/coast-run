// Real time between frames. next(now) gives { real, dt } in seconds: real as it was, dt never more than .05, so a
// hiccup slows the game down instead of making it jump. After a slow load the first frame can be dated before 'start'.
export function timer(start) {
  let last = start;
  return now => { const real = Math.max(0, now - last) / 1000; last = now; return { real, dt: Math.min(.05, real) }; };
}
// Slow motion. hit(secs, pace): run at that pace for a moment, then ease back. next(real): how fast time runs now, 0..1.
export function tempo() {
  let left = 0, long = 1, low = 1;
  return {
    hit(secs, pace) { if (secs >= left) { left = long = secs; low = pace; } },
    next(real) { if (left <= 0) return 1; const k = left / long; left = Math.max(0, left - real); return k > .4 ? low : low + (1 - low) * (1 - k / .4); },
  };
}
