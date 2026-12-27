// What gives a rider weight: springs that let every part of the body arrive late and settle, a body that tumbles
// by itself when they fall, and the stride of a push. Only sums, no Three.js; rider.js turns it into bones.
// Everything is in the rider's own space: +Z ahead, +Y up, +X left, and the road under them runs backwards at their speed.

const STEP = 1 / 120;
// Follows a target like something with mass. freq: swings a second. ratio: 1 arrives without overshoot, less swings past.
export function spring(freq, ratio, n = 3) {
  const x = new Array(n).fill(0), v = new Array(n).fill(0), w = freq * Math.PI * 2; let fresh = true;
  return {
    x, v,
    set(to) { for (let i = 0; i < n; i++) { x[i] = to[i]; v[i] = 0; } fresh = false; },
    kick(...by) { for (let i = 0; i < n; i++) v[i] += by[i]; },
    step(to, dt, force) {                      // force: a steady push, as an acceleration
      if (fresh) this.set(to);
      const k = Math.min(30, Math.max(1, Math.ceil(dt / STEP))), h = dt / k;
      for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) { v[i] = (v[i] + h * (w * w * (to[i] - x[i]) + (force ? force[i] : 0))) / (1 + 2 * ratio * w * h); x[i] += v[i] * h; }
      return x;
    },
  };
}

// ---------------------------------------------------------------- a push with the back foot. p: 0..1 through one stride
const KEYS = [[0, .42, .13], [.18, .34, .015], [.34, -.08, .012], [.5, -.50, .015], [.62, -.72, .17], [.8, -.18, .16], [1, .42, .13]];
export function stride(p) {
  let i = 0; while (p > KEYS[i + 1][0]) i++;
  const n = KEYS.length - 1, slope = (j, c) => { const a = j ? j - 1 : n - 1, b = j < n ? j + 1 : 1; return (KEYS[b][c] - KEYS[a][c]) / ((KEYS[b][0] - KEYS[a][0] + 1) % 1); };
  const [t0, , ] = KEYS[i], len = KEYS[i + 1][0] - t0, u = (p - t0) / len, at = c => { const u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * KEYS[i][c] + (u3 - 2 * u2 + u) * len * slope(i, c) + (3 * u2 - 2 * u3) * KEYS[i + 1][c] + (u3 - u2) * len * slope(i + 1, c); };
  const down = p >= .18 && p <= .5;            // drive: how hard they lean into it, 0..1. toe: heel comes up behind
  return { z: at(1), y: down ? .014 : Math.max(.014, at(2)), drive: Math.max(0, Math.sin((p - .10) / .5 * Math.PI)) * (p > .10 && p < .60 ? 1 : 0), toe: Math.max(0, Math.sin((p - .40) / .42 * Math.PI)) * (p > .40 && p < .82 ? 1 : 0), swing: Math.sin((p - .26) * Math.PI * 2) };
}

// ---------------------------------------------------------------- a fall
const POINTS = ['hips', 'chest', 'neck', 'head', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR', 'upperarmL', 'upperarmR', 'forearmL', 'forearmR', 'handL', 'handR'];
const THICK = { hips: .12, chest: .12, neck: .10, head: .12, thighL: .09, thighR: .09, upperarmL: .07, upperarmR: .07, footL: .06, footR: .06 }, MASS = { hips: 3, chest: 3, neck: 2, head: 1.6, thighL: 2, thighR: 2, upperarmL: 1.4, upperarmR: 1.4 };
export const SOLID = name => THICK[name] ?? .05;
const RODS = [['hips', 'thighL'], ['hips', 'thighR'], ['thighL', 'thighR'], ['hips', 'chest'], ['chest', 'thighL'], ['chest', 'thighR'], ['chest', 'neck'], ['chest', 'upperarmL'], ['chest', 'upperarmR'], ['neck', 'upperarmL'], ['neck', 'upperarmR'], ['upperarmL', 'upperarmR'], ['neck', 'head'],
  ['thighL', 'shinL'], ['thighR', 'shinR'], ['shinL', 'footL'], ['shinR', 'footR'], ['upperarmL', 'forearmL'], ['upperarmR', 'forearmR'], ['forearmL', 'handL'], ['forearmR', 'handR']];
const SOFT = [['hips', 'neck', .82], ['hips', 'upperarmL', .72], ['hips', 'upperarmR', .72], ['thighL', 'upperarmR', .72], ['thighR', 'upperarmL', .72], ['head', 'upperarmL', .85], ['head', 'upperarmR', .85], ['head', 'chest', .88]];      // the back bends, but only so far
const APART = [['thighL', 'footL', .34], ['thighR', 'footR', .34], ['upperarmL', 'handL', .24], ['upperarmR', 'handR', .24], ['shinL', 'shinR', .13], ['footL', 'footR', .15], ['shinL', 'chest', .26], ['shinR', 'chest', .26], ['handL', 'head', .20], ['handR', 'head', .20], ['forearmL', 'chest', .19], ['forearmR', 'chest', .19]];

// rest: where each joint is on a rider who stands still; gives the length of every bone
export function ragdoll(rest) {
  const P = POINTS.map(n => [...rest[n]]), V = P.map(() => [0, 0, 0]), at = Object.fromEntries(POINTS.map((n, i) => [n, P[i]])), id = n => POINTS.indexOf(n), im = POINTS.map(n => 1 / (MASS[n] ?? 1)), thick = POINTS.map(SOLID);
  const far = (a, b) => Math.hypot(rest[a][0] - rest[b][0], rest[a][1] - rest[b][1], rest[a][2] - rest[b][2]);
  const rods = [...RODS.map(([a, b]) => [id(a), id(b), far(a, b), 0]), ...SOFT.map(([a, b, k]) => [id(a), id(b), far(a, b) * k, 1]), ...APART.map(([a, b, d]) => [id(a), id(b), d, 1])];      // 1: may be longer, not shorter
  const [LH, RH, HIPS, CHEST, HEAD] = ['thighL', 'thighR', 'hips', 'chest', 'head'].map(id), hinge = [['thighL', 'shinL', 'footL', 1], ['thighR', 'shinR', 'footR', 1], ['upperarmL', 'forearmL', 'handL', -1], ['upperarmR', 'forearmR', 'handR', -1]].map(([a, b, c, s]) => [id(a), id(b), id(c), s]), hands = [id('handL'), id('handR')];
  const was = P.map(() => [0, 0, 0]), ahead = [0, 0, 1]; let age = 0;
  function front() {                           // which way the belly looks
    const [a, b, c, d] = [P[LH], P[RH], P[CHEST], P[HIPS]], x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2], u = c[0] - d[0], v = c[1] - d[1], w = c[2] - d[2]; let f = [y * w - z * v, z * u - x * w, x * v - y * u]; const l = Math.hypot(...f) || 1; for (let k = 0; k < 3; k++) ahead[k] = f[k] / l;
  }
  function solve() {
    for (const [a, b, len, min] of rods) {
      const A = P[a], B = P[b], x = B[0] - A[0], y = B[1] - A[1], z = B[2] - A[2], d = Math.hypot(x, y, z) || 1e-6; if (min && d >= len) continue;
      const k = (d - len) / d / (im[a] + im[b]), i = k * im[a], j = k * im[b]; A[0] += x * i; A[1] += y * i; A[2] += z * i; B[0] -= x * j; B[1] -= y * j; B[2] -= z * j;
    }
    for (const [a, b, c, s] of hinge) {        // knees bend forwards, elbows backwards
      const m = [0, 1, 2].map(k => P[b][k] - (P[a][k] + P[c][k]) / 2), bend = s * (m[0] * ahead[0] + m[1] * ahead[1] + m[2] * ahead[2]); if (bend >= .015) continue;
      const k = (.015 - bend) * s * .5; for (let i = 0; i < 3; i++) { P[b][i] += ahead[i] * k; P[a][i] -= ahead[i] * k * .25; P[c][i] -= ahead[i] * k * .25; }
    }
    for (let i = 0; i < P.length; i++) if (P[i][1] < thick[i]) P[i][1] = thick[i];
  }
  return {
    at,
    // from: every joint as it is now. v: speed. side: which way they were thrown, + is left. n: counts falls, so that no two are alike
    start(from, { v = 10, side = 1, n = 0 }) {
      age = 0; const r = k => (Math.sin((n + 1) * 12.9898 * k + side) * 43758.5453 % 1 + 1) % 1, hard = Math.min(1, v / 18), over = (1.6 + 3.0 * hard) * (.7 + .6 * r(1)), sideways = side * (.7 + 1.5 * hard) * (.4 + r(2)), twist = (r(3) - .5) * 7 * (.4 + hard), hop = .5 + 1.4 * hard * (.4 + .8 * r(4));
      P.forEach((p, i) => { const f = from[POINTS[i]]; for (let k = 0; k < 3; k++) p[k] = f[k]; p[1] = Math.max(p[1], thick[i]); const h = p[1] - .35; V[i][0] = sideways * h * 1.5 + twist * (p[2] - from.hips[2]) * .8; V[i][1] = hop + (r(5 + i) - .5) * .6; V[i][2] = over * h * 1.4 - twist * (p[0] - from.hips[0]) * .8; });
    },
    step(dt, v) {
      const n = Math.min(12, Math.max(1, Math.ceil(dt / STEP))), h = dt / n;
      for (let j = 0; j < n; j++) {
        age += h; front();
        const pull = v > .3 ? 11 : 0, guard = Math.max(0, 1 - Math.abs(age - .28) / .45) * 32;      // the road slows them, and the camera with them; hands come up before the face
        for (const i of hands) for (let k = 0; k < 3; k++) V[i][k] += h * guard * Math.max(-1, Math.min(1, (P[HEAD][k] + ahead[k] * .3 - P[i][k]) * 4));
        for (let i = 0; i < P.length; i++) {
          const p = P[i], u = V[i]; u[1] -= 9.8 * h; u[0] -= (P[HIPS][0] * 14 + V[HIPS][0] * 3) * h; u[2] += (pull * .55 - (P[HIPS][2] - .25) * 24 - V[HIPS][2] * 4) * h;
          if (p[1] <= thick[i] + .012) { const x = -u[0], z = -v - u[2], l = Math.hypot(x, z) || 1, g = Math.min(l, (age < .7 ? 34 : age < 1 ? 16 : 30) * h); u[0] += x / l * g; u[2] += z / l * g; }      // skin on tarmac
          for (let k = 0; k < 3; k++) { was[i][k] = p[k]; p[k] += u[k] * h; }
        }
        for (let k = 0; k < 10; k++) solve();
        const calm = 1 - h * (age > .9 ? 5 : .8); for (let i = 0; i < P.length; i++) { const u = V[i]; for (let k = 0; k < 3; k++) u[k] = (P[i][k] - was[i][k]) / h * calm; const l = Math.hypot(...u); if (l > 9) for (let k = 0; k < 3; k++) u[k] *= 9 / l; }
      }
    },
  };
}

// The board they fell off: skips along the road beside them, turning over.
export function loose() {
  const at = [0, 0, 0], v = [0, 0, 0], turn = [0, 0, 0], spin = [0, 0, 0];
  return {
    at, turn,
    start(side, speed) { const h = Math.min(1, speed / 18); at.fill(0); turn.fill(0); v[0] = -side * (.7 + h); v[1] = 1.6 + 1.6 * h; v[2] = 1.0 + 1.6 * h; spin[0] = 3 + 5 * h; spin[1] = side * 5; spin[2] = side * (4 + 6 * h); },
    step(dt) {
      v[1] -= 9.8 * dt; for (let k = 0; k < 3; k++) { at[k] += v[k] * dt; turn[k] += spin[k] * dt; }
      if (at[1] < 0) { at[1] = 0; v[1] = v[1] < -.7 ? -v[1] * .42 : 0; for (let k = 0; k < 3; k++) { spin[k] *= .55; if (k !== 1) v[k] *= .62; } }
      if (v[1] === 0 && at[1] === 0) for (const k of [0, 2]) { const flat = Math.round(turn[k] / Math.PI) * Math.PI; turn[k] += (flat - turn[k]) * Math.min(1, dt * 12); }      // comes to lie on its wheels or on its back
    },
  };
}
