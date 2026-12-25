import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack, mulberry, ASPHALT } from '../src/track.js';
import { newRide, step, stepTraffic, autopilot, knock } from '../src/physics.js';
import { makeRivals, stepRace } from '../src/race.js';
import { B, placeCans } from '../src/boost.js';

const track = buildTrack(), DT = 1 / 120;
const road = { ...track, grade: () => .06, curvature: () => 0, finish: 1e9, length: 1e9 };
const idle = { steer: 0, up: false, down: false, slide: false, kick: false, boost: false }, go = { ...idle, boost: true };
const of = (seen, type) => seen.filter(e => e.type === type);
function ride(v = 15) { const q = newRide(track); q.v = v; return q; }
function run(q, secs, input = idle, { cans = [], rivals = [], cars = [] } = {}) {
  const seen = []; for (let i = 0; i < secs / DT; i++) seen.push(...stepRace(q, rivals, input, DT, road, cars, cans)); return seen;
}

test('you start a race with one boost', () => assert.equal(newRide(track).tank, 1));

test('boosting is much faster than riding, and beats the slingshot', () => {
  const a = ride(), b = ride(), c = ride(); c.boost = 1.7;
  assert.equal(of(run(a, 2, go), 'boost').length, 1); run(b, 2); run(c, 2);
  assert.ok(a.v > b.v + 6, `${a.v} vs ${b.v}`); assert.ok(a.v > c.v + 2, `${a.v} vs slingshot ${c.v}`);
});

test('a boost uses one from the tank and runs out', () => {
  const q = ride(); q.tank = 2; run(q, .1, go);
  assert.equal(q.tank, 1); assert.ok(q.nitro > 0); run(q, B.secs); assert.equal(q.nitro, 0);
});

test('holding the button does not burn a second boost on top of the first', () => {
  const q = ride(); q.tank = 3; run(q, B.secs * .9, go); assert.equal(q.tank, 2);
});

test('an empty tank does nothing but tell you', () => {
  const q = ride(); q.tank = .9; const seen = run(q, .1, go);
  assert.equal(of(seen, 'boost').length, 0); assert.ok(of(seen, 'empty').length >= 1); assert.equal(q.nitro, 0); assert.equal(q.tank, .9);
});

test('a crash ends the boost', () => { const q = ride(); run(q, .2, go); knock(q, 'rail'); assert.equal(q.nitro, 0); });

test('you cannot boost while lying on the road', () => {
  const q = ride(); knock(q, 'rail'); run(q, .5, go); assert.equal(q.tank, 1);
});

test('a canister gives one boost, once', () => {
  const q = ride(), cans = [{ s: q.s + 8, d: q.d, taken: false }], seen = run(q, 1.5, idle, { cans });
  assert.equal(of(seen, 'can').length, 1); assert.equal(q.tank, 2); assert.ok(cans[0].taken);
});

test('a canister in the other lane is left alone', () => {
  const q = ride(), cans = [{ s: q.s + 8, d: -1.9, taken: false }]; run(q, 1.5, idle, { cans }); assert.equal(q.tank, 1); assert.ok(!cans[0].taken);
});

test('a full tank leaves the canister on the road', () => {
  const q = ride(), cans = [{ s: q.s + 8, d: q.d, taken: false }]; q.tank = B.max; run(q, 1.5, idle, { cans }); assert.equal(q.tank, B.max); assert.ok(!cans[0].taken);
});

test('rivals do not take your canisters', () => {
  const q = ride(), r = makeRivals(track, () => .5)[0], cans = [{ s: q.s + 40, d: 1.8, taken: false }]; r.s = q.s + 38; r.d = 1.8; r.v = 15;
  run(q, .5, idle, { cans, rivals: [r] }); assert.ok(r.s > cans[0].s && !cans[0].taken);
});

test('a close pass fills part of the tank', () => {
  const q = ride(), car = { s: q.s + 5, d: q.d + 1.8, v: 0 }; run(q, 1, idle, { cars: [car] });
  assert.ok(q.tank > 1 && q.tank < 2, `${q.tank}`);
});

test('a knockdown fills the tank more than a kick does', () => {
  const kick = balance => { const q = ride(), r = makeRivals(track, () => .5)[0]; Object.assign(r, { s: q.s, d: q.d + 1.2, v: q.v, balance, sore: 9 }); run(q, .4, { ...idle, kick: true }, { rivals: [r] }); return q.tank - 1; };
  const hit = kick(1), down = kick(.2); assert.ok(hit > 0 && down > hit * 2, `${hit} and ${down}`);
});

test('a longer slide earns more, up to a limit', () => {
  const slide = secs => { const q = ride(24); run(q, secs, { ...idle, slide: true }); q.psi = 0; run(q, .5); return q.tank - 1; };
  const short = slide(.7), long = slide(1.4); assert.ok(short > 0 && long > short, `${short} and ${long}`); assert.ok(B.earn.slideMax < 1);
});

test('the tank never overfills', () => {
  const q = ride(), cars = [{ s: q.s + 5, d: q.d + 1.8, v: 0 }]; q.tank = B.max - .01; run(q, 1, idle, { cars }); assert.equal(q.tank, B.max);
});

test('canisters lie on straight tarmac, in both lanes', () => {
  const cans = placeCans(track); assert.ok(cans.length >= 6);
  for (const c of cans) { assert.ok(c.s > track.start + 40 && c.s < track.finish - 60 && Math.abs(c.d) < ASPHALT - .8); for (let a = 0; a < 30; a += 5) assert.ok(Math.abs(track.curvature(c.s + a)) < .012, `can at ${c.s} is in a bend`); }
  assert.ok(cans.some(c => c.d < 0) && cans.some(c => c.d > 0));
});

test('boosting on the straights helps, but does not win every race', () => {
  const race = (seed, use) => {
    const rand = mulberry(seed), q = newRide(track), rivals = makeRivals(track, rand), cars = [], cans = placeCans(track); let used = 0;
    for (let t = 0; t < 300 && !q.finished; t += DT) {
      stepTraffic(cars, q, DT, track, rand); let straight = true; for (let a = 0; a < 70; a += 7) straight &&= Math.abs(track.curvature(q.s + a)) < .012;
      used += of(stepRace(q, rivals, { ...autopilot(q, track, cars, [q, ...rivals]), boost: use && straight && q.tank >= 1 }, DT, track, cars, cans), 'boost').length;
    }
    assert.ok(q.finished); return { time: q.time, place: 1 + rivals.filter(r => r.finished && r.time < q.time).length, used, crashes: q.crashes };
  };
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], a = seeds.map(s => race(s, true)), b = seeds.map(s => race(s, false)), mean = (l, k) => l.reduce((n, r) => n + r[k], 0) / l.length;
  for (const [n, l] of [['boosting', a], ['without', b]]) console.log(`  ${n}: time ${mean(l, 'time').toFixed(1)}, places ${l.map(r => r.place)}, boosts ${l.map(r => r.used)}, crashes ${l.map(r => r.crashes)}`);
  assert.ok(mean(a, 'time') < mean(b, 'time') - 2); assert.ok(a.some(r => r.place > 1), 'boosting always wins');
});

test('crossing the line ends the boost', () => {
  const q = ride(); run(q, .2, go); assert.ok(q.nitro > 0); const line = { ...road, finish: q.s + 1 };
  for (let i = 0; i < .5 / DT; i++) stepRace(q, [], idle, DT, line, []); assert.ok(q.finished); assert.equal(q.nitro, 0);
});
