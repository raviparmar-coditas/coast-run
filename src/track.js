// The road and the land around it. Pure maths, no Three.js, so it can be tested in node.
//
// Everything is addressed as (s, d): s = metres along the road, d = metres to the
// RIGHT of the centre line (negative = left, the sea side). World axes: +Y up,
// +Z is "forward" at heading 0, so left is +X.

import { COURSES, AFTER_FINISH, courseId } from './courses.js';

export const LANE = 3.6;        // lane width; the painted edge line sits here
export const ASPHALT = 4.6;     // half-width of the tarmac
export const RAIL = 5.9;        // guardrail, left side
export const BANK = 6.5;        // where the hillside starts, right side
const DS = 2;

export function mulberry(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));

function hash(ix, iz) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  let fx = x - ix, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
  return lerp(lerp(hash(ix, iz), hash(ix + 1, iz), fx),
    lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), fx), fz) * 2 - 1;
}
export const fbm = (x, z) => noise(x, z) * .55 + noise(x * 2.1 + 9, z * 2.1) * .28 + noise(x * 4.3, z * 4.3 + 5) * .17;

function blur(a, r) {            // moving average, clamped at the ends
  const n = a.length, sum = new Float64Array(n + 1), out = new Float64Array(n);
  for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + a[i];
  for (let i = 0; i < n; i++) {
    const w = Math.min(r, i, n - 1 - i);
    out[i] = (sum[i + w + 1] - sum[i - w]) / (2 * w + 1);
  }
  return out;
}

export function buildTrack(name) {
  const id = courseId(name), { segments: SEGMENTS, lift: above } = COURSES[id];
  let curv = [], grade = [], bends = [], at = 0;
  for (const [len, radius, g] of SEGMENTS) {
    if (radius) bends.push({ start: at, end: at + len, radius: Math.abs(radius), dir: Math.sign(radius) });
    for (let i = 0; i < len / DS; i++) { curv.push(radius ? 1 / radius : 0); grade.push(g); }
    at += Math.ceil(len / DS) * DS;
  }
  curv = blur(blur(curv, 5), 5);
  grade = blur(blur(grade, 12), 12);
  const n = curv.length;
  const x = new Float64Array(n), y = new Float64Array(n), z = new Float64Array(n), h = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    h[i] = h[i - 1] - curv[i - 1] * DS;          // right-hand bends turn the heading negative
    const m = (h[i] + h[i - 1]) / 2;
    x[i] = x[i - 1] + Math.sin(m) * DS;
    z[i] = z[i - 1] + Math.cos(m) * DS;
    y[i] = y[i - 1] - grade[i - 1] * DS;
  }
  const lift = above - y[n - 1];                 // how high above the sea the road ends
  for (let i = 0; i < n; i++) y[i] += lift;

  // Near the tarmac, "sideways" is square to the road. Further out it swings round
  // to a heavily smoothed heading, so the ground on the inside of a tight bend
  // does not fold over itself (which is how a tree ends up in your lane).
  const hs = blur(blur(h, 110), 70);
  const length = (n - 1) * DS;
  const finish = SEGMENTS.slice(0, -AFTER_FINISH).reduce((a, q) => a + q[0], 0) - 40;

  const sample = (arr, s) => {
    const f = clamp(s / DS, 0, n - 1.001), i = Math.floor(f);
    return lerp(arr[i], arr[i + 1], f - i);
  };
  const heading = s => sample(h, s);
  const curvature = s => sample(curv, s);        // + = bends right
  const gradeAt = s => sample(grade, s);
  const roadY = s => sample(y, s);

  const D0 = 8, D1 = 24;
  function plan(s, d) {                          // world x,z of (s,d)
    const a = heading(s), e = Math.abs(d), sg = Math.sign(d);
    let far = 0;                                 // metres walked along the smoothed direction
    if (e > D0) {
      const w = D1 - D0, t = Math.min(1, (e - D0) / w);
      far = w * (t * t * t - t * t * t * t / 2) + Math.max(0, e - D1);
    }
    const near = (e - far) * sg, b = far ? sample(hs, s) : 0;
    far *= sg;
    return [sample(x, s) - Math.cos(a) * near - Math.cos(b) * far,
      sample(z, s) + Math.sin(a) * near + Math.sin(b) * far];
  }

  // true distance from any world point to the nearest bit of centre line
  function clearance(px, pz, s) {
    let best = 1e9;
    const i0 = Math.max(0, Math.floor((s - 260) / DS)), i1 = Math.min(n - 1, Math.ceil((s + 260) / DS));
    for (let i = i0; i <= i1; i++) best = Math.min(best, (x[i] - px) ** 2 + (z[i] - pz) ** 2);
    return Math.sqrt(best);
  }

  function landY(s, d) {                         // ground height, road bed included
    const y0 = roadY(s), a = Math.abs(d);
    if (a <= ASPHALT) return y0 - .12;
    const [wx, wz] = plan(s, d);
    if (id === 'neon') return y0 - .05 - Math.max(0, a - 70) * .35;                    // pavements and building plots
    if (id === 'pass') return passY(s, d, y0, a, wx, wz);
    if (d < 0) {                                 // sea side: verge, then the cliff
      const t = Math.max(0, a - 8);
      const verge = y0 - .04 - .05 * (a - ASPHALT) + .06 * noise(wx, wz);
      const rough = fbm(wx * .035, wz * .035) * 13 * smooth(0, 30, t);
      return Math.max(-9, verge - t * .92 - 2.5 * smooth(0, 6, t) + rough);
    }
    const t = Math.max(0, a - BANK);             // hill side: a cut bank, then the slope
    const bank = 2.2 + 6.5 * smooth(-.35, .6, noise(s * .017, 3.1));
    const craggy = fbm(wx * .16, wz * .16) * 1.7 * smooth(.6, 4, t);
    return y0 - .06 + .05 * noise(wx, wz) + bank * smooth(0, 5, t) + craggy
      + Math.max(0, t - 3) * .5 + fbm(wx * .02, wz * .02) * 16 * smooth(5, 50, t);
  }
  function passY(s, d, y0, a, wx, wz) {
    if (d < 0) {                                 // a drop into the mist, in broken steps
      const t = Math.max(0, a - 8.5), step = noise(wx * .05, wz * .05);
      return y0 - .04 - .05 * (a - ASPHALT) + .06 * noise(wx, wz) - t * (1.15 + .35 * step) - 4 * smooth(0, 9, t) + fbm(wx * .03, wz * .03) * 15 * smooth(4, 40, t);
    }
    const t = Math.max(0, a - BANK);             // rock wall, a ledge for the trees, then up again
    return y0 - .06 + .05 * noise(wx, wz) + (3.2 + 5 * smooth(-.3, .6, noise(s * .021, 8.4))) * smooth(0, 4, t) + fbm(wx * .14, wz * .14) * 2 * smooth(.6, 4, t)
      + Math.max(0, t - 9) * .85 + fbm(wx * .018, wz * .018) * 22 * smooth(8, 60, t);
  }
  const point = (s, d) => { const [px, pz] = plan(s, d); return [px, landY(s, d), pz]; };

  return { id, DS, n, length, finish, start: 24, bends, heading, curvature, grade: gradeAt, roadY, plan, landY, point, clearance };
}

// Where every solid thing goes. Placement is in (s, d), and nothing here may ever
// land on the tarmac: test/game.test.mjs checks it.
export function placeProps(track, seed = 7) {
  const r = mulberry(seed), range = (a, b) => a + r() * (b - a), item = (s, d, scale, extra) => ({ s, d, scale, yaw: r() * Math.PI * 2, ...extra });
  const out = { oaks: [], rocks: [], grass: [], poles: [], signs: [], posts: [] };
  ({ coast: coastProps, neon: neonProps, pass: passProps })[track.id](track, out, r, range, item);
  for (const b of track.bends) {
    if (b.start > track.finish) continue;
    if (b.radius <= 60) {
      out.signs.push({ s: b.start - 62, d: 6.1, type: b.dir > 0 ? 'right' : 'left' });
      out.signs.push({ s: b.start - 40, d: 6.1, type: 'speed' });
      for (let k = 0; k < 4; k++) {
        const s = b.start + 8 + k * (b.end - b.start - 16) / 3;
        out.signs.push({ s, d: b.dir > 0 ? -6.5 : 6.2, type: b.dir > 0 ? 'chevR' : 'chevL' });
      }
    }
  }
  // Belt and braces: measure in the real world, not just in (s, d).
  const clear = (p, gap) => track.clearance(...track.plan(p.s, p.d), p.s) > ASPHALT + gap;
  out.oaks = out.oaks.filter(p => clear(p, 5));
  out.rocks = out.rocks.filter(p => clear(p, 1.2 + p.scale));
  return out;
}

function coastProps(track, out, r, range, item) {
  for (let s = 6; s < track.length - 6; s += 11) {
    if (r() < .62) out.oaks.push(item(s + range(-5, 5), range(15, 75), range(.75, 1.35), { kind: r() < .5 ? 0 : 1 }));
    if (r() < .30) out.oaks.push(item(s + range(-5, 5), range(75, 170), range(1, 1.6), { kind: r() < .5 ? 0 : 1 }));
    if (r() < .13) out.oaks.push(item(s + range(-5, 5), -range(14, 34), range(.6, .95), { kind: r() < .5 ? 0 : 1 }));
  }
  for (let s = 2; s < track.length - 6; s += 3.2) {
    if (r() < .55) out.rocks.push(item(s, range(8.2, 13), range(.5, 2.0), { kind: r() < .5 ? 0 : 1 }));
    if (r() < .25) out.rocks.push(item(s, range(13, 60), range(.8, 3.2), { kind: r() < .5 ? 0 : 1 }));
    if (r() < .22) out.rocks.push(item(s, -range(9, 30), range(.5, 2.2), { kind: r() < .5 ? 0 : 1 }));
  }
  for (let s = 0; s < track.length - 4; s += .24) {
    const u = r();
    const d = u < .34 ? -range(5.1, 8.5) : u < .5 ? -range(8.5, 26) : u < .78 ? range(5.3, 8.5) : range(8.5, 40);
    out.grass.push(item(s, d, range(.6, 1.35)));
  }
  for (let s = 10; s < track.length - 10; s += 44) out.poles.push({ s, d: 9.4, scale: 1, yaw: 0 });
  for (let s = 0; s < track.length - 4; s += 4) out.posts.push({ s, d: -RAIL - .12, scale: 1, yaw: 0 });
}

// A tower may not reach the road from either side of a bend, so every corner of it is measured.
function fits(track, b, gap) {
  const [x, z] = track.plan(b.s, b.d), h = track.heading(b.s) + (b.turn ?? 0), w = b.wide / 2, l = b.deep / 2;
  for (let u = -1; u <= 1; u += .5) for (let v = -1; v <= 1; v += .5)
    if (track.clearance(x + Math.cos(h) * u * w + Math.sin(h) * v * l, z - Math.sin(h) * u * w + Math.cos(h) * v * l, b.s) < BANK + gap) return false;
  return true;
}
function neonProps(track, out, r, range, item) {
  Object.assign(out, { towers: [], lamps: [], stalls: [], vending: [], gates: [] });
  for (const side of [-1, 1]) {
    for (let s = 4; s < track.length - 10;) {            // the street front
      const deep = range(13, 26), wide = range(12, 20), high = range(9, 34) * (r() < .22 ? 1.9 : 1);
      if (!(side < 0 && r() < .16)) { const b = { s: s + deep / 2, d: side * (range(11.4, 13) + wide / 2), wide, deep, high, look: Math.floor(r() * 5), seed: r(), sign: r() < .62 }; if (fits(track, b, 1.6)) out.towers.push(b); }
      s += deep + (r() < .2 ? range(5, 9) : range(.4, 1.6));
    }
    for (let s = 10; s < track.length - 20; s += range(26, 44)) {   // taller ones behind
      const deep = range(18, 30), wide = range(18, 30), b = { s, d: side * range(44, 95), wide, deep, high: range(38, 105), look: Math.floor(r() * 5), seed: r(), sign: false, back: true }; if (fits(track, b, 14)) out.towers.push(b);
    }
  }
  for (let s = 14, k = 0; s < track.length - 10; s += LAMP_GAP, k++) out.lamps.push({ s, d: k % 2 ? 7.6 : -7.0, scale: 1, yaw: 0, flip: k % 2 === 1 });
  for (let s = 60; s < track.length - 20; s += range(45, 90)) out.stalls.push(item(s, 9.4, 1, { yaw: 0 }));
  for (let s = 30; s < track.length - 20; s += range(24, 60)) out.vending.push(item(s, 9.9, 1, { yaw: 0, kind: Math.floor(r() * 3) }));
  for (let s = 0; s < track.length - 4; s += 4) out.posts.push({ s, d: -RAIL - .12, scale: 1, yaw: 0 });
  for (let s = 215; s < track.finish; s += 330) out.gates.push({ s });
  out.stalls = out.stalls.filter(p => track.clearance(...track.plan(p.s, p.d), p.s) > 8.6);
  out.vending = out.vending.filter(p => track.clearance(...track.plan(p.s, p.d), p.s) > 8.6 && !out.stalls.some(q => Math.abs(q.s - p.s) < 5));
}
export const LAMP_GAP = 26;

function passProps(track, out, r, range, item) {
  Object.assign(out, { pines: [], lanterns: [], gates: [], stones: [] });
  for (let s = 4; s < track.length - 6; s += 5) {
    if (r() < .75) out.pines.push(item(s + range(-2, 2), range(13, 34), range(.7, 1.25), { kind: r() < .5 ? 0 : 1 }));
    if (r() < .6) out.pines.push(item(s + range(-2, 2), range(34, 110), range(1, 1.7), { kind: r() < .5 ? 0 : 1 }));
    if (r() < .5) out.pines.push(item(s + range(-2, 2), -range(11, 45), range(.7, 1.4), { kind: r() < .5 ? 0 : 1 }));
    if (r() < .09) out.oaks.push(item(s, r() < .6 ? range(12.5, 16) : -range(12, 16), range(.7, 1), { kind: r() < .5 ? 0 : 1 }));       // cherry trees
  }
  for (let s = 2; s < track.length - 6; s += 3) {
    if (r() < .55) out.rocks.push(item(s, range(8, 13), range(.6, 2.3), { kind: r() < .5 ? 0 : 1 }));
    if (r() < .3) out.rocks.push(item(s, -range(9, 26), range(.6, 2.6), { kind: r() < .5 ? 0 : 1 }));
  }
  for (let s = 0; s < track.length - 4; s += .34) { const u = r(), d = u < .4 ? -range(5.2, 9) : u < .75 ? range(5.3, 8) : range(8, 30); out.grass.push(item(s, d, range(.5, 1.1))); }
  for (let s = 0; s < track.length - 4; s += 4) out.posts.push({ s, d: -RAIL - .12, scale: 1, yaw: 0 });
  for (let s = 26; s < track.length - 10; s += 34) out.lanterns.push({ s, d: 6.75, scale: 1, yaw: 0 });
  for (const s of [70, 78, 86, 545, 1000, 1008, 1016, 1024, 1500, 2000, 2010]) out.gates.push({ s });
}
