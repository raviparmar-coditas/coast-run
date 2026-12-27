// Racing the others: who is ahead, slipstream, bumping shoulders, overtakes. Kicks are in fight.js.
// Rivals ride with exactly the same physics as you, steered by the autopilot.
import { clamp, damp } from './track.js';
import { newRide, step, autopilot, trick } from './physics.js';
import { chase, stepFight, fightOwn, fightRivals } from './fight.js';
import { stepBoost } from './boost.js';
import { apart } from './air.js';
import { LEVELS, levelId } from './levels.js';

export const NAMES = ['Kai', 'Mara', 'Juno', 'Theo', 'Remy'];
// pace: how slippery they are through the air. bold: how fast they dare take a bend. line: where on the road they like to be.
// mean: how soon they kick you unprovoked (0: only if you kick them first)
const FIELD = [
  { pace: .90, bold: .93, line: .9 }, { pace: .97, bold: .97, line: 3.0 }, { pace: 1.04, bold: 1.0, line: 1.4 },
  { pace: 1.11, bold: 1.03, line: 2.7, mean: .35 }, { pace: 1.20, bold: 1.07, line: 2.0, mean: .5 },
];
// How a rival fights on this level (see fight.js). On Normal nothing is set: then the plain rules hold.
export const ruled = level => { const id = levelId(level), { angry, sting, tell, harm } = LEVELS[id]; return id === 'normal' ? {} : { angry, sting, tell, harm }; };
export const DRAFT = { near: 1.2, far: 10, side: 1.0, fill: 1.3, boost: 1.7 };

export function makeRivals(track, rand, level) {
  const id = levelId(level), L = LEVELS[id];
  return FIELD.map((f, i) => Object.assign(newRide(track), {
    name: NAMES[i], ai: true, kit: i + 1, ...f, base: f.pace * L.pace * (1 + (rand() - .5) * .08), bold: f.bold * L.bold, mean: Math.max(L.mean[0], (f.mean ?? 0) * L.mean[1]), wait: L.wait, chase: L.chase, ...ruled(id), s: track.start + 6 + i * 5, d: f.line, home: f.line, ahead: true, beaten: false,
  }));
}

export const place = (q, rivals) => 1 + rivals.filter(r => q.finished ? r.finished && r.time < q.time : r.finished || r.s > q.s).length;

// Slipstream: tuck in behind someone.
function slip(a, all, dt) {
  const wake = !a.finished && !a.crashed && a.v > 8 && all.some(b => b !== a && !b.crashed && !b.away
    && b.s - a.s > DRAFT.near && b.s - a.s < DRAFT.far && Math.abs(b.d - a.d) < DRAFT.side);
  a.draft = damp(a.draft, wake ? 1 : 0, wake ? 5 : 2.5, dt);
  a.wake = wake;
}
// Pull out with a full charge and you get slung past.
function sling(q, dt) {
  let slung = false;
  if (q.wake) q.charge = Math.min(1, q.charge + dt / DRAFT.fill);
  else if (q.charge > 0) {
    if (q.charge >= 1 && !q.crashed && !q.finished) { q.boost = DRAFT.boost; slung = true; }
    q.charge = 0;
  }
  return slung ? [{ type: 'sling' }] : [];
}
// How far a gets pushed sideways this step by riding shoulder to shoulder with b. b gets the opposite.
function shoulder(a, b, dt) {
  const dd = a.d - b.d;
  if (a.crashed || b.crashed || a.away || b.away || apart(a, b) || Math.abs(a.s - b.s) > 1.1 || Math.abs(dd) > .8) return 0;
  // Two devices never quite agree where the riders are. Almost on the same spot, each could push its own rider the
  // same way for ever, so names decide who goes left. (Solo has no ids and needs none.)
  const left = a.id && b.id && Math.abs(dd) < .35 ? a.id < b.id : dd < 0;
  return (left ? -1 : 1) * (.8 - Math.abs(dd)) * Math.min(.5, 7 * dt);
}
function bump(q, b) {
  if (q.bumpWait || q.finished) return [];
  q.bumpWait = 1; q.v *= .97; return [{ type: 'bump', name: b.name }];
}
function overtakes(q, others) {
  const events = [];
  if (!q.finished) for (const r of others) {
    if (r.ahead && q.s > r.s + 1.5) {
      r.ahead = false;
      const pts = r.beaten ? 50 : 200; r.beaten = true;
      trick(q, pts); events.push({ type: 'pass', name: r.name, pts });
    } else if (!r.ahead && r.s > q.s + 1.5) { r.ahead = true; events.push({ type: 'passed', name: r.name }); }
  }
  return events;
}
// A light elastic band, so there is usually someone to race.
const band = (r, q) => { r.pace = r.base * (1 + clamp((q.s - r.s) / 900, -(r.wait ?? .16), r.chase ?? .16)); };

// Solo: you and the rivals, all on this device.
export function stepRace(q, rivals, input, dt, track, cars, cans = []) {
  const all = [q, ...rivals];
  for (const a of all) slip(a, all, dt);
  const events = sling(q, dt);
  events.push(...step(q, input, dt, track, cars));
  for (const r of rivals) { band(r, q); step(r, chase(r, q, autopilot(r, track, cars, all)), dt, track, cars); }

  q.bumpWait = Math.max(0, (q.bumpWait ?? 0) - dt);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j], push = shoulder(a, b, dt); if (!push) continue;
    a.d += push; b.d -= push;
    if (a === q) events.push(...bump(q, b));
  }

  events.push(...stepFight(q, rivals, input, dt));
  events.push(...stepBoost(q, input, cans, events));
  events.push(...overtakes(q, rivals));
  return events;
}

// Shared race, on each device: only your own rider. The others are where the network says, and are never
// changed here. Kicks that land and canisters you touch come back as 'strike' and 'grab', for the server to judge.
export function stepOwn(q, others, input, dt, track, cars, cans = []) {
  slip(q, [q, ...others], dt);
  const events = sling(q, dt);
  events.push(...step(q, input, dt, track, cars));
  q.bumpWait = Math.max(0, (q.bumpWait ?? 0) - dt);
  for (const b of others) { const push = shoulder(q, b, dt); if (push) { q.d += push; events.push(...bump(q, b)); } }
  events.push(...fightOwn(q, others, input, dt));
  events.push(...stepBoost(q, input, cans, events, true));
  events.push(...overtakes(q, others));
  return events;
}

// Shared race, on the server: only the computer rivals. humans are never changed here.
export function stepRivals(rivals, humans, dt, track, cars) {
  const all = [...humans, ...rivals], there = humans.filter(h => !h.away);
  for (const r of rivals) slip(r, all, dt);
  for (const r of rivals) {
    const near = there.reduce((m, h) => !m || Math.abs(h.s - r.s) < Math.abs(m.s - r.s) ? h : m, null), foe = there.includes(r.enemy) ? r.enemy : near, plan = autopilot(r, track, cars, all.filter(a => !a.away));
    if (near) band(r, near);
    step(r, foe ? chase(r, foe, plan) : plan, dt, track, cars);
  }
  for (let i = 0; i < rivals.length; i++) {
    const a = rivals[i];
    for (const h of humans) a.d += shoulder(a, h, dt);
    for (const b of rivals.slice(i + 1)) { const push = shoulder(a, b, dt); a.d += push; b.d -= push; }
  }
  return fightRivals(rivals, there, dt);
}
