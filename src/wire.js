// A rider as a short list of whole numbers, for sending many times a second, and where a rider will be a moment later.
import { clamp, RAIL, BANK } from './track.js';
import { J } from './air.js';

// name, how finely, smallest, largest
const FIELDS = [['s', 100, 0, 1e5], ['d', 100, -8, 8], ['v', 100, 0, 70], ['psi', 1000, -2, 2], ['lean', 100, -2, 2], ['steer', 100, -1, 1], ['tuck', 50, 0, 1], ['slide', 50, 0, 1], ['slideDir', 1, -1, 1],
  ['push', 50, 0, 1], ['brake', 50, 0, 1], ['crashed', 50, 0, 3], ['load', 50, 0, 1], ['kick', 50, 0, 1], ['kickSide', 1, -1, 1], ['kickAim', 50, -13, 13], ['balance', 100, 0, 1], ['jolt', 50, 0, 1], ['joltSide', 1, -1, 1],
  ['shove', 100, -9, 9], ['nitro', 50, 0, 3], ['mercy', 10, 0, 4], ['form', 1, 0, 3], ['open', 10, 0, 2], ['swing', 50, 0, 1.2], ['h', 100, 0, 8], ['vh', 50, -20, 20], ['stunt', 1, -4, 4], ['spun', 50, 0, 1], ['finished', 1, 0, 1]];

export const pack = q => FIELDS.map(([k, m, lo, hi]) => Math.round(clamp(+q[k], lo, hi) * m));
// Fills out and returns it, or returns null and leaves out alone if the list is not a rider.
export function unpack(list, out = {}) {
  if (!Array.isArray(list) || list.length !== FIELDS.length) return null;
  if (!FIELDS.every(([, m, lo, hi], i) => Number.isFinite(list[i]) && list[i] >= lo * m && list[i] <= hi * m)) return null;
  FIELDS.forEach(([k, m], i) => { out[k] = list[i] / m; }); out.finished = !!out.finished; return out;
}

// In the air you fall; on the road, a roof or a ramp you stay at the height you are.
const up = (q, t) => q.h > 0 && q.vh ? { h: Math.max(0, q.h + q.vh * t - J.g * t * t / 2) } : {};
export const REACH = .4;                               // never guess further than this many seconds
// Where a rider in state q is, secs later (or earlier, if below zero).
export function ahead(q, secs, track) {
  const t = clamp(secs, -REACH, REACH);
  if (q.crashed > 0) { const slide = clamp(t, 0, q.v / 13); return { s: q.s + q.v * slide - 6.5 * slide * slide, d: q.d, ...up(q, t) }; }
  const go = q.v * Math.cos(q.psi) / Math.max(.3, 1 - track.curvature(q.s) * q.d);
  return { s: Math.max(0, q.s + go * t), d: clamp(q.d + q.v * Math.sin(q.psi) * t + q.shove * (1 - Math.exp(-4 * t)) / 4, -RAIL + .45, BANK - .3), ...up(q, t) };
}
