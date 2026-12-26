// The opening on the first screen: every rider skates in, does their own move and holds a pose, then does it again now and then.
// Pure data and sums, no Three.js. rider.js turns it into a body, main.js adds the camera, the light and the noise.
//
// Everything is seen from the camera, which stands ahead of the rider and to their right. [x, y, z]: x to the right of the
// screen (the rider's left hand), y up, z towards you. Turns are counted in whole turns.
//
// t: when, in seconds. p: hips. b: which way the body stands (up). hip, chest, face: turned away from the camera, radians.
// L, R: hands. a: where the weapon points, e: where its edge looks. a2, e2: the same for a second blade. w: turns of the weapon in the hand. up: how far it is thrown.
// back: metres still to roll. hop: jump. spin: turns of rider and board. flip: turns of the board alone. rib: light behind the weapon. glow: their boost effect.
// how: 'o' fast then slow, 'i' slow then fast, 'l' even. On a key it is about the way there.
export const FACING = -.82;                          // the camera, in the rider's own angles (rider.js)
const REST = { p: [0, .86, 0], b: [0, 1, 0], hip: -.25, chest: 0, face: 0, L: [.32, .95, .16], R: [-.32, 1.02, .16], a: [-.3, 1, .1], e: [0, 0, 1], a2: [.3, 1, .1], e2: [0, 0, 1], w: 0, up: 0, back: 0, hop: 0, spin: 0, flip: 0, rib: 0, glow: 0 };
const IN = { back: 7, p: [0, .70, 0], b: [.10, 1, .35], chest: -.35 };                         // rolling in, crouched
// again: where to start when it is done once more. beats: [when, what]
export const SHOWS = {
  // a full swing, the bat goes up spinning, is caught, and points at you
  riko: { again: .8, beats: [[1.2, 'swing'], [2.62, 'catch']], keys: [
    { t: 0, ...IN, L: [-.18, 1.12, .30], R: [-.26, 1.18, .22], a: [-.5, .8, -.35] }, { t: .8, how: 'o', back: 0, p: [0, .74, 0], b: [-.10, 1, .12], hip: -.6, chest: -.75, L: [-.20, 1.16, .20], R: [-.30, 1.20, .10], a: [-.55, .8, -.3] },
    { t: 1.05, p: [-.03, .72, 0], hip: -.7, chest: -.95, L: [-.22, 1.18, .16], R: [-.33, 1.22, .04], a: [-.6, .7, -.4], rib: 0 }, { t: 1.24, how: 'i', p: [.03, .74, .03], hip: .1, chest: .15, L: [.04, 1.08, .46], R: [-.04, 1.10, .46], a: [.15, .05, 1], rib: 1, glow: .6 },
    { t: 1.42, how: 'o', p: [.05, .78, .02], hip: .4, chest: .9, L: [.34, 1.16, .22], R: [.26, 1.20, .28], a: [.95, .35, -.2], rib: .7, glow: .3 }, { t: 1.72, p: [0, .74, 0], hip: 0, chest: .05, L: [.34, .92, .20], R: [-.24, .96, .34], a: [0, 1, .1], glow: 0 },
    { t: 1.95, how: 'o', p: [0, .92, 0], face: 0, L: [.42, 1.0, .14], R: [-.26, 1.34, .30], a: [0, 1, 0], w: .3, up: .25 }, { t: 2.28, how: 'o', p: [0, .92, 0], R: [-.28, 1.30, .26], w: 1.3, up: .75 }, { t: 2.62, how: 'i', p: [0, .84, 0], R: [-.28, 1.16, .28], w: 2, up: 0, rib: .5 },
    { t: 2.95, how: 'o', p: [.02, .84, .04], b: [.04, 1, .10], chest: .30, hip: -.1, L: [.30, .98, .02], R: [-.20, 1.34, .52], a: [.10, .16, 1], w: 2, glow: .5 }, { t: 3.7, p: [.02, .85, .04], b: [.04, 1, .10], chest: .30, hip: -.1, L: [.30, .98, .02], R: [-.20, 1.34, .52], a: [.12, .18, 1], w: 2 },
    { t: 4.2, p: [.02, .90, 0], b: [.05, 1, 0], hip: -.30, chest: .12, face: .05, L: [.30, .96, .10], R: [-.26, 1.26, .26], a: [-.34, .80, -.52], w: 2 }] },
  // the staff becomes a wheel, is planted, and the hair turns gold
  spark: { again: .8, beats: [[.95, 'swing'], [1.45, 'swing'], [2.75, 'slam']], keys: [
    { t: 0, ...IN, L: [.10, 1.02, .34], R: [-.30, 1.10, .20], a: [-.6, .6, 0] }, { t: .8, how: 'o', back: 0, p: [0, .80, 0], chest: .05, L: [.12, 1.06, .42], R: [-.06, 1.12, .46], a: [-1, .15, 0] },
    { t: 2.2, how: 'l', p: [0, .80, 0], chest: -.05, L: [.34, 1.02, .22], R: [-.02, 1.16, .48], a: [-1, .15, 0], w: 3, rib: 1, glow: .15 }, { t: 2.48, how: 'o', p: [-.02, .92, 0], b: [0, 1, -.06], chest: -.2, L: [.44, 1.24, .10], R: [-.34, 1.52, .22], a: [-.12, 1, .05], w: 3, rib: .3 },
    { t: 2.75, how: 'i', p: [-.02, .68, 0], b: [0, 1, .16], chest: -.1, L: [.42, .86, .20], R: [-.44, .92, .24], a: [-.05, 1, 0], w: 3, rib: 0, glow: 1 }, { t: 3.5, p: [-.02, .72, 0], b: [0, 1, .05], chest: 0, L: [.46, 1.02, .16], R: [-.44, .98, .22], a: [-.05, 1, 0], w: 3, glow: 1 },
    { t: 4.1, p: [0, .82, 0], b: [.06, 1, .08], hip: -.45, chest: .35, face: -.05, L: [.30, 1.16, .52], R: [-.40, 1.08, -.06], a: [-.75, .62, -.25], w: 3, glow: 0 }] },
  // out of a cloud of smoke, one turn in the air, two cuts crossing
  kage: { again: .7, beats: [[.75, 'puff'], [1.62, 'swing'], [1.86, 'swing']], keys: [
    { t: 0, ...IN, back: 5, p: [0, .56, 0], b: [0, 1, .55], face: 0, L: [.20, .92, .40], R: [-.20, .92, .40], a: [.75, .7, 0], a2: [-.75, .7, .05], glow: .8 }, { t: .7, how: 'o', back: 0, p: [0, .56, 0], b: [0, 1, .5], L: [.16, .94, .42], R: [-.16, .94, .42], a: [.75, .7, 0], a2: [-.75, .7, .05], glow: 1 },
    { t: .95, p: [0, .54, 0], b: [0, 1, .5], L: [.40, .80, -.02], R: [-.40, .80, -.02], a: [-.8, .1, -.6], a2: [.8, .1, -.6], glow: .5 }, { t: 1.25, how: 'o', p: [0, .74, 0], b: [0, 1, .1], hop: .42, spin: .5, L: [.52, 1.12, 0], R: [-.52, 1.12, 0], a: [-1, .1, -.2], a2: [1, .1, -.2], rib: .6 },
    { t: 1.52, how: 'i', p: [0, .62, 0], hop: 0, spin: 1, chest: -.5, L: [.36, 1.36, .10], R: [-.40, 1.42, .02], a: [-.5, .85, -.3], a2: [.4, .9, -.3], rib: .4, glow: .3 }, { t: 1.68, how: 'i', p: [.02, .64, .03], spin: 1, chest: .4, L: [.38, 1.34, .08], R: [.14, .92, .46], a: [.75, -.4, .5], a2: [.4, .9, -.3], rib: 1 },
    { t: 1.92, how: 'i', p: [0, .62, .03], spin: 1, chest: -.25, L: [-.12, .92, .48], R: [.20, .90, .34], a: [.85, -.25, .2], a2: [-.75, -.4, .5], rib: .8 }, { t: 2.4, how: 'o', p: [0, .66, 0], b: [0, 1, .22], spin: 1, hip: -.55, chest: -.30, face: .05, L: [.14, 1.02, .50], R: [-.46, 1.38, .02], a: [.80, .52, -.10], e: [0, 1, 0], a2: [-.95, .10, .12], e2: [0, 1, 0] }] },
  // a jump, and the hammer comes down
  volt: { again: .8, beats: [[1.75, 'slam']], keys: [
    { t: 0, ...IN, L: [.02, .98, .32], R: [-.28, 1.06, .26], a: [-.5, .8, -.3] }, { t: .8, how: 'o', back: 0, p: [0, .70, 0], b: [0, 1, .2], chest: -.4, L: [-.12, .90, .36], R: [-.30, .96, .26], a: [-.75, .5, -.2], e: [.5, .8, 0] },
    { t: 1.3, how: 'o', p: [0, .92, 0], b: [0, 1, -.16], hop: .34, chest: -.15, L: [-.06, 1.44, .10], R: [-.16, 1.54, .02], a: [-.62, .34, -.70], e: [0, .9, -.4], glow: .4 }, { t: 1.48, how: 'l', p: [0, .88, 0], b: [0, 1, -.10], hop: .30, chest: -.1, L: [-.05, 1.46, .14], R: [-.14, 1.56, .06], a: [-.55, .50, -.60], e: [0, .8, -.5], glow: .5 },
    { t: 1.75, how: 'i', p: [-.04, .56, .04], b: [-.06, 1, .55], hop: 0, chest: .05, L: [-.10, .62, .50], R: [-.18, .64, .44], a: [-.15, -.40, .90], e: [0, -.9, -.4], rib: 1, glow: 1 }, { t: 2.35, p: [-.04, .58, .04], b: [-.06, 1, .50], chest: .05, L: [-.10, .64, .48], R: [-.18, .66, .42], a: [-.15, -.38, .90], e: [0, -.9, -.4], glow: .7 },
    { t: 3.0, p: [0, .88, 0], b: [.05, 1, 0], hip: -.35, chest: .1, face: 0, L: [.38, .98, .12], R: [-.28, 1.16, .30], a: [-.36, .86, -.38], e: [.9, .1, .4], glow: .2 }, { t: 3.5, how: 'o', p: [0, .90, 0], b: [.06, 1, 0], hip: -.35, chest: .1, face: .08, L: [.24, 1.60, .20], R: [-.28, 1.16, .30], a: [-.36, .86, -.38], e: [.9, .1, .4], glow: 0 },
    { t: 4.4, p: [0, .90, 0], b: [.06, 1, 0], hip: -.35, chest: .1, face: .08, L: [.24, 1.60, .20], R: [-.28, 1.16, .30], a: [-.36, .86, -.38], e: [.9, .1, .4] }, { t: 4.9, p: [0, .88, 0], b: [.05, 1, 0], hip: -.4, chest: .15, face: 0, L: [.36, .96, .12], R: [-.28, 1.16, .30], a: [-.36, .86, -.38], e: [.9, .1, .4] }] },
  // the scythe goes round and round, sweeps the ground, and comes to rest behind the neck
  bones: { again: .8, beats: [[.95, 'swing'], [1.55, 'swing'], [2.42, 'swing']], keys: [
    { t: 0, ...IN, L: [0, .98, .36], R: [-.30, 1.02, .22], a: [-.35, .9, -.2], e: [-1, 0, 0], glow: .5 }, { t: .8, how: 'o', back: 0, p: [0, .82, 0], L: [.16, 1.06, .42], R: [-.06, 1.12, .50], a: [-.3, 1, 0], e: [-1, 0, 0], glow: .3 },
    { t: 2.05, how: 'l', p: [0, .80, 0], L: [.44, 1.10, .16], R: [-.02, 1.22, .50], a: [-.3, 1, 0], e: [-1, 0, 0], w: -2, rib: 1, glow: .6 }, { t: 2.3, how: 'o', p: [-.03, .72, 0], b: [-.10, 1, .1], chest: -.8, L: [-.22, 1.16, .24], R: [-.44, 1.26, .06], a: [-.75, .6, -.3], e: [.3, .1, 1], w: -2, rib: .5 },
    { t: 2.52, how: 'i', p: [.03, .62, .03], b: [.05, 1, .35], chest: .55, L: [.30, .86, .40], R: [.06, .92, .50], a: [.80, -.02, .60], e: [.6, 0, -.8], w: -2, rib: 1, glow: 1 }, { t: 2.8, how: 'o', p: [.03, .66, 0], chest: .8, L: [.44, 1.02, .16], R: [.24, 1.10, .34], a: [.85, .4, -.3], e: [-.2, .2, -.9], w: -2, rib: .3, glow: .6 },
    { t: 3.5, p: [0, .88, 0], b: [-.05, 1, .02], hip: -.35, chest: .05, face: -.10, L: [.30, 1.10, .42], R: [-.36, 1.16, .16], a: [.10, 1, -.16], e: [1, 0, .15], w: -2, glow: .15 }] },
  // stillness, one cut too quick to see, stillness
  ren: { again: .8, beats: [[1.86, 'swing']], keys: [
    { t: 0, ...IN, L: [.30, .92, .16], R: [.10, .94, .34], a: [.75, -.25, -.6], e: [0, -1, 0] }, { t: .8, how: 'o', back: 0, p: [0, .66, 0], b: [.10, 1, .30], hip: -.2, chest: .45, face: 0, L: [.30, .84, .10], R: [.16, .88, .30], a: [.72, -.22, -.66], e: [0, -1, 0] },
    { t: 1.70, p: [0, .62, 0], b: [.12, 1, .36], hip: -.2, chest: .55, L: [.30, .80, .08], R: [.18, .84, .28], a: [.72, -.22, -.66], e: [0, -1, 0], glow: 0 }, { t: 1.86, how: 'i', p: [-.02, .68, .05], b: [0, 1, .12], chest: -.1, L: [.36, .90, 0], R: [-.16, 1.18, .54], a: [-.10, .22, .97], e: [-1, .3, 0], rib: 1, glow: 1 },
    { t: 1.98, how: 'o', p: [-.03, .72, .04], b: [-.05, 1, .04], hip: -.45, chest: -.75, face: .15, L: [.38, .92, -.02], R: [-.56, 1.42, .06], a: [-.80, .60, -.15], e: [-.5, .8, 0], rib: 1, glow: 1 }, { t: 2.9, how: 'o', p: [-.03, .72, .04], b: [-.05, 1, .04], hip: -.45, chest: -.80, face: .15, L: [.38, .92, -.02], R: [-.57, 1.43, .04], a: [-.80, .60, -.18], e: [-.5, .8, 0], glow: .35 },
    { t: 3.8, p: [0, .84, 0], b: [0, 1, .04], hip: -.4, chest: -.25, face: 0, L: [.30, 1.24, .40], R: [-.30, 1.26, .36], a: [.98, .10, .05], e: [0, 1, .1], glow: 0 }] },
};
export const HOLD = 6;                                 // seconds of standing before the move comes again

const EASE = { l: x => x, o: x => 1 - (1 - x) ** 3, i: x => x * x * x * .7 + x * .3, s: x => x * x * (3 - 2 * x) };
const mix = (a, b, t) => Array.isArray(a) ? a.map((x, i) => x + (b[i] - x) * t) : a + (b - a) * t;
const NAMES = Object.keys(REST), GRAB = new Set(['rib', 'glow', 'back', 'hop', 'spin', 'up', 'flip', 'w']);
for (const s of Object.values(SHOWS)) {               // what a key leaves out stays as it was; light and jumps go back to nothing
  let was = REST; for (const k of s.keys) { for (const n of NAMES) k[n] ??= GRAB.has(n) && n !== 'w' && n !== 'spin' ? 0 : was[n]; was = k; }
  s.end = s.keys.at(-1).t;
}
function at(keys, t) {
  let i = 0; while (i < keys.length - 2 && keys[i + 1].t <= t) i++;
  const a = keys[i], b = keys[i + 1], x = EASE[b.how ?? 's'](Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)))), out = {}; for (const n of NAMES) out[n] = mix(a[n], b[n], x); return out;
}
// Where in the show we are after so many seconds: [moment, holding: 0..HOLD or -1]
function when(s, t) { if (t < s.end) return [t, -1]; const u = (t - s.end) % (HOLD + s.end - s.again); return u < HOLD ? [s.end, u] : [s.again + u - HOLD, -1]; }
export function showAt(who, t, still = false) {
  const s = SHOWS[who], [now, rest] = still ? [s.end, 0] : when(s, t), k = at(s.keys, now);
  if (rest > HOLD - .6) { const next = at(s.keys, s.again), x = EASE.s((rest - HOLD + .6) / .6); for (const n of NAMES) if (n !== 'w' && n !== 'spin') k[n] = mix(k[n], next[n], x); }
  return k;
}
// What happened between two moments; only the first time round, so the first screen does not keep on making noise.
export const beats = (who, from, to) => SHOWS[who].beats.filter(b => b[0] > from && b[0] <= to).map(b => b[1]);
