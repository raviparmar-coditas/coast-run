// Racing the others: who is ahead, slipstream, bumping shoulders, overtakes. Kicks are in fight.js.
// Rivals ride with exactly the same physics as you, steered by the autopilot.
import { clamp, damp } from './track.js';
import { newRide, step, autopilot, trick } from './physics.js';
import { chase, stepFight } from './fight.js';
import { stepBoost } from './boost.js';

export const NAMES = ['Kai', 'Mara', 'Juno', 'Theo', 'Remy'];
// pace: how slippery they are through the air. bold: how fast they dare take a bend. line: where on the road they like to be.
// mean: how soon they kick you unprovoked (0: only if you kick them first)
const FIELD = [
  { pace: .90, bold: .93, line: .9 }, { pace: .97, bold: .97, line: 3.0 }, { pace: 1.04, bold: 1.0, line: 1.4 },
  { pace: 1.11, bold: 1.03, line: 2.7, mean: .35 }, { pace: 1.20, bold: 1.07, line: 2.0, mean: .5 },
];
export const DRAFT = { near: 1.2, far: 10, side: 1.0, fill: 1.3, boost: 1.7 };

export function makeRivals(track, rand) {
  return FIELD.map((f, i) => Object.assign(newRide(track), {
    name: NAMES[i], ...f, base: f.pace * (1 + (rand() - .5) * .08), s: track.start + 6 + i * 5, d: f.line, home: f.line, ahead: true, beaten: false,
  }));
}

export const place = (q, rivals) => 1 + rivals.filter(r => q.finished ? r.finished && r.time < q.time : r.finished || r.s > q.s).length;

export function stepRace(q, rivals, input, dt, track, cars, cans = []) {
  const all = [q, ...rivals];
  for (const a of all) {                               // slipstream: tuck in behind someone
    const wake = !a.finished && !a.crashed && a.v > 8 && all.some(b => b !== a && !b.crashed
      && b.s - a.s > DRAFT.near && b.s - a.s < DRAFT.far && Math.abs(b.d - a.d) < DRAFT.side);
    a.draft = damp(a.draft, wake ? 1 : 0, wake ? 5 : 2.5, dt);
    a.wake = wake;
  }
  const events = [];
  if (q.wake) q.charge = Math.min(1, q.charge + dt / DRAFT.fill);
  else if (q.charge > 0) {                             // pull out with a full charge and you get slung past
    if (q.charge >= 1 && !q.crashed && !q.finished) { q.boost = DRAFT.boost; events.push({ type: 'sling' }); }
    q.charge = 0;
  }

  events.push(...step(q, input, dt, track, cars));
  for (const r of rivals) {
    // a light elastic band, so there is usually someone to race
    r.pace = r.base * (1 + clamp((q.s - r.s) / 900, -.16, .16));
    step(r, chase(r, q, autopilot(r, track, cars, all)), dt, track, cars);
  }

  q.bumpWait = Math.max(0, (q.bumpWait ?? 0) - dt);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j], dd = a.d - b.d;
    if (a.crashed || b.crashed || Math.abs(a.s - b.s) > 1.1 || Math.abs(dd) > .8) continue;
    const push = (dd < 0 ? -1 : 1) * (.8 - Math.abs(dd)) * Math.min(.5, 7 * dt);
    a.d += push; b.d -= push;
    if (a === q && !q.bumpWait && !q.finished) { q.bumpWait = 1; q.v *= .97; events.push({ type: 'bump', name: b.name }); }
  }

  events.push(...stepFight(q, rivals, input, dt));
  events.push(...stepBoost(q, input, cans, events));

  if (!q.finished) for (const r of rivals) {
    if (r.ahead && q.s > r.s + 1.5) {
      r.ahead = false;
      const pts = r.beaten ? 50 : 200; r.beaten = true;
      trick(q, pts); events.push({ type: 'pass', name: r.name, pts });
    } else if (!r.ahead && r.s > q.s + 1.5) { r.ahead = true; events.push({ type: 'passed', name: r.name }); }
  }
  return events;
}
