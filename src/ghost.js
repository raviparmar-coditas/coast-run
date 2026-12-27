// Records a run ten times a second and plays it back as a see-through rider.
import { clamp, lerp } from './track.js';
const RATE = 10;
// what gets saved, and how finely
const FIELDS = [['s', 100], ['d', 100], ['v', 10], ['psi', 1000], ['lean', 100], ['steer', 100], ['tuck', 100], ['slide', 100], ['slideDir', 1], ['push', 100], ['brake', 100], ['crashed', 100],
  ['h', 100], ['stunt', 1], ['spun', 100]];
const N = FIELDS.length, OLD = 12, wide = g => g.n ?? OLD;       // ghosts from before there was jumping have the first twelve only

export function recorder() {
  const data = [];
  return {
    data,
    add(q) { while (data.length / N <= q.time * RATE) for (const [k, m] of FIELDS) data.push(Math.round(q[k] * m)); },
    done(q) { return { time: q.time, n: N, data }; },
  };
}
export const valid = g => !!g && g.time > 0 && Array.isArray(g.data) && (wide(g) === N || wide(g) === OLD) && g.data.length >= 2 * wide(g) && g.data.length % wide(g) === 0;

export function ghostAt(g, time, out = {}) {
  const W = wide(g), last = g.data.length / W - 1, f = clamp(time * RATE, 0, last), i = Math.min(last - 1, Math.floor(f)), t = f - i;
  FIELDS.forEach(([k, m], j) => {
    if (j >= W) { out[k] = 0; return; }
    const a = g.data[i * W + j], b = g.data[(i + 1) * W + j];
    out[k] = (k === 'slideDir' || k === 'crashed' || k === 'stunt' || (k === 'spun' && b < a) ? a : lerp(a, b, t)) / m;
  });
  return out;
}
// when the ghost was at this point of the road
export function ghostTime(g, s) {
  const W = wide(g); let lo = 0, hi = g.data.length / W - 1; const at = i => g.data[i * W] / FIELDS[0][1];
  if (s >= at(hi)) return g.time;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at(m) <= s) lo = m; else hi = m; }
  return (lo + clamp((s - at(lo)) / Math.max(.01, at(hi) - at(lo)), 0, 1)) / RATE;
}
