// The super attack: hits and blocks fill it, and then one swing floors everybody near you.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack, mulberry } from '../src/track.js';
import { newRide } from '../src/physics.js';
import { makeRivals, stepRace, stepOwn } from '../src/race.js';
import { SUPER, around, incoming } from '../src/fight.js';
import { makeShared } from '../server/shared.js';
import { pack, unpack } from '../src/wire.js';
const track = buildTrack(), DT = 1 / 120, idle = { steer: 0, up: false, down: false, slide: false, kick: false }, hit = { ...idle, kick: true }, of = (l, t) => l.filter(e => e.type === t);
const flat = { ...track, grade: () => .03, curvature: () => 0, finish: 1e9, length: 1e9, ramps: [] };
// You with rivals at [metres ahead, metres to the right], who keep their places until they fall.
function crowd(places, power = SUPER.hits, who = 'ren') {
  const q = Object.assign(newRide(flat), { s: 200, d: 0, line: 0, v: 14, who, power }), rivals = makeRivals(flat, mulberry(1)).slice(0, places.length).map(r => Object.assign(r, { who: 'bones', mean: 0 }));
  const run = (secs, input = idle) => { const seen = []; for (let t = 0; t < secs; t += DT) { rivals.forEach((r, i) => { if (!r.crashed) Object.assign(r, { s: q.s + places[i][0], d: q.d + places[i][1], v: q.v, psi: 0, balance: 1 }); }); seen.push(...stepRace(q, rivals, input, DT, flat, [])); } return seen; };
  return { q, rivals, run };
}
test('six landed hits fill it, and you hear when it is full', () => {
  const { q, run } = crowd([[0, 1.2]], 0); let seen = [], n = 0; for (let i = 0; i < 40 && q.power < SUPER.hits; i++) { const now = run(.25, hit); seen.push(...now); n += of(now, 'kick').length + of(now, 'down').length + of(now, 'block').length; assert.ok(q.power <= SUPER.hits); }
  assert.equal(n, SUPER.hits); assert.equal(of(seen, 'charged').length, 1); assert.equal(of(seen, 'super').length, 0);
});
test('full: one swing floors everyone near you, in front, behind and on both sides, and nobody further off', () => {
  const { q, rivals, run } = crowd([[0, 1.3], [4, -1.5], [-4, 2], [SUPER.long + 3, 0]]), seen = run(1.2, hit);
  assert.equal(of(seen, 'super').length, 1); assert.equal(of(seen, 'super')[0].count, 3); assert.equal(of(seen, 'down').length, 3); assert.equal(q.downs, 3); assert.deepEqual(rivals.map(r => r.crashes), [1, 1, 1, 0]); assert.equal(q.power, 0, 'and it is used up');
});
test('nobody near: an ordinary swing, and the power stays', () => { const { q, run } = crowd([[20, 0]]), seen = run(1, hit); assert.equal(of(seen, 'super').length, 0); assert.ok(of(seen, 'miss').length > 0); assert.equal(q.power, SUPER.hits); });
test('a fall does not take it away, and it does not go off while you lie there', () => { const { q, run } = crowd([[0, 1.3]]); q.crashed = 1; assert.equal(of(run(.5, hit), 'super').length, 0); assert.equal(q.power, SUPER.hits); });
test('whoever is high above is spared', () => { const { q, rivals, run } = crowd([[0, 1.3]]); run(DT); rivals[0].h = 2; assert.equal(around(q, rivals).length, 0); rivals[0].h = 0; assert.equal(around(q, rivals).length, 1); });
test('it cannot be blocked, so nothing asks you to', () => { const { q, rivals } = crowd([[0, 1.3]]); Object.assign(q, { swing: .1, form: 3, kickSide: 1 }); assert.ok(!incoming(q, rivals[0])); });
test('blocking fills it too', () => { const { q, rivals: [r], run } = crowd([[0, 1.2]], 1); Object.assign(r, { swing: .35, kickSide: -1, tell: .6, aimed: q }); const seen = run(.5, hit); assert.equal(of(seen, 'block').length, 1); assert.ok(q.power >= 2); });
test('others see it coming', () => assert.equal(unpack(pack({ ...newRide(track), form: 3, swing: .2 })).form, 3));

// ---- friends
function shared() {
  const g = makeShared({ track, rand: mulberry(3), players: [{ id: 'ann', name: 'Ann', kit: 0, who: 'ren' }, { id: 'bob', name: 'Bob', kit: 1, who: 'volt' }, { id: 'cat', name: 'Cat', kit: 2, who: 'riko' }], goAt: 10 }), at = (s, d, more = {}) => pack({ ...newRide(track), s, d, v: 12, ...more });
  const all = (n, s = 300) => { g.state('ann', at(s, 1), n, n); g.state('bob', at(s + 1, 2), n, n); g.state('cat', at(s + 60, 1), n, n); g.step(n); };
  for (let n = 10.25; n < 30; n += .25) all(n); return { g, at, all };
}
test('friends: the server counts your hits itself, and says who was floored', () => {
  const { g, all } = shared(); all(30); assert.deepEqual(g.blast('ann', 30, 30), [], 'not earned yet');
  let now = 30; for (let i = 0; i < SUPER.hits; i++) { now += 1.6; all(now); assert.equal(g.strike('ann', 'bob', 1, now, now).length, 1); }
  now += 1.6; all(now); const [m] = g.blast('ann', now, now); assert.equal(m.t, 'blast'); assert.equal(m.a, 'ann'); assert.ok(m.hit.includes('bob')); assert.ok(!m.hit.includes('cat')); now += 2; all(now); assert.deepEqual(g.blast('ann', now, now), [], 'once');
});
test('friends: your own device only asks', () => { const { q, rivals } = crowd([[0, 1.3]]); Object.assign(rivals[0], { s: q.s, d: 1.3 }); const seen = []; for (let t = 0; t < .8; t += DT) { rivals[0].s = q.s; seen.push(...stepOwn(q, rivals, hit, DT, flat, [], [])); } assert.equal(of(seen, 'blast').length, 1); assert.equal(rivals[0].crashes, 0); });
