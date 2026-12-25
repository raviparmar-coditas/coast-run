// Every road must be ridable, whatever it looks like.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSES, courseId } from '../src/courses.js';
import { buildTrack, placeProps, mulberry, ASPHALT, RAIL, BANK } from '../src/track.js';
import { newRide, stepTraffic, autopilot } from '../src/physics.js';
import { makeRivals, stepRace } from '../src/race.js';
import { placeCans } from '../src/boost.js';

const DT = 1 / 120, ids = Object.keys(COURSES);

test('there are three roads, and unknown names mean the coast', () => {
  assert.deepEqual(ids, ['coast', 'neon', 'pass']);
  for (const bad of [undefined, null, 'moon', '__proto__', 'toString', 7, {}]) assert.equal(courseId(bad), 'coast');
  assert.equal(buildTrack().id, 'coast'); assert.equal(buildTrack('pass').id, 'pass');
});

for (const id of ids) {
  const track = buildTrack(id);
  test(`${id}: downhill all the way`, () => { for (let s = 0; s < track.length - 2; s += 2) assert.ok(track.roadY(s + 2) < track.roadY(s), `uphill at ${s}`); });

  test(`${id}: land never folds, and the road never comes near itself`, () => {
    let bad = 0;
    for (let s = 10; s < track.length - 10; s += 4) for (let d = -150; d <= 150; d += 5) {
      const [x, z] = track.plan(s, d), [x1, z1] = track.plan(s + 1, d), [x2, z2] = track.plan(s, d + 1);
      if ((x1 - x) * (z2 - z) - (z1 - z) * (x2 - x) <= 0) bad++;
    }
    assert.equal(bad, 0);
    for (let s = 0; s < track.length; s += 20) for (let u = s + 300; u < track.length; u += 20) {
      const [x, z] = track.plan(s, 0), [x1, z1] = track.plan(u, 0); assert.ok(Math.hypot(x - x1, z - z1) > 90, `${s} and ${u} are close`);
    }
  });

  test(`${id}: nothing solid stands on the road, and nothing hides it`, () => {
    const centre = []; for (let s = 0; s <= track.length; s += 2) centre.push(track.plan(s, 0));
    const away = (x, z) => centre.reduce((m, [cx, cz]) => Math.min(m, Math.hypot(cx - x, cz - z)), 1e9);
    const reach = { oaks: 1, rocks: 1, pines: .6, poles: .3, signs: .5, posts: .1, lamps: .2, lanterns: .5, stalls: 1.4, vending: .6, stones: .8 };
    const props = placeProps(track);
    for (const [kind, r] of Object.entries(reach)) for (const p of props[kind] ?? []) assert.ok(away(...track.plan(p.s, p.d)) - r * (p.scale ?? 1) > ASPHALT, `${kind} at ${p.s | 0}, ${p.d}`);
    for (const b of props.towers ?? []) for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) {     // corners and sides
      const [x, z] = track.plan(b.s, b.d), h = track.heading(b.s) + (b.turn ?? 0), a = u * b.wide / 2, c = v * b.deep / 2;
      const gap = away(x + Math.cos(h) * a + Math.sin(h) * c, z - Math.sin(h) * a + Math.cos(h) * c); assert.ok(gap > BANK + 1.2, `tower at ${b.s | 0} is ${gap.toFixed(1)} m from the centre line`);
    }
    for (const g of props.gates ?? []) assert.ok(g.s > 0 && g.s < track.length);
  });

  test(`${id}: canisters lie on the tarmac, apart, before the finish`, () => {
    const cans = placeCans(track); assert.equal(cans.length, 6);
    cans.forEach((c, i) => { assert.ok(Math.abs(c.d) < ASPHALT - .8 && c.s > 150 && c.s < track.finish - 100); if (i) assert.ok(c.s - cans[i - 1].s > 100); });
  });

  test(`${id}: full races finish, in a sensible time and without a pile-up`, () => {
    const times = [], falls = [];
    for (const seed of [1, 2, 3, 4, 5]) {
      const rand = mulberry(seed), q = newRide(track), rivals = makeRivals(track, rand), cars = [], cans = placeCans(track), all = [q, ...rivals];
      for (let i = 0; i < 240 / DT && all.some(a => !a.finished); i++) { stepTraffic(cars, q, DT, track, rand); stepRace(q, rivals, { ...autopilot(q, track, cars, all), boost: q.tank >= 1 && Math.abs(track.curvature(q.s + 30)) < .01 }, DT, track, cars, cans); }
      assert.ok(all.every(a => a.finished), `seed ${seed}: stuck at ${all.filter(a => !a.finished).map(a => a.s | 0)}`);
      times.push(q.time); falls.push(...all.map(a => a.crashes));
    }
    console.log(`  ${id}: ${times.map(t => t.toFixed(0)).join(', ')} s; falls per rider ${(falls.reduce((a, b) => a + b) / falls.length).toFixed(2)}`);
    for (const t of times) assert.ok(t > 60 && t < 180); assert.ok(falls.reduce((a, b) => a + b) / falls.length < 1.6);
  });
}

test('the rail and the bank are in the same place on every road', () => { assert.equal(RAIL, 5.9); assert.equal(BANK, 6.5); });
