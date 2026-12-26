// The real hills round a real road: heights from a survey, cut away where the road goes through. Pure maths, no Three.js.
import { lerp, smooth, fbm, mulberry, ASPHALT } from './track.js';

// The file holds two grids, near then far. Each height is stored as the change from the one before: low bytes first, then high bytes.
// After them comes the plant cover, one byte every 8 m: 0 is bare, 255 is thick bush.
export function unpack(bytes, { near, far }) {
  let at = 0; const grid = ({ w, h }, scale) => {
    const n = w * h, out = new Float32Array(n);
    for (let i = 0; i < n; i++) { const v = (bytes[at + i] | bytes[at + n + i] << 8) << 16 >> 16; out[i] = v + (i % w ? out[i - 1] : i ? out[i - w] : 0); }
    at += 2 * n; for (let i = 0; i < n; i++) out[i] /= scale; return out;
  };
  const out = { near: { ...near, y: grid(near, 10) }, far: { ...far, y: grid(far, 2) } }, w = near.w / 2, h = near.h / 2, cover = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) cover[i] = bytes[at + i] + (i % w ? cover[i - 1] : 0) & 255;
  return { ...out, cover: { x0: near.x0 + 2, z0: near.z0 + 2, w, h, step: near.step * 2, y: cover } };
}

export function sampler({ x0, z0, w, h, step, y }) {
  return (x, z) => {
    const u = Math.min(w - 1.001, Math.max(0, (x - x0) / step)), v = Math.min(h - 1.001, Math.max(0, (z - z0) / step)), i = Math.floor(u), j = Math.floor(v), k = j * w + i, a = u - i, b = v - j;
    return lerp(lerp(y[k], y[k + 1], a), lerp(y[k + w], y[k + w + 1], a), b);
  };
}

const EDGE = 7, REACH = 60;        // the road bed is this wide each side; beyond REACH the hills are untouched
export function makeLand(track, { near, far, cover }) {
  const close = sampler(near), wide = sampler(far), inside = (x, z) => Math.min(x - near.x0, z - near.z0, near.x0 + (near.w - 1) * near.step - x, near.z0 + (near.h - 1) * near.step - z);
  const real = (x, z) => { const m = inside(x, z); return m >= 80 ? close(x, z) : m <= 0 ? wide(x, z) : lerp(wide(x, z), close(x, z), m / 80); };
  function bed(s, a) { const y = track.roadY(s); return a <= ASPHALT ? y - .12 : y - .04 - .05 * (a - ASPHALT); }
  function ground(x, z) {
    const p = track.nearest(x, z), r = real(x, z); if (!p || p.a >= REACH) return r;
    if (p.a <= EDGE) return bed(p.s, p.a);
    // The land may fall away from the road no steeper than fill, and rise no steeper than cut. Every piece of road nearby has its say.
    const rough = fbm(x * .11, z * .11), cut = 1.7 + .9 * rough, fill = .85 + .25 * rough; let lo = -1e9, hi = 1e9;
    track.around(x, z, (y, a) => { lo = Math.max(lo, y - .16 - Math.max(0, a - EDGE) * fill); hi = Math.min(hi, y - .16 + Math.max(0, a - EDGE) * cut); });
    const out = Math.min(hi, Math.max(lo, r + rough * 1.1 * smooth(8, 16, p.a))), wall = track.edge(p.s, p.d) === 'bank' ? 1.5 + .7 * rough : -9, own = bed(p.s, p.a);
    return lerp(lerp(own, Math.max(out, own + wall), smooth(EDGE, 9, p.a)), r, smooth(REACH * .6, REACH, p.a));
  }
  const bush = sampler(cover);
  return { real, ground, near, far, bush: (x, z) => inside(x, z) > 0 ? bush(x, z) / 255 : 0 };
}

// Where bushes and trees stand: { x, y, z, s, d, a, r, kind, yaw, tone }. a: metres from the road. r: size. kind: 0 grey sage, 1 green laurel, 2 low brown buckwheat, 3 oak.
export function plants(track, land, thin = 1, seed = 11) {
  const rnd = mulberry(seed), out = [], step = 2.7, box = [1e9, 1e9, -1e9, -1e9];
  for (let s = 0; s < track.length; s += 8) { const [x, z] = track.plan(s, 0); box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], z); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], z); }
  for (let gz = box[1] - 60; gz < box[3] + 60; gz += step) for (let gx = box[0] - 60; gx < box[2] + 60; gx += step) {
    const x = gx + rnd() * step, z = gz + rnd() * step, u = rnd(), v = rnd(), w = rnd(), yaw = rnd() * 6.283, tone = rnd(); if (u > thin) continue;
    const green = land.bush(x, z), patch = fbm(x * .045, z * .045), likely = .26 + .60 * green + .35 * patch; if (v > likely) continue;
    const p = track.nearest(x, z); if (!p || p.a < 8.4 || p.a > 62) continue;
    const far = smooth(20, 50, p.a); if (v > likely - .25 * far) continue;
    const kind = w < .012 && green > .45 && p.a > 14 ? 3 : w < .40 + .35 * patch ? 1 : w < .84 ? 0 : 2;
    const r = kind === 3 ? .8 + .5 * tone : (kind === 1 ? 1.05 : kind === 0 ? .85 : .55) * (.65 + .8 * rnd()) * (1 + .45 * far) * Math.min(1, .45 + (p.a - 8) * .12);
    if (p.a < 7.2 + r * 1.25 || (kind === 3 && p.a < 14)) continue;
    out.push({ x, y: land.ground(x, z), z, s: p.s, d: p.d, a: p.a, r, kind, yaw, tone });
  }
  // Further off: bigger clumps, further apart, up to 260 m away
  const pts = []; for (let s = 0; s < track.length; s += 24) pts.push(track.plan(s, 0)); const wide = 6.4;
  for (let gz = box[1] - 260; gz < box[3] + 260; gz += wide) for (let gx = box[0] - 260; gx < box[2] + 260; gx += wide) {
    const x = gx + rnd() * wide, z = gz + rnd() * wide, u = rnd(), v = rnd(), w = rnd(), tone = rnd(), green = land.bush(x, z); if (u > thin || v > .10 + .85 * green) continue;
    let a = 1e9; for (const [px, pz] of pts) a = Math.min(a, (px - x) ** 2 + (pz - z) ** 2); a = Math.sqrt(a); if (a < 62 || a > 260 || (a > 190 && v > .6 * green)) continue;
    out.push({ x, y: land.ground(x, z), z, s: 0, d: 0, a, r: (1.5 + 1.5 * tone) * (.8 + .4 * w), kind: w < .55 ? 1 : 0, yaw: u * 6.283 / thin, tone: v });
  }
  return out;
}
