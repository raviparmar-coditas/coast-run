// Off the ground: jumping, riding over cars, and stunts. Height is all there is to it: q.h metres above the road, q.vh how fast that grows.
// Jump clears a car, or lands you on its roof, which you can ride along and jump off again. Ramps throw you up without a button.
// Jump once more in the air for a stunt; what you hold picks which. It pays when you land, and hurts if you land in the middle of it.
import { clamp } from './track.js';
import { CAR, knock, trick } from './physics.js';

export const J = {
  g: 15, pop: 7.6,                 // heavier than real life, so a jump is quick: 1.9 m high, 1 second long
  roof: 1.62, hood: 1.02,          // the car's own height, see assets/wagon.glb
  step: .75,                       // this much too low still gets you onto it
  early: .14, rest: .12,           // seconds a press waits for you to touch down, and between landing and the next jump
  clean: .75, late: .6,            // a stunt fits into this part of its time by turning faster. with less you fall, with much less it does not start
  reach: 1.1,                      // riders further apart in height than this cannot touch each other
  over: 200, land: 150, off: 100,  // points, once for each car: over it, onto it, and off it again
};
export const RAMP = { long: 3.4, tall: .75, wide: .9, base: 5, speed: .2, tuck: 1.2 };   // wide: half. thrown up by base + speed * v, and a jump at the lip adds tuck
// By number. secs: how long it takes. The same one again soon after pays less.
export const STUNTS = [null,
  { name: 'Kickflip', secs: .42, pts: 100 }, { name: '360 spin', secs: .62, pts: 200 },
  { name: 'Board grab', secs: .55, pts: 150 }, { name: 'Backflip', secs: .8, pts: 400 }];

export const airborne = q => q.h > 0 && !q.on && !q.ramp;
export const apart = (a, b) => Math.abs((a.h || 0) - (b.h || 0)) > J.reach;
// Seconds until you are back on the road.
export const airtime = q => (q.vh + Math.sqrt(q.vh * q.vh + 2 * J.g * q.h)) / J.g;
const pick = i => i.down ? 4 : i.slide ? 3 : i.steer > .3 ? 2 : i.steer < -.3 ? -2 : 1;

// How high a car is under someone at s, d: null if they are not over it.
function under(q, c) {
  if (Math.abs(c.s - q.s) >= CAR.halfLen + .4 || Math.abs(c.d - q.d) >= CAR.halfWid + .3) return null;
  return J.roof - (J.roof - J.hood) * clamp(((q.s - c.s) * Math.sign(c.v) - .5) / .6, 0, 1);
}

// Feet back on something. Stunts count now.
function land(q, events) {
  const half = q.stunt && q.spun < J.clean; if (q.stunt && !half) q.did.push(q.stunt);
  const did = q.did; q.did = []; q.stunt = q.spun = 0; q.jumpWait = J.rest;
  if (half) { q.on = q.ramp = null; events.push(...knock(q, 'land')); return; }
  if (!did.length) return;
  let pts = 0; for (const id of did) { const n = Math.abs(id); pts += STUNTS[n].pts / (1 + q.lately.filter(x => x === n).length); q.lately.push(n); }
  q.lately = q.lately.slice(-4); pts = Math.round(pts); trick(q, pts);
  events.push({ type: 'stunt', names: did.map(id => STUNTS[Math.abs(id)].name), pts });
}
function pop(q, vh, type, events) { q.wish = 0; q.on = q.ramp = null; q.vh = vh; q.h = Math.max(q.h, 1e-6); events.push({ type }); }

// One step up or down. Call once you have moved along the road; cars in your way are judged here only while you are off the ground.
export function stepAir(q, input, dt, track, cars) {
  const events = [];
  if (input.jump) q.want = input.trick ?? 0;                      // which stunt was asked for, if the press says so
  q.wish = input.jump ? J.early : Math.max(0, q.wish - dt); q.jumpWait = Math.max(0, q.jumpWait - dt);

  if (!airborne(q)) for (const r of track.ramps ?? []) {          // up the ramp, if you came in at the front; along it, if beside
    const x = q.s - r.s, side = q.d - r.d; if (x < 0 || x >= RAMP.long || q.on) continue;
    if (q.ramp !== r && x < .7 && Math.abs(side) < RAMP.wide) q.ramp = r;
    if (q.ramp !== r && Math.abs(side) < RAMP.wide + .2) q.d = r.d + Math.sign(side || 1) * (RAMP.wide + .2);
  }
  if (q.ramp) {
    const x = q.s - q.ramp.s; q.h = RAMP.tall * clamp(x / RAMP.long, 0, 1) + 1e-6; q.vh = 0;
    if (Math.abs(q.d - q.ramp.d) > RAMP.wide + .1) q.ramp = null;                                  // off the side of it
    else if (x >= RAMP.long) pop(q, RAMP.base + RAMP.speed * q.v + (q.wish ? RAMP.tuck : 0), 'ramp', events);
    return events;
  }
  if (q.on) {
    const top = cars.includes(q.on) ? under(q, q.on) : null;
    if (top === null) { q.on = null; q.vh = 0; } else {
      q.h = top; if (q.wish && !q.jumpWait) { if (q.paid) trick(q, J.off); pop(q, J.pop, 'launch', events); events.at(-1).pts = q.paid ? J.off : 0; q.paid = false; } return events;
    }
  }
  if (!q.h) { if (q.wish && !q.jumpWait) pop(q, J.pop, 'jump', events); return events; }

  q.vh -= J.g * dt; q.h += q.vh * dt;
  if (q.stunt && (q.spun += dt / q.takes) >= 1) { q.did.push(q.stunt); q.stunt = q.spun = 0; }
  const next = q.wish && !q.stunt ? q.want || pick(input) : 0, left = airtime(q), { secs } = STUNTS[Math.abs(next)] ?? {};
  if (next && left > Math.max(J.early, secs * J.late)) { q.takes = left > secs * J.clean ? Math.min(secs, left * .96) : secs; q.wish = 0; q.stunt = next; q.spun = 0; events.push({ type: 'trick', id: q.stunt }); }
  if (q.above && under(q, q.above) === null) { if (!q.near.has(q.above)) { q.near.add(q.above); trick(q, J.over); events.push({ type: 'over', pts: J.over }); } q.above = null; }
  for (const c of cars) {
    const top = under(q, c); if (top === null) continue;
    if (q.h > top) q.above = c;
    else if (q.h < top - J.step) return events.concat(knock(q, 'car'));
    else if (q.vh <= 0) { const paid = !q.near.has(c); q.above = null; q.near.add(c); q.on = c; q.h = top; q.vh = 0; land(q, events); if (!q.crashed) { q.paid = paid; if (paid) trick(q, J.land); events.push({ type: 'roof', pts: paid ? J.land : 0 }); } return events; }
  }
  if (q.h <= 0) { const hard = -q.vh; q.h = q.vh = 0; events.push({ type: 'land', hard }); land(q, events); }
  return events;
}
// Someone who has fallen, or is over the line, just comes down.
export function drop(q, dt) { q.on = q.ramp = q.above = null; q.stunt = q.spun = q.wish = 0; q.did = []; if (q.h > 0) { q.vh -= J.g * dt; q.h = Math.max(0, q.h + q.vh * dt); if (!q.h) q.vh = 0; } }
