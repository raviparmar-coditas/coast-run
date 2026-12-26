// Blocking, combos and finishers: what makes a fight with weapons more than tapping one button.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack, mulberry } from '../src/track.js';
import { newRide } from '../src/physics.js';
import { makeRivals, stepRace } from '../src/race.js';
import { F, WEAPON, COMBO, BLOCK, incoming } from '../src/fight.js';
import { CAST } from '../src/cast.js';
import { pack, unpack } from '../src/wire.js';
import { makeShared } from '../server/shared.js';
import { makeNet } from '../src/net.js';
import { tempo } from '../src/timer.js';

const track = buildTrack(), DT = 1 / 120, idle = { steer: 0, up: false, down: false, slide: false, kick: false }, hit = { ...idle, kick: true }, of = (l, t) => l.filter(e => e.type === t);
const flat = { ...track, grade: () => .03, curvature: () => 0, finish: 1e9, length: 1e9 };
function duel(who = 'ren', rivalWho = 'bones') {               // you and a rival who is held at your right
  const q = Object.assign(newRide(flat), { s: 200, v: 14, who }), r = Object.assign(makeRivals(flat, mulberry(1))[0], { who: rivalWho });
  const step = (input = idle) => { if (!r.crashed) Object.assign(r, { s: q.s, v: q.v, d: q.d + 1.2 }); return stepRace(q, [r], input, DT, flat, []); };
  const run = (secs, input = idle) => { const seen = []; for (let t = 0; t < secs; t += DT) seen.push(...step(input)); return seen; };
  const attack = () => { Object.assign(r, { enemy: q, grudge: 12, temper: 1, tired: 0 }); for (let i = 0; i < 60 && !r.swing; i++) step(); assert.ok(r.swing); };
  const until = left => { const seen = []; while (r.swing && WEAPON.tell - r.swing > left) seen.push(...step()); return seen; };   // run up to this long before their weapon lands
  return { q, r, run, step, attack, until };
}
test('swing just before a weapon lands and you block it: no harm to you, and they stagger', () => {
  const { q, r, run, attack, until } = duel(); attack(); until(.15); const seen = run(.5, hit);
  assert.equal(of(seen, 'block').length, 1); assert.equal(of(seen, 'block')[0].name, r.name); assert.equal(of(seen, 'kicked').length, 0); assert.equal(q.balance, 1); assert.ok(r.open > 0 && r.v <= q.v + .5);
});
test('too early or not at all, and it lands', () => {
  { const { q, attack, run } = duel(); attack(); const seen = run(1); assert.equal(of(seen, 'kicked').length, 1); assert.ok(q.balance < 1); }
  { const { attack, run, step, r } = duel(); r.tired = 0; attack(); const seen = [...step(hit), ...run(1)]; assert.equal(of(seen, 'block').length, 0, 'mashing at the first sign is not a block'); assert.equal(of(seen, 'kicked').length, 1); }
});
test('the sign to block comes in time to react, for exactly as long as a block works', () => {
  const { q, r, attack, step } = duel(); attack(); assert.ok(!incoming(r, q)); let secs = 0; while (r.swing && !r.landed) { step(); if (!r.landed && incoming(r, q)) secs += DT; }
  assert.ok(Math.abs(secs - BLOCK.window) < .03 && secs > .35, `${secs} s`);
});
test('after a block you may hit back at once, and it hurts more', () => {
  const plain = duel(); plain.run(.4, hit); const usual = 1 - plain.r.balance;
  const { r, attack, until, run } = duel(); attack(); until(.12); let seen = run(.2, hit); assert.equal(of(seen, 'block').length, 1); r.balance = 1; seen = run(.5, hit); assert.ok(of(seen, 'kick').length >= 1); assert.ok(1 - r.balance > usual * 1.3, `${1 - r.balance} against ${usual}`);
});
test('hits in a row are quicker, and the third is the finisher', () => {
  const { r, run } = duel(), seen = []; let t = 0; const at = []; for (; t < 5 && at.length < 3; t += DT) { r.tired = 9; r.balance = 1; r.open = 0; const e = of(run(DT / 2, hit), 'kick'); if (e.length) { at.push(t); seen.push(...e); } }
  assert.deepEqual(seen.map(e => e.form), [0, 1, 2]); assert.deepEqual(seen.map(e => e.pts), COMBO.pts); assert.ok(at[2] < 2.6 && at[1] - at[0] < WEAPON.wait, at.join()); assert.ok(COMBO.hurt[2] > COMBO.hurt[1] && COMBO.shove[2] > COMBO.shove[0]);
});
test('a combo is lost by missing, by waiting and by being hit', () => {
  const two = () => { const d = duel(); d.r.tired = 99; let n = 0; for (let i = 0; i < 400 && n < 1; i++) { n += of(d.step(hit), 'kick').length; } assert.equal(d.q.hits, 1); return d; };
  { const d = two(); d.run(COMBO.gap + .3); assert.equal(of(d.run(.4, hit), 'kick')[0].form, 0); }
  { const d = two(); d.r.tired = 0; d.r.temper = 1; d.r.enemy = d.q; d.r.grudge = 9; d.run(1.2); assert.ok(d.q.balance < 1); assert.equal(d.q.hits, 0); }
  { const d = two(); d.q.d = -2; d.run(1); const far = d.r; far.crashed = 1; d.run(.4, hit); assert.equal(d.q.hits, 0); }
});
test('three hits alone do not floor a fresh rival, but a block and three do', () => {
  const [a, b, c] = COMBO.hurt; assert.ok(a + b + c < 1 && a + b + c + a > 1); assert.ok(a * BLOCK.more + b * BLOCK.more + c > 1);
});
test('a finisher stops the swing of whoever it hits', () => { const { q, r, run, attack } = duel(); attack(); Object.assign(q, { hits: 2, streak: 1, tired: 0 }); const seen = run(.9, hit); assert.equal(of(seen, 'kick')[0]?.form ?? 'none', 2); assert.equal(of(seen, 'kicked').length, 0); assert.ok(r.balance < .7); });
test('every rider has a name for their finisher', () => { const names = Object.values(CAST).map(c => c.move.finish); assert.ok(names.every(Boolean)); assert.equal(new Set(names).size, 6); });

// with friends
const make = () => { const g = makeShared({ players: ['ann', 'bob'].map((id, kit) => ({ id, name: id, kit, who: 'ren' })), track, seed: 7, goAt: 10 }); const put = (id, now, o) => g.state(id, pack({ ...newRide(track), s: 200, v: 0, d: 1, ...o }), now, now); put('ann', 20, {}); put('bob', 20, { d: 2.2 }); g.step(20); return { g, put }; };
test('the server counts combos itself, and tells everyone', () => {
  const { g, put } = make(), forms = []; for (let i = 0, now = 20; i < 4; i++, now += .8) { put('ann', now, {}); put('bob', now, { d: 2.2 }); forms.push(g.strike('ann', 'bob', 1, now, now)[0]?.form); } assert.deepEqual(forms, [0, 1, 2, undefined], 'and nobody carries straight on after a finisher');
});
test('a block is believed once, for a hit that really happened', () => {
  const { g } = make(); assert.deepEqual(g.block('bob', 'ann', 20), []); g.strike('ann', 'bob', 1, 20, 20); assert.deepEqual(g.block('bob', 'cat', 20.1), []); assert.deepEqual(g.block('bob', 'ann', 20.1), [{ t: 'block', a: 'ann', b: 'bob' }]); assert.deepEqual(g.block('bob', 'ann', 20.1), []);
  g.strike('ann', 'bob', 1, 22, 22); assert.deepEqual(g.block('bob', 'ann', 24), [], 'too late');
});
test('stagger and the kind of swing travel with a rider', () => { const o = unpack(pack({ ...newRide(track), form: 2, open: 1.2 })); assert.equal(o.form, 2); assert.equal(o.open, 1.2); });

test('time slows for a moment after a big hit, then runs true again', () => {
  const t = tempo(); assert.equal(t.next(1 / 60), 1); t.hit(.5, .3); let game = 0, real = 0, least = 1; for (let i = 0; i < 120; i++) { const k = t.next(1 / 60); assert.ok(k > 0 && k <= 1); least = Math.min(least, k); game += k / 60; real += 1 / 60; }
  assert.ok(least <= .31); assert.ok(real - game > .15 && real - game < .5, `${real - game}`); assert.equal(t.next(1 / 60), 1);
});
