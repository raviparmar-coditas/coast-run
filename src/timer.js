// Real time between frames. next(now) gives { real, dt } in seconds: real as it was, dt never more than .05, so a
// hiccup slows the game down instead of making it jump. After a slow load the first frame can be dated before 'start'.
export function timer(start) {
  let last = start;
  return now => { const real = Math.max(0, now - last) / 1000; last = now; return { real, dt: Math.min(.05, real) }; };
}
