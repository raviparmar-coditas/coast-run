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

// The shape of the land beside a seaside road. cliff: how steeply it falls to the sea, after a verge that ends at edge, with a first step down. rough: how broken it is.
// bank: height of the earth wall on the other side, least and extra. crag, hill, wild: how rocky, steep and wavy the slope above it is. beach: 1 is none; less flattens the land near the water.
const SHORE = {
  coast: { edge: 8, cliff: .92, step: 2.5, rough: 13, bank: [2.2, 6.5], crag: 1.7, hill: .5, wild: 16, beach: 1 },
  sunset: { edge: 9.5, cliff: .60, step: 3, rough: 11, bank: [1.2, 3.4], crag: .8, hill: .34, wild: 21, beach: .40 },
  island: { edge: 9, cliff: .50, step: 1.2, rough: 8, bank: [.9, 3.2], crag: .7, hill: .60, wild: 24, beach: .15 },
  cliffs: { edge: 14, cliff: 2.3, step: 5, rough: 9, bank: [.4, 1.5], crag: .35, hill: .24, wild: 15, beach: .11 },
};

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

// Kinds of land beside a road that has places. fall: down to the sea. cliff: straight down to it. rise: a hill. wall: rock, as in a gorge. flat: a jungle floor or a meadow.
const LANDS = { fall: {}, cliff: { edge: 9.5, cliff: 2.3, step: 5, rough: 8, beach: .11 }, rise: {}, wall: {}, flat: {} };
function fallAway(shape, y0, a, wx, wz) {        // verge, then down to the sea
  const t = Math.max(0, a - shape.edge);
  const verge = y0 - .04 - .05 * (a - ASPHALT) + .06 * noise(wx, wz);
  const rough = fbm(wx * .035, wz * .035) * shape.rough * smooth(0, 30, t);
  const fall = verge - t * shape.cliff - shape.step * smooth(0, 6, t) + rough, sand = Math.min(5, y0 - 2.5);
  return Math.max(-9, shape.beach < 1 && fall < sand ? sand - (sand - fall) * shape.beach : fall);
}
function hillside(shape, y0, a, s, wx, wz) {     // a cut bank, then the slope
  const t = Math.max(0, a - BANK);
  const bank = shape.bank[0] + shape.bank[1] * smooth(-.35, .6, noise(s * .017, 3.1));
  const craggy = fbm(wx * .16, wz * .16) * shape.crag * smooth(.6, 4, t);
  return y0 - .06 + .05 * noise(wx, wz) + bank * smooth(0, 5, t) + craggy
    + Math.max(0, t - 3) * shape.hill + fbm(wx * .02, wz * .02) * shape.wild * smooth(5, 50, t);
}

export function buildTrack(name) {
  const id = courseId(name), { segments: SEGMENTS, lift: above, line, places, ramps = [] } = COURSES[id], shape = SHORE[id];
  let curv = [], grade = [], bends = [], at = 0;
  if (line) { curv = Float64Array.from(line.k, v => v / 1e5); grade = Float64Array.from(line.g, v => v / 1e4); bends = bendsOf(curv); }
  else for (const [len, radius, g] of SEGMENTS) {
    if (radius) bends.push({ start: at, end: at + len, radius: Math.abs(radius), dir: Math.sign(radius) });
    for (let i = 0; i < len / DS; i++) { curv.push(radius ? 1 / radius : 0); grade.push(g); }
    at += Math.ceil(len / DS) * DS;
  }
  if (!line) { curv = blur(blur(curv, 5), 5); grade = blur(blur(grade, 12), 12); }
  // sharp: worth a sign and a warning. On a real road only the tightest, and not one straight after the other.
  let last = -999; for (const b of bends) { b.sharp = line ? b.radius < 23.5 && b.start > 120 && b.start - last > 110 : b.radius <= 60; if (b.sharp) last = b.start; }
  const n = curv.length;
  const x = new Float64Array(n), y = new Float64Array(n), z = new Float64Array(n), h = new Float64Array(n);
  if (line) { x[0] = line.x; z[0] = line.z; h[0] = line.heading; }
  for (let i = 1; i < n; i++) {
    h[i] = h[i - 1] - curv[i - 1] * DS;          // right-hand bends turn the heading negative
    const m = (h[i] + h[i - 1]) / 2;
    x[i] = x[i - 1] + Math.sin(m) * DS;
    z[i] = z[i - 1] + Math.cos(m) * DS;
    y[i] = y[i - 1] - grade[i - 1] * DS;
  }
  const lift = line ? line.y : above - y[n - 1]; // how high above the sea the road ends
  for (let i = 0; i < n; i++) y[i] += lift;

  // Near the tarmac, "sideways" is square to the road. Further out it swings round
  // to a heavily smoothed heading, so the ground on the inside of a tight bend
  // does not fold over itself (which is how a tree ends up in your lane).
  const hs = line ? h : blur(blur(h, 110), 70);  // a real road has real land, so there it stays square
  const length = (n - 1) * DS;
  const finish = line ? line.finish : SEGMENTS.slice(0, -AFTER_FINISH).reduce((a, q) => a + q[0], 0) - 40;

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
    if (line) return nearest(px, pz)?.a ?? 1e9;
    let best = 1e9; const far = places ? 1e9 : 260;
    const i0 = Math.max(0, Math.floor((s - far) / DS)), i1 = Math.min(n - 1, Math.ceil((s + far) / DS));
    for (let i = i0; i <= i1; i++) best = Math.min(best, (x[i] - px) ** 2 + (z[i] - pz) ** 2);
    return Math.sqrt(best);
  }

  // Real roads: which piece of road is nearest to a point, and all pieces within 64 m or so of it. The points of the line are kept in 32 m squares.
  const CELL = 32, cells = new Map(), key = (i, j) => i * 65536 + j;
  if (line || places) for (let i = 0; i < n; i++) { const k = key(Math.floor(x[i] / CELL), Math.floor(z[i] / CELL)); (cells.get(k) ?? cells.set(k, []).get(k)).push(i); }
  function around(px, pz, each) {                // each(road height, distance, index)
    const a = Math.floor(px / CELL), b = Math.floor(pz / CELL);
    for (let u = a - 2; u <= a + 2; u++) for (let v = b - 2; v <= b + 2; v++) for (const i of cells.get(key(u, v)) ?? []) each(y[i], Math.hypot(x[i] - px, z[i] - pz), i);
  }
  function nearest(px, pz) {                     // { s, d, a: distance }, or null if there is no road near
    let best = 1e9, at = -1; around(px, pz, (_, a, i) => { if (a < best) { best = a; at = i; } }); if (at < 0) return null;
    const fx = Math.sin(h[at]), fz = Math.cos(h[at]), dx = px - x[at], dz = pz - z[at], along = clamp(dx * fx + dz * fz, -DS, DS), k = 1 + curv[at] * (dx * fz - dz * fx);
    const s = clamp(at * DS + along / Math.max(.3, k), 0, (n - 1) * DS), a = heading(s), ox = px - sample(x, s), oz = pz - sample(z, s), d = -ox * Math.cos(a) + oz * Math.sin(a);
    return { s, d, a: Math.hypot(ox, oz) };
  }
  // Places: which kind of land lies on each side, stretch by stretch. blend(s, a): how much each stretch counts there; it always adds up to 1, and changes more slowly further from the road.
  const all = places && [[-1e9, 'fall', 'rise'], ...places].map(([from, left, right], i, l) => ({ from, to: l[i + 1]?.[0] ?? 1e9, left, right }));
  const kindAt = (s, d) => { const p = all?.findLast(x => s >= x.from); return p ? p[d < 0 ? 'left' : 'right'] : d < 0 ? 'fall' : 'rise'; }, drops = kind => kind === 'fall' || kind === 'cliff';
  const lands = { ...LANDS, fall: { ...LANDS.fall, ...shape } };
  function height(s, d, wx, wz) {                // the land this stretch of road has by itself
    const a = Math.abs(d), y0 = roadY(s), W = 16 + .55 * Math.min(a, 130); let y = 0;
    for (const p of all) { const w = smooth(p.from - W, p.from + W, s) - smooth(p.to - W, p.to + W, s); if (w > 0) y += w * side(p[d < 0 ? 'left' : 'right'], s, a, y0, wx, wz); }
    return y;
  }
  function side(kind, s, a, y0, wx, wz) {
    if (drops(kind)) return fallAway(lands[kind], y0, a, wx, wz);
    if (kind === 'rise') return hillside(shape, y0, a, s, wx, wz);
    if (kind === 'wall') { const t = Math.max(0, a - 6.3), broken = fbm(wx * .11, wz * .11); return y0 - .06 + (14 + 6 * noise(s * .031, 4.4)) * smooth(0, 7.5, t + broken * 1.6 * smooth(0, 2, t)) + broken * 2.4 * smooth(1, 5, t) + Math.max(0, t - 7) * .22 + fbm(wx * .02, wz * .02) * 14 * smooth(10, 50, t); }
    const t = Math.max(0, a - 6); return y0 - .06 + .9 * smooth(0, 3, t) + fbm(wx * .05, wz * .05) * 2.2 * smooth(3, 14, t) + Math.max(0, t - 42) * .42 + fbm(wx * .02, wz * .02) * 14 * smooth(40, 90, t);                  // flat
  }
  // The road may swing right round and pass near itself, so far from it the land cannot belong to one stretch only. There every piece of road says what it wants, the nearer the louder, and the land is the average.
  let posts = null; const KINDS = Object.keys(LANDS);
  function survey() {
    const says = (s, k) => KINDS.map(kind => all.reduce((m, p) => p[k] === kind ? m + smooth(p.from - 55, p.from + 55, s) - smooth(p.to - 55, p.to + 55, s) : m, 0));
    return Array.from({ length: Math.ceil(n / 5) }, (_, i) => { const at = i * 5, s = at * DS; return { x: x[at], z: z[at], y: y[at], s, rx: -Math.cos(h[at]), rz: Math.sin(h[at]), left: says(s, 'left'), right: says(s, 'right') }; });
  }
  function shared(s, d, wx, wz) {
    const a = Math.abs(d); if (a < 24) return height(s, d, wx, wz); posts ??= survey();
    let near = 1e18; for (const p of posts) { const q = (p.x - wx) ** 2 + (p.z - wz) ** 2; p.q = q; if (q < near) near = q; }
    near = Math.sqrt(near); const reach = near * 1.5 + 14, far = reach * reach, kinds = KINDS.map(() => 0); let sum = 0, y0 = 0, along = 0;
    for (const p of posts) if (p.q < far) {
      const e = Math.sqrt(p.q), w = ((reach - e) / (reach - near)) ** 3, right = smooth(-.4, .4, ((wx - p.x) * p.rx + (wz - p.z) * p.rz) / e); sum += w; y0 += w * p.y; along += w * p.s;
      for (let k = 0; k < kinds.length; k++) kinds[k] += w * (p.left[k] + (p.right[k] - p.left[k]) * right);
    }
    let out = 0; for (let k = 0; k < kinds.length; k++) if (kinds[k] > .001) out += kinds[k] / sum * side(KINDS[k], along / sum, near, y0 / sum, wx, wz);
    if (a < 44) out = lerp(height(s, d, wx, wz), out, smooth(24, 44, a));
    return out - 50 * smooth(1.2, 1.7, a / near);                                  // land this stretch draws, but another is nearer to: well below, out of sight
  }

  // What stops you at the side of the road: a guardrail, or a bank of earth.
  const edge = line ? (s, d) => line.rails[d < 0 ? 'left' : 'right'].some(([a, b]) => s >= a && s <= b) ? 'rail' : 'bank' : all ? (s, d) => [-16, 0, 16].some(o => drops(kindAt(s + o, d))) ? 'rail' : 'bank' : (s, d) => d < 0 ? 'rail' : 'bank';

  function landY(s, d) {                         // ground height, road bed included
    const y0 = roadY(s), a = Math.abs(d);
    if (line) return track.land ? track.land.ground(...plan(s, d)) : y0 - (a <= ASPHALT ? .12 : .04 + .05 * (a - ASPHALT));
    if (a <= ASPHALT) return y0 - .12;
    const [wx, wz] = plan(s, d);
    if (id === 'mountain') return mountainY(s, d, y0, a, wx, wz);
    if (all) return shared(s, d, wx, wz);
    return d < 0 ? fallAway(shape, y0, a, wx, wz) : hillside(shape, y0, a, s, wx, wz);
  }
  function mountainY(s, d, y0, a, wx, wz) {
    if (d < 0) {                                 // a drop into the mist, in broken steps
      const t = Math.max(0, a - 8.5), step = noise(wx * .05, wz * .05);
      return y0 - .04 - .05 * (a - ASPHALT) + .06 * noise(wx, wz) - t * (1.15 + .35 * step) - 4 * smooth(0, 9, t) + fbm(wx * .03, wz * .03) * 15 * smooth(4, 40, t);
    }
    const t = Math.max(0, a - BANK);             // rock wall, a ledge for the trees, then up again
    return y0 - .06 + .05 * noise(wx, wz) + (3.2 + 5 * smooth(-.3, .6, noise(s * .021, 8.4))) * smooth(0, 4, t) + fbm(wx * .14, wz * .14) * 2 * smooth(.6, 4, t)
      + Math.max(0, t - 9) * .85 + fbm(wx * .018, wz * .018) * 22 * smooth(8, 60, t);
  }
  const point = (s, d) => { const [px, pz] = plan(s, d); return [px, landY(s, d), pz]; };

  // land: the hills round a real road, from land.js. Only the browser loads them; the race does not need them.
  const track = { id, DS, n, length, finish, start: 24, bends, heading, curvature, grade: gradeAt, roadY, plan, landY, point, clearance, nearest, around, edge, kindAt, ramps: ramps.map(([s, d]) => ({ s, d })), wide: !!all, real: !!line, land: null };
  return track;
}

function bendsOf(curv) {                         // a bend is anywhere the road turns tighter than 80 m, through 20 degrees or more
  const out = []; let b = null;
  for (let i = 0; i <= curv.length; i++) {
    const k = curv[i] ?? 0, dir = Math.abs(k) > 1 / 80 ? Math.sign(k) : 0;
    if (b && dir !== b.dir) { if (b.turn > .35) out.push({ start: b.start, end: i * DS, radius: 1 / b.top, dir: b.dir }); b = null; }
    if (dir) { b ??= { start: i * DS, dir, turn: 0, top: 0 }; b.turn += Math.abs(k) * DS; b.top = Math.max(b.top, Math.abs(k)); }
  }
  return out;
}

// Where every solid thing goes. Placement is in (s, d), and nothing here may ever
// land on the tarmac: test/game.test.mjs checks it.
export function placeProps(track, seed = 7) {
  const r = mulberry(seed), range = (a, b) => a + r() * (b - a), item = (s, d, scale, extra) => ({ s, d, scale, yaw: r() * Math.PI * 2, ...extra });
  const out = { oaks: [], rocks: [], grass: [], poles: [], signs: [], posts: [] };
  ({ coast: coastProps, mountain: mountainProps, tuna: canyonProps, sunset: sunsetProps, island: islandProps, cliffs: cliffsProps })[track.id](track, out, r, range, item);
  for (const b of track.bends) {
    if (b.start > track.finish || !b.sharp) continue;
    if (track.real) {                            // bends follow close on each other here: one arrow, and chevrons on the outside
      out.signs.push({ s: b.start - 32, d: 6.9, type: b.dir > 0 ? 'right' : 'left' });
      for (let k = 0; k < 3; k++) out.signs.push({ s: b.start + 8 + k * (b.end - b.start - 16) / 2, d: b.dir > 0 ? -7 : 7.2, type: b.dir > 0 ? 'chevR' : 'chevL' });
    } else {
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
  if (out.palms) out.palms = out.palms.filter(p => clear(p, 3));
  if (out.pines) out.pines = out.pines.filter(p => clear(p, 3));
  if (out.stacks) out.stacks = out.stacks.filter(p => clear(p, 60));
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

const either = r => ({ kind: r() < .5 ? 0 : 1 });
// What the three newer seaside roads share: stones, tufts of grass with flowers among them, posts where there is a rail, and rocks standing in the sea. What grows where depends on the kind of land.
function seasideProps(track, out, r, range, item, { stones, grass, flowers, stacks }) {
  Object.assign(out, { flowers: [], stacks: [] }); const kind = (s, sd) => track.kindAt(s, sd), sea = (s, sd) => track.edge(s, sd) === 'rail';
  for (let s = 2; s < track.length - 6; s += 3.2) for (const sd of [-1, 1]) {
    const more = kind(s, sd) === 'wall' ? 2.2 : 1;
    if (r() < stones * more) out.rocks.push(item(s, sd * (sea(s, sd) ? range(9.5, 34) : range(8.4, 14)), range(.4, 1.5), either(r)));
    if (!sea(s, sd) && r() < stones * .6) out.rocks.push(item(s, sd * range(14, 70), range(.7, 2.8), either(r)));
  }
  for (let s = 0; s < track.length - 4; s += grass) { const sd = r() < .5 ? -1 : 1, k = kind(s, sd), d = r() < .6 ? range(5.3, 9) : range(9, k === 'cliff' ? 15 : 34); if (k !== 'wall' || d < 7.4) out.grass.push(item(s, sd * d, range(.6, 1.35))); }
  for (let s = 6; s < track.length - 6; s += 7) if (r() < flowers) {           // flowers grow in patches
    const sd = r() < .45 ? -1 : 1, k = kind(s, sd), d = k === 'cliff' || k === 'fall' ? range(6.6, 11) : range(6.6, 26), own = either(r).kind; if (k !== 'wall') for (let i = 0; i < 9; i++) out.flowers.push(item(s + range(-3, 3), sd * (d + range(0, 4)), range(.7, 1.3), { kind: own }));
  }
  for (let s = 30; s < track.length - 30; s += 46) for (const sd of [-1, 1]) if (sea(s, sd) && r() < stacks) out.stacks.push(item(s, sd * range(130, 330), range(4, 11), { ...either(r), tall: range(1.1, 2.4) }));
  for (let s = 0; s < track.length - 4; s += 4) for (const d of [-RAIL - .12, BANK + .32]) if (sea(s, d)) out.posts.push({ s, d, scale: 1, yaw: 0 });
}
// Trees: each(kind of land, one side) says how many per stretch of 7 m, how near the road and how far from it.
function trees(track, r, range, item, list, each) {
  for (let s = 4; s < track.length - 6; s += 7) for (const sd of [-1, 1]) { const [many = 0, near = 0, far = 0, big = 1] = each[track.kindAt(s, sd)] ?? []; for (let m = many; m > 0; m--) if (r() < m) list.push(item(s + range(-3.5, 3.5), sd * range(near, far), range(.72, 1.3) * big, either(r))); }
}
const dry = (track, list, low = 1.5) => list.filter(p => track.landY(p.s, p.d) > low);
function sunsetProps(track, out, r, range, item) {
  out.pines = []; seasideProps(track, out, r, range, item, { stones: .2, grass: .24, flowers: .55, stacks: .5 });
  trees(track, r, range, item, out.pines, { rise: [.75, 15, 120], fall: [.10, 13, 30, .8] }); trees(track, r, range, item, out.oaks, { rise: [.3, 16, 90] }); out.pines = dry(track, out.pines);
}
function islandProps(track, out, r, range, item) {
  out.palms = []; seasideProps(track, out, r, range, item, { stones: .11, grass: .22, flowers: .5, stacks: .2 });
  trees(track, r, range, item, out.palms, { flat: [1.5, 8.2, 30, 1.05], rise: [1, 11.5, 100, 1.1], fall: [.5, 10.5, 44], cliff: [.3, 8.6, 12], wall: [.8, 15, 40] });
  trees(track, r, range, item, out.oaks, { flat: [1.2, 9.5, 46], rise: [.6, 16, 90, .85], wall: [.5, 15, 50, .8] }); out.palms = dry(track, out.palms, .8);
}
function cliffsProps(track, out, r, range, item) {
  out.sheep = []; seasideProps(track, out, r, range, item, { stones: .24, grass: .2, flowers: .6, stacks: .75 });
  for (let s = 40; s < track.length - 20; s += 34) if (track.kindAt(s, 1) === 'rise' && r() < .75) { const d = range(13, 55); for (let i = 0; i < 4; i++) out.sheep.push(item(s + range(-9, 9), d + range(-4, 9), range(.85, 1.1))); }
}

// The canyon's bushes and trees are placed by land.js, which knows the real hills. Here is only what lines the road.
function canyonProps(track, out, r, range, item) {
  const side = () => r() < .5 ? -1 : 1;
  for (let s = 0; s < track.length - 4; s += .2) out.grass.push(item(s, side() * (r() < .45 ? range(5.6, 7) : range(7, 11)), range(.45, 1.15)));
  for (let s = 2; s < track.length - 6; s += 2.6) if (r() < .5) out.rocks.push(item(s, side() * range(7.6, 11), range(.25, .8) + (r() < .1 ? .7 : 0), { kind: r() < .5 ? 0 : 1 }));
  for (let s = 0; s < track.length - 4; s += 4) for (const d of [-RAIL - .12, BANK + .32]) if (track.edge(s, d) === 'rail') out.posts.push({ s, d, scale: 1, yaw: 0 });
}

function mountainProps(track, out, r, range, item) {
  out.pines = [];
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
}
