import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack } from '../src/track.js';
import { newRide, step, CAR } from '../src/physics.js';
import { J, STUNTS } from '../src/air.js';
import { COURSES } from '../src/courses.js';
import { target } from '../src/fight.js';
import { pack, unpack } from '../src/wire.js';
import { recorder, ghostAt, valid } from '../src/ghost.js';

const track = buildTrack(), DT = 1 / 120, road = { ...track, grade: () => .06, curvature: () => 0, finish: 1e9, length: 1e9, ramps: [] };
const idle = { steer: 0, up: false, down: false, slide: false }, of = (seen, type) => seen.filter(e => e.type === type);
const rider = (v = 16) => Object.assign(newRide(track), { v, s: 300 });
// plan(t): what is pressed at second t. A press lasts one step.
function ride(q, secs, plan = () => ({}), { cars = [], on = road } = {}) {
  const seen = []; let top = 0; for (let i = 0; i < secs / DT; i++) { for (const c of cars) c.s += c.v * DT; seen.push(...step(q, { ...idle, ...plan(i * DT, i) }, DT, on, cars)); top = Math.max(top, q.h); } return { seen, top };
}
const press = (...times) => (t, i) => ({ jump: times.some(x => Math.round(x / DT) === i) });
const car = (gap, v, d = 1.8) => ({ id: 1, s: 300 + gap, d, v });

test('a jump goes higher than a car roof and comes down again in about a second', () => {
  const q = rider(), { top, seen } = ride(q, 2, press(.1)); assert.ok(top > J.roof + .1 && top < 2.4, `${top}`); assert.equal(q.h, 0); assert.equal(of(seen, 'jump').length, 1); assert.equal(of(seen, 'land').length, 1); assert.equal(q.crashed, 0);
});
test('nobody can jump twice in the air, or while lying on the road', () => {
  const q = rider(); q.crashed = 1; assert.equal(of(ride(q, .5, press(.1)).seen, 'jump').length, 0);
  const a = rider(), b = rider(); assert.ok(Math.abs(ride(a, 2, press(.1)).top - ride(b, 2, press(.1, .3)).top) < 1e-9);
});
test('over an oncoming car: points, no crash. Too late: crash', () => {
  const q = rider(), c = car(20, -11), { seen } = ride(q, 2, press(.25), { cars: [c] }); assert.equal(q.crashes, 0); assert.equal(of(seen, 'over').length, 1); assert.ok(q.pot > 0 || q.score > 100);
  const w = rider(); ride(w, 2, press(.62), { cars: [car(20, -11)] }); assert.equal(w.crashes, 1); const n = rider(); ride(n, 2, () => ({}), { cars: [car(20, -11)] }); assert.equal(n.crashes, 1);
});
test('landing on a roof: you ride along it, and can jump off it even higher', () => {
  const q = rider(14), c = car(13, 10), plan = (t, i) => ({ jump: Math.round(.9 / DT) === i }); let stood = 0, high = 0, off = false; const seen = [];
  for (let i = 0; i < 6 / DT; i++) { c.s += c.v * DT; const jump = (!stood && c.s - q.s < 5.5 && !q.h) || (stood > .15 && !off); if (stood > .15 && q.on) off = true; seen.push(...step(q, { ...idle, jump }, DT, road, [c])); if (q.on) { stood += DT; assert.ok(q.h >= J.hood && q.h <= J.roof); } high = Math.max(high, q.h); }
  assert.ok(stood > .1, 'stood on it'); assert.equal(of(seen, 'roof').filter(e => e.pts).length, 1, 'one car pays once'); assert.equal(of(seen, 'launch').length, 1); assert.ok(high > J.roof + 1.5); assert.equal(q.crashes, 0); assert.equal(q.h, 0);
});
test('rolling off the end of a roof just drops you back on the road', () => {
  const q = rider(16), c = car(0, 6); q.h = J.roof + .1; q.vh = -.1; ride(q, 3, () => ({}), { cars: [c] }); assert.equal(q.crashes, 0); assert.equal(q.h, 0); assert.equal(q.on, null);
});
test('each stunt can be finished in one jump, and pays when you land', () => {
  for (const [hold, id] of [[{}, 1], [{ up: true }, 1], [{ steer: 1 }, 2], [{ steer: -1 }, -2], [{ slide: true }, 3], [{ down: true }, 4]]) {
    const q = rider(), kinds = new Set(), seen = []; for (let i = 0; i < 1.6 / DT; i++) { const t = i * DT; seen.push(...step(q, { ...idle, ...(t > .2 ? hold : {}), jump: i === 12 || i === 26 }, DT, road)); if (q.stunt) kinds.add(q.stunt); }
    assert.deepEqual([...kinds], [id]); assert.equal(q.crashes, 0, STUNTS[Math.abs(id)].name); assert.deepEqual(of(seen, 'stunt').map(e => [e.names, e.pts]), [[[STUNTS[Math.abs(id)].name], STUNTS[Math.abs(id)].pts]]);
  }
});
test('landing in the middle of a stunt hurts', () => { const q = rider(), { seen } = ride(q, 1.6, (t, i) => ({ jump: i === 12 || i === 72, down: i > 60 })); assert.equal(q.crashes, 1); assert.equal(of(seen, 'crash')[0].into, 'land'); assert.equal(q.stunt, 0); });
test('a stunt started a little late turns faster and is just done in time', () => { const q = rider(), { seen } = ride(q, 1.6, (t, i) => ({ jump: i === 12 || i === 58, down: i > 50 })); assert.equal(q.crashes, 0); assert.equal(of(seen, 'stunt').length, 1); });
test('a quick tap keeps its stunt, even while another one is still turning', () => { const q = rider(), { seen } = ride(q, 1.6, (t, i) => i === 12 ? { jump: true } : i === 20 ? { jump: true } : i === 60 ? { jump: true, trick: 3 } : {}); assert.deepEqual(of(seen, 'trick').map(e => e.id), [1, 3]); assert.equal(q.crashes, 0); });
test('a press much too late to finish a stunt does not start one', () => { const q = rider(), { seen } = ride(q, 1.6, (t, i) => ({ jump: i === 12 || i === 95, down: i > 60 })); assert.equal(q.crashes, 0); assert.equal(of(seen, 'trick').length, 0); });
test('two stunts in one jump add up, the same one again counts half', () => {
  const two = (...at) => { const q = rider(), n = at.map(x => Math.round(x / DT)); return of(ride(q, 1.6, (t, i) => ({ jump: n.includes(i) })).seen, 'stunt')[0]; };
  const e = two(.1, .2, .68); assert.deepEqual(e.names, ['Kickflip', 'Kickflip']); assert.equal(e.pts, STUNTS[1].pts * 1.5);
});
test('a ramp throws you up without a button, further when you are faster', () => {
  const on = { ...road, ramps: [{ s: 310, d: 3.5 }] }, go = (v, d) => { const q = Object.assign(rider(v), { d, line: d }); const r = ride(q, 3, () => ({}), { on }); assert.equal(q.crashes, 0); return r; };
  assert.ok(go(12, 3.5).top > 1.6); assert.ok(go(22, 3.5).top > go(12, 3.5).top + .5); assert.ok(go(22, 3.5).top < 4.2); assert.equal(go(16, 1.8).top, 0, 'beside it nothing happens');
});
test('every road has ramps, on straights, clear of the canisters', () => {
  for (const id of Object.keys(COURSES)) { const t = buildTrack(id); assert.ok(t.ramps.length >= 3, `${id} has ${t.ramps.length}`); for (const r of t.ramps) { assert.ok(r.s > 120 && r.s < t.finish - 60); for (let u = 0; u < 45; u += 5) assert.ok(Math.abs(t.curvature(r.s + u)) < .011, `${id} bends after ${r.s}`); for (const [a, b] of COURSES[id].arches ?? []) assert.ok(r.s > b || r.s < a - 35, `${id}: rock over the ramp at ${r.s}`); for (const [s, d] of COURSES[id].cans) assert.ok(Math.abs(s - r.s) > 12 || Math.abs(d - r.d) > 1.9); } }
});
test('a fall in the air ends on the road', () => { const q = rider(); q.h = 1.4; q.crashed = 1.9; ride(q, 1); assert.equal(q.h, 0); });
test('a weapon does not reach someone high above', () => { const q = Object.assign(rider(), { who: 'riko' }), r = Object.assign(rider(), { d: q.d + 1.2 }); assert.equal(target(q, [r]), r); r.h = 1.6; assert.equal(target(q, [r]), undefined); });
test('the others see your jump and your stunt', () => { const o = unpack(pack({ ...rider(), h: 1.23, vh: -2.5, stunt: -2, spun: .5 })); assert.ok(Math.abs(o.h - 1.23) < .01 && Math.abs(o.vh + 2.5) < .03 && o.stunt === -2 && o.spun === .5); });
test('ghosts remember jumps, and ghosts from before still ride', () => {
  const rec = recorder(), q = rider(); for (let i = 0; i < 3 / DT; i++) { step(q, { ...idle, jump: i === 60 || i === 80 }, DT, road); rec.add(q); } const g = rec.done(q); assert.ok(valid(g)); assert.ok(ghostAt(g, .8).h > 1); assert.equal(ghostAt(g, .8).stunt, 1); assert.equal(ghostAt(g, 2.5).h, 0);
  const wide = g.data.length / g.n, old = { time: g.time, data: Array.from({ length: wide }, (_, i) => g.data.slice(i * g.n, i * g.n + 12)).flat() }; assert.ok(valid(old)); assert.equal(ghostAt(old, 1).h, 0); assert.ok(Math.abs(ghostAt(old, 1).s - ghostAt(g, 1).s) < 1e-9); assert.ok(!valid({ ...g, n: 7 }));
});
test('hopping on and off one car pays once', () => { const q = rider(), c = car(0, 16); q.h = J.roof + .1; const { seen } = ride(q, 8, (t, i) => ({ jump: i % 200 === 60 }), { cars: [c] }); assert.ok(of(seen, 'roof').length > 1); assert.equal(of(seen, 'roof').filter(e => e.pts).length, 1); assert.equal(of(seen, 'launch').filter(e => e.pts).length, 1); });
