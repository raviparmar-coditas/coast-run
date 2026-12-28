// The booster: a tank you fill by riding well or by picking up blue canisters, and burn for speed.
// Only people have one, not the computer rivals. How hard it pushes is P.nitro in physics.js.
import { clamp } from './track.js';
import { COURSES, courseId } from './courses.js';

export const B = {
  max: 3, secs: 2,                                     // boosts the tank holds, and how long one lasts
  long: 1.2, wide: 1.0,                                // how close you must ride to a canister, along and across, metres
  earn: { down: .5, near: .25, block: .2, kick: .15, slide: .012, slideMax: .3, over: .3, roof: .25, launch: .1, stunt: .001, stuntMax: .5 },   // parts of a boost. slide: per metre, stunt: per point
};

// Where the canisters lie on each road is in courses.js.
export const placeCans = track => COURSES[courseId(track?.id)].cans.map(([s, d]) => ({ s, d, taken: false }));

const worth = e => e.type === 'slide' ? Math.min(B.earn.slideMax, e.metres * B.earn.slide) : e.pts === 0 ? 0 : e.type === 'stunt' ? Math.min(B.earn.stuntMax, e.pts * B.earn.stunt) : B.earn[e.type] ?? 0;

export const fill = (q, x) => { q.tank = clamp(q.tank + x, 0, B.max); };
export const earn = (q, e) => fill(q, worth(e));

// Call after everything else has moved. news: what has happened to you in this step.
// ask: in a shared race you do not take a canister, you ask the server for it.
export function stepBoost(q, input, cans, news, ask = false) {
  if (q.crashed || q.finished) return [];
  const events = [];
  for (const e of news) earn(q, e);
  if (q.tank < B.max) for (const [i, c] of cans.entries()) {
    if (c.taken || c.asked || q.h > 1.3 || Math.abs(c.s - q.s) >= B.long || Math.abs(c.d - q.d) >= B.wide) continue;
    if (ask) { c.asked = true; events.push({ type: 'grab', i }); } else { c.taken = true; fill(q, 1); events.push({ type: 'can' }); }
    break;
  }
  if (input.boost && !q.nitro) {
    if (q.tank >= 1) { q.tank--; q.nitro = B.secs; events.push({ type: 'boost' }); } else events.push({ type: 'empty' });
  }
  return events;
}
