import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack } from '../src/track.js';
import { newRide, autopilot } from '../src/physics.js';
import { makeRivals, stepOwn, stepRivals } from '../src/race.js';
import { F, strike } from '../src/fight.js';

const track = buildTrack(), DT = 1 / 120, road = { ...track, grade: () => .08, curvature: () => 0, finish: 1e9, length: 1e9 };
const idle = { steer: 0 }, of = (l, t) => l.filter(e => e.type === t);
const rider = (id, d, v = 15) => Object.assign(newRide(track), { id, name: id, d, v });
const own = (q, others, input, secs, cans = []) => { const seen = []; for (let i = 0; i < secs / DT; i++) seen.push(...stepOwn(q, others, input, DT, road, [], cans)); return seen; };
const rivals = (list, humans, secs, each = () => {}) => { const seen = []; for (let i = 0; i < secs / DT; i++) { each(); seen.push(...stepRivals(list, humans, DT, road, [])); } return seen; };
const pin = (r, q, side) => () => { if (!r.crashed) { r.s = q.s; r.d = q.d + side; r.v = q.v; r.psi = 0; } };

test('your kick on another person is a claim, not a result', () => {
  const q = rider('me', 0), b = rider('ann', 1.2), seen = own(q, [b], { ...idle, kick: true }, .1); b.s = q.s; seen.push(...own(q, [b], idle, .1));
  assert.deepEqual(of(seen, 'strike'), [{ type: 'strike', id: 'ann', side: 1 }]); assert.equal(b.balance, 1); assert.equal(q.chain, 0);
});
test('riding your own rider never moves the others', () => {
  const q = rider('me', 1), b = rider('ann', 1.4), was = JSON.stringify(b); own(q, [b], idle, .1); assert.equal(JSON.stringify(b), was); assert.ok(q.d < 1);
});
test('riders who are away cannot be kicked or bumped', () => {
  const q = rider('me', 1), b = Object.assign(rider('ann', 1.5), { away: true }), seen = own(q, [b], { ...idle, kick: true }, .2);
  assert.equal(of(seen, 'strike').length, 0); assert.equal(of(seen, 'bump').length, 0);
});
test('touching a canister asks for it once, and waits for the answer', () => {
  const q = rider('me', 1.8), cans = [{ s: q.s + 3, d: 1.8, taken: false }], seen = own(q, [], idle, .5, cans);
  assert.deepEqual(of(seen, 'grab'), [{ type: 'grab', i: 0 }]); assert.equal(q.tank, 1); assert.ok(!cans[0].taken);
});
test('three strikes floor someone', () => {
  const a = rider('ann', 0), b = rider('bob', 1); a.kickSide = 1; assert.deepEqual([strike(a, b), strike(a, b), strike(a, b)], [false, false, true]); assert.ok(b.shove > 0);
});
test('a rival takes revenge on whoever kicked it, not on the nearest person', () => {
  const r = makeRivals(track, () => .5)[0], a = rider('ann', 0), b = rider('bob', 2.4); r.id = 'r0';
  Object.assign(r, { grudge: F.grudge, enemy: b }); const seen = rivals([r], [a, b], 4, pin(r, a, 1.2));
  assert.ok(of(seen, 'strike').length >= 1); assert.ok(of(seen, 'strike').every(e => e.id === 'bob' && e.by === 'r0'));
});
test('rivals leave away and finished people alone', () => {
  for (const gone of [{ away: true }, { finished: true }]) { const r = makeRivals(track, () => .5)[4], a = Object.assign(rider('ann', 0), gone); r.id = 'r4'; assert.equal(of(rivals([r], [a], 4, pin(r, a, 1.2)), 'strike').length, 0); }
});
test('rivals ride on when no people are left', () => { const r = makeRivals(track, () => .5)[0], was = r.s; rivals([r], [], 2); assert.ok(r.s > was + 5); });

test('two riders squeezed against the hillside, on two devices, both get away', async () => {
  const { ahead } = await import('../src/wire.js'), a = rider('p3', 6.2, 5), b = rider('p6', 6.2, 5), LATE = 12, past = { p3: [], p6: [] }; b.s = a.s + .5; a.line = b.line = 3; a.psi = b.psi = -.23;
  const seen = x => { const h = past[x.id], old = h[Math.max(0, h.length - LATE)] ?? x; return { ...old, ...ahead(old, LATE * DT, road) }; };   // what the other device knows: a tenth of a second old, moved on
  for (let i = 0; i < 6 / DT; i++) { const va = seen(a), vb = seen(b); for (const [q, o] of [[a, vb], [b, va]]) { stepOwn(q, [o], autopilot(q, road, [], [q, o]), DT, road, []); past[q.id].push({ ...q }); } }
  assert.ok(a.d < 4.6 && b.d < 4.6, `still on the gravel at ${a.d.toFixed(1)} and ${b.d.toFixed(1)}`);
});
