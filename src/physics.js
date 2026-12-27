// The ride. A handful of formulas, no physics engine, no Three.js.
// Units: metres, seconds, radians. steer: -1 left .. +1 right.
import { clamp, damp, lerp, ASPHALT, RAIL, BANK } from './track.js';
import { stepAir, drop, airborne, airtime } from './air.js';

export const P = {
  g: 9.81,
  gain: 2.6,           // hills pull harder than real life so runs get going quickly
  roll: .25,           // rolling resistance
  drag: .0075,         // air drag standing up...
  dragTuck: .0038,     // ...and tucked
  grip: 8.5,           // sideways grip, m/s^2. Sets how tight you can turn at speed
  tuckGrip: .72,       // tucked riders cannot carve as hard
  slideGrip: 17,       // sliding turns much tighter...
  scrub: 5.6,          // ...but burns speed
  yawMax: 1.15,
  minSlide: 6,
  crashSide: 5.2,      // sideways speed into rail or bank that ends the ride
  crashTime: 1.9,
  nitro: 5.5,            // push from the booster (see boost.js)
};
export const COMBO = { hold: 4.5, max: 8, near: 150 };   // seconds to land the next trick; biggest multiplier
export const CAR = { halfLen: 2.5, halfWid: 1.0 };

export function newRide(track) {
  return {
    s: track.start, d: LANE_CENTRE, v: 4, psi: 0,       // psi: aim relative to the road, + right
    steer: 0, lean: 0, tuck: 0, slide: 0, slideDir: 1, push: 0, brake: 0,
    time: 0, score: 0, slideRun: 0, slidePts: 0, best: 0, topSpeed: 0, crashes: 0,
    crashed: 0, finished: false, offRoad: false,
    chain: 0, pot: 0, hold: 0, bestChain: 0, near: new Set(),     // combo: tricks linked, points waiting, seconds left
    pace: 1, bold: 1, line: LANE_CENTRE, draft: 0, charge: 0, boost: 0,           // boost: seconds left of a slingshot
    h: 0, vh: 0, on: null, ramp: null, above: null, paid: false, stunt: 0, spun: 0, takes: 1, want: 0, did: [], lately: [], wish: 0, jumpWait: 0,   // off the ground, see air.js
    tank: 1, nitro: 0,                                  // booster: boosts in the tank, seconds left of this one
    // fighting (see fight.js). swing: seconds into a kick. load, kick, jolt: 0..1, for the pose
    swing: 0, landed: false, load: 0, kick: 0, kickSide: 1, kickAim: 0, tired: 0, balance: 1, sore: 0, shove: 0, jolt: 0, joltSide: 1,
    form: 0, hits: 0, power: 0, streak: 0, open: 0, free: false,  // combos and blocks. form: which hit of a combo this swing is, 3 the super attack. power: hits landed towards that. open: seconds of stagger left. free: may swing again at once
    grudge: 0, temper: 0, mean: 0, mercy: 0, hitBy: null, enemy: null, hitAgo: 0, foe: null, falls: 0, downs: 0,
  };
}
export const LANE_CENTRE = 1.8;

// Combo: every trick adds its points to a pot and one to the multiplier. The pot only
// becomes score when you stop linking tricks, and a crash throws it away.
export const multiplier = q => Math.min(q.chain, COMBO.max);
export function trick(q, pts) { q.chain++; q.pot += pts; q.hold = COMBO.hold; q.bestChain = Math.max(q.bestChain, multiplier(q)); }
function bank(q, events) {
  if (!q.chain) return;
  const pts = Math.round(q.pot * multiplier(q)); q.score += pts;
  events.push({ type: 'bank', pts, mult: multiplier(q) }); q.chain = q.pot = q.hold = 0;
}

// Advances the ride by dt and returns a list of things that happened.
export function step(q, input, dt, track, cars = []) {
  const events = [];
  if (q.finished) {                                    // roll out
    drop(q, dt);
    q.v = Math.max(0, q.v - 4.5 * dt); q.nitro = q.boost = 0;
    q.psi = damp(q.psi, 0, 3, dt); q.d = damp(q.d, q.line, 1, dt);
    q.s = Math.min(track.length - 60, q.s + q.v * dt);
    q.tuck = damp(q.tuck, 0, 5, dt); q.slide = damp(q.slide, 0, 5, dt); q.lean = damp(q.lean, 0, 5, dt);
    return events;
  }
  q.time += dt;

  if (q.crashed > 0) {                                 // sliding on the tarmac, then back on
    q.crashed -= dt; drop(q, dt);
    q.v = Math.max(0, q.v - 13 * dt);
    q.s += q.v * dt;
    q.d = clamp(q.d, -RAIL + .8, BANK - .6);
    if (q.crashed <= 0) {
      Object.assign(q, { crashed: 0, d: LANE_CENTRE, psi: 0, v: 5, slide: 0, lean: 0, steer: 0, tuck: 0 });
      events.push({ type: 'respawn' });
    }
    return events;
  }

  // body position
  q.steer = damp(q.steer, input.steer, input.steer ? 7 : 9, dt);
  const air = airborne(q), wantSlide = input.slide && q.v > P.minSlide && !air;
  if (wantSlide && q.slide < .05) {
    q.slideDir = Math.sign(input.steer || Math.round(q.steer) || track.curvature(q.s + 12) || 1);
  } else if (wantSlide && input.steer) q.slideDir = Math.sign(input.steer);
  q.slide = clamp(q.slide + (wantSlide ? 4.2 : -3.4) * dt, 0, 1);
  q.tuck = damp(q.tuck, input.up && !wantSlide && q.v > 7 ? 1 : 0, 5, dt);
  q.push = damp(q.push, input.up && q.v <= 7 && !air ? 1 : 0, 8, dt);
  q.brake = damp(q.brake, input.down && !air ? 1 : 0, 8, dt);

  // forwards: gravity along the slope against air, wheels, slides and gravel
  q.offRoad = Math.abs(q.d) > ASPHALT;
  let a = P.g * Math.sin(Math.atan(track.grade(q.s))) * P.gain - P.roll;
  a -= lerp(P.drag, P.dragTuck, q.tuck) * q.v * q.v * (1 - .42 * q.draft) / q.pace;
  if (q.boost > 0) { q.boost = Math.max(0, q.boost - dt); a += 3.6; }
  if (q.nitro > 0) { q.nitro = Math.max(0, q.nitro - dt); a += P.nitro; }
  a -= P.scrub * q.slide + 5 * q.brake;
  a += 2.8 * q.push;
  if (q.offRoad && !air) a -= 3 + q.v * .28;
  q.v = Math.max(1.2, q.v + a * dt);
  q.topSpeed = Math.max(q.topSpeed, q.v);

  // sideways: how fast you can turn is grip divided by speed
  const cap = lerp(P.grip * lerp(1, P.tuckGrip, q.tuck), P.slideGrip, q.slide) * (q.offRoad ? .7 : 1);
  const yawCap = Math.min(P.yawMax, cap / Math.max(q.v, 1));
  const yaw = air ? 0 : q.steer * yawCap;                // nothing to steer against in the air
  const k = track.curvature(q.s);
  const ds = q.v * Math.cos(q.psi) / Math.max(.3, 1 - k * q.d);
  const hold = 1 - Math.min(1, Math.abs(q.steer) * 2);  // hands off: board drifts back to straight
  q.psi += (yaw - k * ds * .72 - q.psi * (.35 + .9 * hold)) * dt;
  q.psi = clamp(q.psi, -.85, .85);
  q.s += ds * dt;
  q.d += q.v * Math.sin(q.psi) * dt;
  q.lean = damp(q.lean, clamp(yaw * q.v / P.g, -1.1, 1.1), 8, dt);

  events.push(...stepAir(q, input, dt, track, cars)); if (q.crashed) return events;

  // slide scoring, banked when the slide ends
  if (q.slide > .5 && !q.offRoad) {
    q.slideRun += q.v * dt; q.slidePts += q.v * dt * (4 + q.v * .5);
  } else if (q.slideRun > 0 && q.slide < .3) {
    if (q.slideRun > 4) {
      const pts = Math.round(q.slidePts);
      trick(q, pts); q.best = Math.max(q.best, q.slideRun);
      events.push({ type: 'slide', metres: q.slideRun, pts });
    }
    q.slideRun = q.slidePts = 0;
  }
  if (q.chain && q.slide < .3 && (q.hold -= dt) <= 0) bank(q, events);   // the clock waits while you slide
  q.score += q.v * dt * (q.tuck > .5 ? .8 : .35);

  // rail and bank
  const lo = -RAIL + .45, hi = BANK - .3;
  if (q.d < lo || q.d > hi) {
    const hit = Math.abs(q.v * Math.sin(q.psi));
    q.d = clamp(q.d, lo, hi);
    if (hit > P.crashSide && !q.h) return events.concat(knock(q, q.d < 0 ? 'rail' : 'bank'));
    if (hit > .8) events.push({ type: 'scrape' });
    q.psi = (q.d < 0 ? 1 : -1) * Math.min(.12, Math.abs(q.psi) * .4);
    q.v *= hit > .8 ? .86 : 1;
  }

  // traffic
  for (const c of cars) {
    const gap = Math.abs(c.s - q.s), side = Math.abs(c.d - q.d); if (c === q.on || c === q.above) continue;
    if (!airborne(q) && gap < CAR.halfLen + .4 && side < CAR.halfWid + .3) return events.concat(knock(q, 'car'));
    if (!q.near.has(c) && gap < CAR.halfLen && side < CAR.halfWid + 1.5) {
      q.near.add(c); trick(q, COMBO.near);
      events.push({ type: 'near', pts: COMBO.near });
    }
  }

  if (q.s >= track.finish) { bank(q, events); q.finished = true; q.score = Math.round(q.score); events.push({ type: 'finish' }); }
  return events;
}

export function knock(q, into) {
  q.crashed = P.crashTime; q.crashes++; q.slideRun = q.slidePts = 0;
  q.score = Math.max(0, q.score - 200);
  const lost = Math.round(q.pot * multiplier(q)); q.chain = q.pot = q.hold = q.boost = q.nitro = q.charge = 0;
  if (into === 'car') q.v *= .3;
  return [{ type: 'crash', into, lost }];
}

// Cars drive themselves. Oncoming traffic keeps to the left lane, slow cars to ours.
// q leads the race; last is the rider furthest back (solo: also you).
// The car you will run into within three seconds if nobody steers, or null.
export function carAhead(q, cars) {
  let first = null, soon = 3;
  for (const c of cars) { const gap = c.s - q.s, t = gap / (q.v - c.v); if (gap > 0 && t > 0 && t < soon && Math.abs(c.d - q.d) < 1.75) { first = c; soon = t; } }
  return first;
}

// most: cars around you at once.
export function stepTraffic(cars, q, dt, track, rand, last = q, most = 4) {
  for (const c of cars) c.s += c.v * dt;
  for (let i = cars.length - 1; i >= 0; i--) if (cars[i].s < last.s - 40 || cars[i].s > q.s + 420) cars.splice(i, 1);
  const far = cars.reduce((m, c) => Math.max(m, c.s), q.s), here = cars.filter(c => c.s >= q.s - 40).length;
  if (here < most && far < q.s + 230 && q.s + 330 < track.length) {
    const oncoming = rand() < .93;
    cars.push({
      id: Math.floor(rand() * 1e9), s: q.s + 260 + rand() * 70, d: oncoming ? -1.85 : 1.85,
      v: oncoming ? -(9 + rand() * 4) : 10 + rand() * 2, tint: Math.floor(rand() * 4),
    });
  }
}

// A plain driver used by the tests and by ?auto=1, so the game can watch its own run.
export function autopilot(q, track, cars = [], riders = []) {
  let want = q.line, block = 0, busy = false;
  const side = d => cars.some(c => Math.sign(c.d) === d && c.s > q.s - 5
    && c.s - q.s < (c.v < 0 ? 22 + (q.v - c.v) * 2.4 : 24));
  for (const c of cars) {
    const gap = c.s - q.s;
    if (c.d < 0 || gap < -8 || gap > 18 + (q.v - c.v) * 3) continue;
    busy = true;
    want = !side(-1) ? -2.1 : 4.0;                       // overtake, or squeeze by on the edge
    if (side(-1) && gap > 5 && q.v > c.v + 5) block = 1;  // no way through yet: ease off
  }
  if (!busy) for (const r of riders) {                               // go round slower skaters
    const gap = r.s - q.s;
    if (r === q || r.finished || gap < -.5 || gap > 9 || Math.abs(r.d - want) > 1.1) continue;
    if (r.crashed || r.v < q.v + .5) want = clamp(r.d + (r.d > 2.2 ? -1.35 : 1.35), .5, 4);  // stay in our lane
  }
  const k = track.curvature(q.s + q.v * .3);
  let tight = 0;
  for (let a = 0; a < q.v * 1.3; a += 4) tight = Math.max(tight, Math.abs(track.curvature(q.s + a)));
  const aim = clamp((want - q.d) * .13, -.3, .3);
  const need = k * q.v * .72 + (aim - q.psi) * 3.2;      // yaw rate we would like
  const steer = clamp(need / Math.min(P.yawMax, P.grip / Math.max(q.v, 1)), -1, 1);
  const safe = tight > .004 ? Math.sqrt(P.grip * .8 / tight) * q.bold : 99;
  const slide = Math.abs(k) > .008 && q.v > safe * .95 && Math.sign(steer) === Math.sign(k);
  const jump = q.h > 0 && !q.stunt && !q.did.length && airborne(q) && airtime(q) > .95;   // thrown up by a ramp: time to show off
  return { steer: slide ? steer * .75 : steer, ...(jump && { jump }), up: !block && q.v < safe, down: !!block || (!slide && q.v > safe * 1.3), slide };
}
