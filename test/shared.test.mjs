import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack } from '../src/track.js';
import { newRide, step } from '../src/physics.js';
import { pack, unpack, ahead } from '../src/wire.js';
import { makeShared, R } from '../server/shared.js';

const track = buildTrack(), DT = 1 / 120, of = (l, t) => l.filter(e => e.t === t);
const make = (n = 2, goAt = 10) => makeShared({ players: ['ann', 'bob', 'cat', 'dan', 'eve', 'fay'].slice(0, n).map((id, kit) => ({ id, name: id, kit })), track, seed: 7, goAt });
const at = (o = {}) => pack({ ...newRide(track), s: 200, d: 1, v: 15, ...o });
function side(now = 20, b = {}) { const g = make(); g.state('ann', at(), now, now); g.state('bob', at({ d: 2.2, ...b }), now, now); g.step(now); return g; }

test('a rider survives the trip over the wire', () => {
  const q = { ...newRide(track), s: 123.456, d: -1.234, v: 20.5, psi: .1234, kickSide: -1, finished: true }, o = unpack(JSON.parse(JSON.stringify(pack(q))));
  assert.ok(Math.abs(o.s - q.s) < .01 && Math.abs(o.d - q.d) < .01 && o.kickSide === -1 && o.finished === true); assert.ok(JSON.stringify(pack(q)).length < 110);
});
test('nonsense is not a rider', () => {
  for (const bad of [null, 'x', {}, [], [1, 2], pack(newRide(track)).map(() => NaN), pack(newRide(track)).map(() => 1e9), [...pack(newRide(track)), 1], pack(newRide(track)).map(() => '1')]) assert.equal(unpack(bad), null);
});
test('guessing a fifth of a second ahead is close, bends included', () => {
  const q = newRide(track); q.v = 18; let worst = 0;
  for (let i = 0; i < 60 / DT; i++) { if (i % 60 === 0 && !q.crashed) { const g = ahead(q, .2, track), c = { ...q, near: new Set() }; for (let k = 0; k < .2 / DT; k++) step(c, { steer: 0 }, DT, track); if (!c.crashed) worst = Math.max(worst, Math.hypot(g.s - c.s, g.d - c.d)); } step(q, { steer: -q.d * .3 - q.psi * 3 + track.curvature(q.s) * q.v * 1.5 }, DT, track); }
  assert.ok(worst < .4, `${worst.toFixed(2)} m out`);
});
test('six on the grid, nobody on top of anybody, computers fill the gaps', () => {
  for (const n of [2, 4, 6]) { const g = make(n).grid('ann'); assert.equal(g.riders.length, 6); assert.equal(g.riders.filter(r => r.ai).length, 6 - n); assert.equal(new Set(g.riders.map(r => r.kit)).size, 6); assert.equal(new Set(g.riders.map(r => r.s + ':' + r.d)).size, 6); }
});
test('nobody on the grid stands between a rider and their camera', () => {
  const g = make(6).grid('ann').riders; for (const a of g) for (const b of g) if (a !== b) assert.ok(Math.abs(a.d - b.d) > 1.6 || Math.abs(a.s - b.s) >= 5, 'too close');
});
test('nothing moves before go', () => { const g = make(); assert.deepEqual(g.step(9.9), []); assert.ok(g.rivals.every(r => r.time === 0)); g.state('ann', at({ s: 900 }), 9.9, 9.9); assert.ok(g.humans[0].s < 40); });
test('a kick beside someone counts, and everyone hears', () => assert.deepEqual(side().strike('ann', 'bob', 1, 20, 20), [{ t: 'hit', a: 'ann', b: 'bob', side: 1, form: 0 }]));
test('kicks that do not count', () => {
  const no = (g, ...a) => assert.deepEqual(g.strike(...a), []);
  no(side(20, { s: 204 }), 'ann', 'bob', 1, 20, 20); no(side(20, { d: 4 }), 'ann', 'bob', 1, 20, 20); no(side(), 'ann', 'bob', -1, 20, 20);
  no(side(20, { crashed: 1 }), 'ann', 'bob', 1, 20, 20); no(side(20, { mercy: 2 }), 'ann', 'bob', 1, 20, 20); no(side(), 'ann', 'ann', 1, 20, 20); no(side(), 'ann', 'zed', 1, 20, 20); no(side(), 'ann', 'bob', 5, 20, 20); no(side(), 'ann', 'bob', 1, NaN, 20);
  const g = side(); g.strike('ann', 'bob', 1, 20, 20); no(g, 'ann', 'bob', 1, 20.3, 20.3);
});
test('reach is a little more generous than solo', () => assert.equal(side(20, { d: 3.2 }).strike('ann', 'bob', 1, 20, 20).length, 1));
test('a fall soon after your kick is your knockdown; a late one is not', () => {
  for (const [wait, n] of [[1, 1], [3, 0]]) { const g = side(); g.strike('ann', 'bob', 1, 20, 20); const news = g.state('bob', at({ crashed: 1.9 }), 20 + wait, 20 + wait); assert.equal(of(news, 'down').length, n); assert.equal(g.humans[0].downs, n); assert.equal(g.humans[1].crashes, 1); }
});
test('four hits floor a computer rival, credited to you', () => {
  const g = make(); g.step(10.1); const r = g.rivals[0], seen = [];
  for (let k = 0, now = 11; k < 4; k++, now += 1.3) { g.step(now); g.state('ann', at({ s: r.s, d: r.d - 1.2, v: r.v }), now, now); const hit = g.strike('ann', r.id, 1, now, now); assert.equal(hit.length, 1, `hit ${k}`); assert.equal(r.enemy.id, 'ann'); seen.push(...g.step(now + .05)); }
  assert.deepEqual(of(seen, 'down'), [{ t: 'down', by: 'ann', id: r.id }]);
});
test('everybody gets every canister, once', () => {
  const g = side(20, { s: 290, d: -1.9 }); assert.deepEqual(g.grab('ann', 0), [], 'too far away');
  g.state('ann', at({ s: 290, d: -1.9 }), 20.05, 20.05); assert.deepEqual(g.grab('ann', 0), [{ t: 'can', i: 0, by: 'ann' }]); assert.deepEqual(g.grab('ann', 0), [], 'one each');
  assert.deepEqual(g.grid('ann').taken, [0]); assert.deepEqual(g.grid('bob').taken, [], 'still there for bob after a dropout');
  assert.deepEqual(g.grab('bob', 0), [{ t: 'can', i: 0, by: 'bob' }]); assert.deepEqual(g.grab('bob', 0), []); assert.deepEqual(g.grid('bob').taken, [0]);
  for (const bad of ['0', 'length', 99, -1, .5, NaN, null, undefined, {}]) assert.deepEqual(g.grab('ann', bad), [], String(bad));
});
test('silence: faded after a second, back if they return, out after ten', () => {
  const g = side(); g.step(21.5); assert.ok(g.humans[0].away); g.state('ann', at(), 22, 22); assert.ok(!g.humans[0].away);
  let news = []; for (let n = 22; n < 33; n += .25) { g.state('bob', at({ s: 210 }), n, n); news.push(...g.step(n)); } assert.deepEqual(of(news, 'left'), [{ t: 'left', id: 'ann' }]); assert.ok(!g.snapshot().r.some(x => x[0] === 'ann')); assert.equal(g.board().at(-1).id, 'ann');
});
test('a finishing time is believed only if it fits the clock', () => {
  const g = side(130, { s: track.finish }); g.state('ann', at({ s: track.finish }), 130.01, 130.01); g.finish('ann', 119.8, 130); g.finish('bob', 60, 130.5);
  assert.equal(g.humans[0].time, 119.8); assert.equal(g.humans[1].time, 120.5); assert.ok(g.over(131)); assert.deepEqual(side().finish('ann', 10, 20), [], 'nowhere near the line');
});
test('stragglers get a minute', () => { const g = side(130, { s: track.finish }); g.finish('bob', 120, 130); assert.ok(!g.over(150)); assert.ok(g.over(190.1)); });
test('cars live from the leader to the last rider', () => {
  const g = make(), news = []; let s = 24;
  for (let n = 10; n < 60; n += .05) { s += .05 * 18; g.state('ann', at({ s }), n, n); g.state('bob', at({ s: Math.max(24, s - 400) }), n, n); news.push(...g.step(n)); for (const c of g.cars) assert.ok(c.s > Math.max(24, s - 400) - 60 && c.s < s + 440); }
  assert.ok(of(news, 'car').length > 5 && of(news, 'uncar').length > 0); assert.ok(g.cars.length < 40);
});
