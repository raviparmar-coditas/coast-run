// Weapons: what the F button does for every rider.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack, mulberry } from '../src/track.js';
import { newRide, stepTraffic, autopilot } from '../src/physics.js';
import { makeRivals, stepRace, place } from '../src/race.js';
import { F, WEAPON, moveOf, target } from '../src/fight.js';
import { placeCans } from '../src/boost.js';
import { CAST, castFor } from '../src/cast.js';
import { makeShared } from '../server/shared.js';

const track = buildTrack(), DT = 1 / 120, idle = { steer: 0, up: false, down: false, slide: false, kick: false }, of = (l, t) => l.filter(e => e.type === t);
const flat = { ...track, grade: () => .03, curvature: () => 0, finish: 1e9, length: 1e9 };
function duel(who, gap, across, rivalWho) {                       // you, and one rival held at a fixed distance
  const q = Object.assign(newRide(flat), { s: 200, v: 14, who }), r = makeRivals(flat, mulberry(1))[0]; Object.assign(r, { v: 14, who: rivalWho });
  const hold = () => { if (!r.crashed) Object.assign(r, { s: q.s + gap, v: q.v }); }; r.d = q.d + across; hold();
  return { q, r, run: (secs, input) => { const seen = []; for (let t = 0; t < secs; t += DT) { hold(); seen.push(...stepRace(q, [r], input, DT, flat, [])); } return seen; } };
}
test('every rider has a weapon, all equally strong; only a rider without a name kicks', () => { assert.equal(moveOf({}).ahead, F.along); assert.equal(moveOf({}).hurt, F.hurt); for (const who of Object.keys(CAST)) { assert.ok(CAST[who].weapon, who); assert.equal(moveOf({ who }), WEAPON); } });
test('a weapon reaches further than a foot, to the side and ahead', () => {
  for (const [gap, across] of [[0, 1.9], [2.5, .6]]) {
    const p = duel('spark', gap, across), k = duel(undefined, gap, across); assert.equal(of(p.run(.5, { ...idle, kick: true }), 'kick').length, 1); assert.equal(of(k.run(.5, { ...idle, kick: true }), 'kick').length, 0);
    assert.ok(p.r.balance < 1 && p.r.hitBy === p.q);
  }
});
test('nothing is thrown: a weapon only reaches as far as it is long', () => { for (const [gap, across] of [[0, 2.4], [-3, 0], [4, 0], [9, .4]]) assert.equal(of(duel('spark', gap, across).run(.5, { ...idle, kick: true }), 'kick').length, 0, `${gap}, ${across}`); });
test('a weapon is weaker and slower than a kick: four hits to floor someone, not three', () => {
  const count = (who, gap) => { const { q, r, run } = duel(who, gap, .9); let hits = 0, t = 0; for (; t < 12 && !r.crashed; t += DT) { r.d = 2.7; r.tired = 9;   // they do not fight back
      hits += of(run(DT / 2, { ...idle, kick: true }), 'kick').length; } assert.equal(q.crashes, 0); return { hits: hits + 1, t }; };
  const kick = count(undefined, 0), power = count('volt', 0); assert.equal(kick.hits, 3); assert.equal(power.hits, 4); assert.ok(power.t > kick.t * 1.4, `${power.t} s against ${kick.t} s`);
});
test('a rival warns you before swinging a weapon, and you can step out of the way', () => {
  const start = () => { const x = duel('riko', -1, 0, 'bones'); Object.assign(x.r, { enemy: x.q, grudge: 12, temper: 1 }); return x; };
  const a = start(); let warned = 0, hit = 0; for (let t = 0; t < 2 && !hit; t += DT) { a.r.d = a.q.d; if (a.r.swing) warned += DT; hit = of(a.run(DT / 2, idle), 'kicked').length; } assert.ok(hit && warned >= WEAPON.tell - .05, `${warned} s of warning`);
  const b = start(); hit = 0; for (let t = 0; t < 1.5; t += DT) { b.r.d = b.q.d - (b.r.swing ? 2.6 : 0); hit += of(b.run(DT / 2, idle), 'kicked').length; } assert.equal(hit, 0);
});
test('on the server a weapon only reaches so far, and nobody swings faster than allowed', () => {
  const make = who => { const g = makeShared({ players: [{ id: 'ann', name: 'ann', kit: 0, who }, { id: 'bob', name: 'bob', kit: 1, who: 'riko' }], track, seed: 7, goAt: 10 }); for (const [id, s] of [['ann', 300], ['bob', 302.8]]) Object.assign(g.humans.find(h => h.id === id).raw, { s, d: 1, v: 0 }); for (const h of g.humans) h.at = 20; return g; };
  assert.equal(make('kage').strike('ann', 'bob', 1, 20, 20).length, 1); { const g = make('riko'); g.humans.find(h => h.id === 'bob').raw.s = 305; assert.equal(g.strike('ann', 'bob', 1, 20, 20).length, 0); } assert.equal(make('kage').strike('bob', 'ann', 1, 20, 20).length, 0);
  const g = make('kage'); g.strike('ann', 'bob', 1, 20, 20); assert.equal(g.strike('ann', 'bob', 1, 20.6, 20.6).length, 0);
});
test('whole races with weapons finish on both roads, and fighting well pays', () => {
  const n = 16; let sum = 0, falls = 0, hits = 0, got = 0;
  for (let seed = 1; seed <= n; seed++) {
    const road = buildTrack(['coast', 'mountain'][seed % 2]), rand = mulberry(seed), who = Object.keys(CAST)[seed % 6], q = Object.assign(newRide(road), { id: 'me', kit: 0, who, ai: false }), rivals = makeRivals(road, rand), cars = [], cans = placeCans(road), all = [q, ...rivals];
    const looks = castFor([q, ...rivals.map(r => ({ id: r.name, kit: r.kit, ai: true }))]); for (const r of rivals) r.who = looks[r.name];
    for (let i = 0; i < 240 / DT && !q.finished; i++) { stepTraffic(cars, q, DT, road, rand); const e = stepRace(q, rivals, { ...autopilot(q, road, cars, all), kick: !!target(q, rivals), boost: q.tank >= 1 && Math.abs(road.curvature(q.s + 30)) < .01 }, DT, road, cars, cans); hits += of(e, 'kick').length; got += of(e, 'kicked').length; }
    assert.ok(q.finished); sum += place(q, rivals); falls += q.crashes;
  }
  console.log(`  average place ${(sum / n).toFixed(1)}; falls ${falls}; hits given ${hits}, taken ${got}`);
  assert.ok(sum / n < 2.8 && falls / n < 2.5 && got > n / 2);
});
