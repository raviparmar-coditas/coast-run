import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack, mulberry, RAIL } from '../src/track.js';
import { newRide, stepTraffic, autopilot, P } from '../src/physics.js';
import { makeRivals, stepRace } from '../src/race.js';
import { F } from '../src/fight.js';

const track = buildTrack(), DT = 1 / 120;
const road = { ...track, grade: () => .05, curvature: () => 0, finish: 1e9, length: 1e9 };
const idle = { steer: 0, up: false, down: false, slide: false, kick: false }, kick = { ...idle, kick: true };

// you and one named rival, side by side. side: metres to your right (negative: left)
function duel(name = 'Kai', side = 1.2, d = 0) {
  const q = newRide(track), r = makeRivals(track, () => .5).find(x => x.name === name);
  q.v = r.v = 15; q.d = d; r.s = q.s; r.d = d + side;
  const beside = () => { if (!q.crashed && !r.crashed) { r.s = q.s; r.d = q.d + side; r.v = q.v; r.psi = q.psi = 0; } };
  const run = (secs, input = idle, each = () => {}) => { const seen = []; for (let i = 0; i < secs / DT; i++) { each(); seen.push(...stepRace(q, [r], input, DT, road, [])); } return seen; };
  return { q, r, run, beside };
}
const of = (seen, type) => seen.filter(e => e.type === type);

test('a kick shoves the rider on your right further right and slows them', () => {
  const { q, r, run } = duel(); const seen = run(.4, kick);
  assert.equal(of(seen, 'kick').length, 1); assert.equal(of(seen, 'kick')[0].name, 'Kai');
  assert.ok(r.d - q.d > 1.7, `only ${(r.d - q.d).toFixed(2)} m apart`); assert.ok(r.v < q.v - .5); assert.ok(r.balance < 1);
});

test('the same button kicks left when the rider is on your left', () => {
  const { q, r, run } = duel('Kai', -1.2, 1.5); run(.4, kick);
  assert.equal(q.kickSide, -1); assert.ok(r.d - q.d < -1.7);
});

test('a landed kick adds to the combo', () => {
  const { q, run } = duel(); run(.4, kick);
  assert.equal(q.chain, 1); assert.equal(q.pot, 100);
});

test('kicking thin air costs speed', () => {
  const a = duel('Kai', 3.5), b = duel('Kai', 3.5), seen = a.run(.4, kick); b.run(.4);
  assert.equal(of(seen, 'miss').length, 1); assert.equal(of(seen, 'kick').length, 0); assert.ok(a.q.v < b.q.v - .3);
});

test('mashing the button is no faster than one kick per wait', () => {
  const { q, run } = duel('Kai', 3.5); const n = of(run(3, kick), 'miss').length;
  assert.ok(n >= 3 && n <= Math.ceil(3 / F.wait), `${n} kicks in 3 s`); assert.ok(q.v > 0);
});

test('you cannot kick in the middle of a slide', () => {
  const { q, run } = duel(); q.slide = 1;
  assert.equal(of(run(.4, { ...kick, slide: true }), 'kick').length, 0);
});

test('the third quick kick knocks a rival down', () => {
  const { q, r, run, beside } = duel(), seen = []; let hits = 0;
  for (let t = 0; t < 4 && !r.crashed; t += DT) { const now = run(DT / 2, kick, beside); hits += of(now, 'kick').length + of(now, 'down').length; seen.push(...now); }
  assert.equal(hits, 3); assert.equal(of(seen, 'down')[0].name, 'Kai'); assert.ok(r.crashed > 0); assert.equal(q.downs, 1);
});

test('a rider left alone gets their balance back', () => {
  const { r, run } = duel(); run(.4, kick); const hurt = r.balance;
  run(15); assert.ok(hurt < .8 && r.balance === 1, `${hurt} then ${r.balance}`);
});

test('one kick into the rail is enough, and counts as your knockdown', () => {
  const { r, run } = duel('Kai', -1.1, -RAIL + .45 + 1.5); const seen = run(.6, kick);
  assert.equal(of(seen, 'down').length, 1); assert.ok(r.crashed > 0);
});

test('a calm rival leaves you alone until you kick them, then kicks back', () => {
  const calm = duel(); assert.equal(of(calm.run(6, idle, calm.beside), 'kicked').length, 0);
  const { q, run, beside } = duel(); run(.4, kick); const v = q.balance, back = of(run(4, idle, beside), 'kicked');
  assert.ok(back.length >= 1); assert.equal(back[0].name, 'Kai'); assert.ok(q.balance < v);
});

test('Remy will start a fight', () => {
  const { run, beside } = duel('Remy'); assert.ok(of(run(4, idle, beside), 'kicked').length >= 1);
});

test('a rival winds up first, so you can steer clear', () => {
  const { q, r, run, beside } = duel('Remy'); let warned = 0;
  for (let i = 0; i < 6 / DT && !r.swing; i++) run(DT / 2, idle, beside);
  assert.ok(r.swing > 0, 'never wound up');
  while (r.load < 1 && warned < 2) { warned += DT; run(DT / 2, idle, beside); }
  assert.ok(warned > .3, `only ${warned.toFixed(2)} s of warning`);

  const b = duel('Remy'); for (let i = 0; i < 6 / DT && !b.r.swing; i++) b.run(DT / 2, idle, b.beside);
  assert.equal(of(b.run(.8, idle, () => { b.r.d = b.q.d + 3; }), 'kicked').length, 0);
});

test('three kicks put you on the floor, and then you get some peace', () => {
  const { q, r, run, beside } = duel('Remy'); let seen = [];
  for (let t = 0; t < 20 && !q.crashed; t += DT) seen.push(...run(DT / 2, idle, beside));
  const fall = of(seen, 'crash')[0]; assert.equal(fall.into, 'kick'); assert.equal(fall.name, 'Remy'); assert.equal(of(seen, 'kicked').length, 2);
  seen = run(P.crashTime + F.mercy - .1, idle, beside);
  assert.equal(of(seen, 'kicked').length, 0); assert.equal(q.balance, 1); assert.ok(r.balance === 1);
});

test('rivals do not kick each other', () => {
  const q = newRide(track), [kai, , , , remy] = makeRivals(track, () => .5); q.v = kai.v = remy.v = 15;
  for (let i = 0; i < 6 / DT; i++) { kai.s = remy.s = q.s + 30; kai.d = 1; remy.d = 2.2; stepRace(q, [kai, remy], idle, DT, road, []); assert.ok(!remy.swing && kai.balance === 1); }
});

test('a race full of kicking still finishes, and the fight goes both ways', () => {
  let landed = 0, taken = 0, downs = 0;
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const rand = mulberry(seed), q = newRide(track), rivals = makeRivals(track, rand), cars = [], all = [q, ...rivals], log = [];
    for (let t = 0; t < 300 && all.some(a => !a.finished); t += DT) {
      stepTraffic(cars, q, DT, track, rand);
      const near = rivals.some(r => !r.crashed && Math.abs(r.s - q.s) < F.along && Math.abs(r.d - q.d) < F.reach);
      log.push(...stepRace(q, rivals, { ...autopilot(q, track, cars, all), kick: near }, DT, track, cars));
      for (const a of all) assert.ok(Number.isFinite(a.d + a.s + a.v) && a.balance >= 0 && a.balance <= 1);
    }
    assert.ok(all.every(a => a.finished), `seed ${seed} never finished`);
    console.log(`  seed ${seed}: landed ${of(log, 'kick').length}, taken ${of(log, 'kicked').length}, knockdowns ${q.downs}, your crashes ${q.crashes}, rival crashes ${rivals.map(r => r.crashes)}, time ${q.time.toFixed(0)}`);
    landed += of(log, 'kick').length; taken += of(log, 'kicked').length; downs += q.downs;
  }
  assert.ok(landed > 8 && taken > 4 && downs > 2, `landed ${landed}, taken ${taken}, downs ${downs}`);
});

test('the leg moves smoothly: out fast, back without a jump', () => {
  const { q, run } = duel(); let was = 0, most = 0, back = 0;
  for (let i = 0; i < 1 / DT; i++) { run(DT / 2, i ? idle : kick); const up = Math.max(q.load, q.kick); most = Math.max(most, q.kick); back = Math.max(back, was - up); was = up; }
  assert.equal(most, 1); assert.equal(was, 0); assert.ok(back < .1, `leg dropped ${back.toFixed(2)} in one step`);
});

test('a kicked rival who drops behind comes back for you', () => {
  const { q, r, run } = duel(); run(.4, kick); r.s -= 6;
  assert.ok(of(run(F.grudge), 'kicked').length >= 1);
});

test('an angry rival still leaves you time between kicks', () => {
  const { r, run, beside } = duel(); run(.4, kick); const at = []; let t = 0;
  for (; t < 12 && at.length < 2; t += DT) if (of(run(DT / 2, idle, beside), 'kicked').length) at.push(t);
  assert.equal(at.length, 2); assert.ok(at[1] - at[0] > 1.6, `${(at[1] - at[0]).toFixed(2)} s apart`);
});
