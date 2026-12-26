// Every road must be ridable, whatever it looks like.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSES, courseId } from '../src/courses.js';
import { buildTrack, placeProps, mulberry, ASPHALT, RAIL, BANK } from '../src/track.js';
import { newRide, stepTraffic, autopilot } from '../src/physics.js';
import { makeRivals, stepRace } from '../src/race.js';
import { placeCans } from '../src/boost.js';
import { readLand } from './land.mjs';
import { plants } from '../src/land.js';

const DT = 1 / 120, ids = Object.keys(COURSES);

test('there are six roads, and unknown names mean the coast', () => {
  assert.deepEqual(ids, ['coast', 'mountain', 'sunset', 'island', 'cliffs', 'tuna']);
  for (const bad of [undefined, null, 'moon', '__proto__', 'toString', 7, {}]) assert.equal(courseId(bad), 'coast');
  assert.equal(buildTrack().id, 'coast'); assert.equal(buildTrack('mountain').id, 'mountain');
});

for (const id of ids) {
  const track = buildTrack(id);
  test(`${id}: downhill all the way`, () => { for (let s = 0; s < track.length - 2; s += 2) assert.ok(track.roadY(s + 2) < track.roadY(s), `uphill at ${s}`); });

  if (COURSES[id].places) test(`${id}: swings round without touching itself, and no land from elsewhere covers the road`, () => {
    for (let s = 0; s < track.length; s += 20) for (let u = s + 300; u < track.length; u += 20) { const [x, z] = track.plan(s, 0), [x1, z1] = track.plan(u, 0); assert.ok(Math.hypot(x - x1, z - z1) > 90, `${s} and ${u} are close`); }
    for (let s = 6; s < track.length - 6; s += 5) for (const sd of [-1, 1]) for (let d = 5; d <= 420; d += d < 30 ? 3 : 15) { const [x, z] = track.plan(s, sd * d), n = track.nearest(x, z); if (d < 25) assert.ok(n); if (n && n.a < 9 && Math.abs(n.s - s) > 40) assert.ok(track.landY(s, sd * d) < track.roadY(n.s) - 1, `${s}, ${sd * d} lies on the road at ${n.s | 0}`); }
    for (let s = 6; s < track.length - 6; s += 5) for (let d = -5; d <= 6; d++) assert.ok(Math.abs(track.landY(s, d) - track.roadY(s)) < .5, `the verge at ${s}, ${d}`);
  });
  else if (!COURSES[id].line) test(`${id}: land never folds, and the road never comes near itself`, () => {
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
    const reach = { oaks: 1, rocks: 1, pines: .6, poles: .3, signs: .5, posts: .1, palms: .5, sheep: .8, stacks: 3 };
    const props = placeProps(track);
    for (const [kind, r] of Object.entries(reach)) for (const p of props[kind] ?? []) assert.ok(away(...track.plan(p.s, p.d)) - r * (p.scale ?? 1) > ASPHALT, `${kind} at ${p.s | 0}, ${p.d}`);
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

// ---------------------------------------------------------------- the seaside
test('the newer seaside roads are no copies of Coast: land on both sides changes at least five times, and they swing further round', () => {
  const turn = t => { let lo = 9, hi = -9; for (let s = 0; s < t.finish; s += 5) { lo = Math.min(lo, t.heading(s)); hi = Math.max(hi, t.heading(s)); } return hi - lo; }, coast = turn(buildTrack('coast'));
  for (const id of ['sunset', 'island', 'cliffs']) { const t = buildTrack(id), kinds = new Set(); let last = '', changes = 0; for (let s = 0; s < t.finish; s += 5) { const k = `${t.kindAt(s, -1)} ${t.kindAt(s, 1)}`; kinds.add(k); if (k !== last) changes++; last = k; } assert.ok(changes >= 5 && kinds.size >= 4, `${id}: ${[...kinds]}`); assert.ok(turn(t) > coast * 1.1, `${id}: ${turn(t)} against ${coast}`); assert.ok(COURSES[id].arches.length); }
});
for (const id of ['coast', 'sunset', 'island', 'cliffs']) test(`${id}: there is a rail wherever there is sea, and the road stays dry above it`, () => {
  const track = buildTrack(id);
  for (let s = 0; s <= track.length; s += 10) { assert.ok(track.roadY(s) > 4.5, `${s}: ${track.roadY(s)}`); if (id === 'coast') assert.ok(track.landY(s, -400) < 0, `no sea at ${s}`); for (const sd of [-1, 1]) if (track.landY(s, sd * 16) < track.roadY(s) - 6) assert.equal(track.edge(s, sd), 'rail', `nothing holds you at ${s}`); }
});

// ---------------------------------------------------------------- a road that really exists
const tuna = buildTrack('tuna'), line = COURSES.tuna.line;

test('tuna: the verge never folds, and hairpins keep their distance', () => {
  for (let s = 4; s < tuna.length - 4; s += 2) for (let d = -11; d <= 11; d++) {
    const [x, z] = tuna.plan(s, d), [x1, z1] = tuna.plan(s + .5, d), [x2, z2] = tuna.plan(s, d + .5);
    assert.ok((x1 - x) * (z2 - z) - (z1 - z) * (x2 - x) > 0, `folds at ${s}, ${d}`);
  }
  for (let s = 0; s < tuna.length; s += 10) for (let u = s + 120; u < tuna.length; u += 10) {
    const [x, z] = tuna.plan(s, 0), [x1, z1] = tuna.plan(u, 0); assert.ok(Math.hypot(x - x1, z - z1) > 24, `${s} and ${u} are close`);
  }
});

test('tuna: finds the nearest piece of road from anywhere', () => {
  for (let s = 40; s < tuna.length - 40; s += 37) for (const d of [-9, -3, 0, 4, 10]) {
    const p = tuna.nearest(...tuna.plan(s, d)); assert.ok(Math.abs(p.s - s) < 1 && Math.abs(p.d - d) < .2, `${s}, ${d} came back as ${p.s}, ${p.d}`);
  }
  assert.equal(tuna.nearest(1e5, 1e5), null);
});

test('tuna: bends say which way they go and how sharp they are', () => {
  assert.ok(tuna.bends.length > 15); let end = 0;
  for (const b of tuna.bends) { assert.ok(b.start >= end && b.end > b.start && b.radius >= 18.9); end = b.end; assert.equal(Math.sign(tuna.curvature((b.start + b.end) / 2)), b.dir); }
  assert.ok(tuna.bends.some(b => b.radius < 25));
});

test('tuna: a rail stands where the land drops away, a bank where it does not', () => {
  readLand(tuna); let rails = 0;
  for (let s = 30; s < tuna.length - 30; s += 10) for (const d of [-1, 1]) {
    const fall = Math.min(...[11, 14, 18].map(e => tuna.land.real(...tuna.plan(s, d * e)))) - tuna.roadY(s), kind = tuna.edge(s, d); assert.ok(kind === 'rail' || kind === 'bank');
    if (kind === 'rail') rails++; else assert.ok(fall > -6, `nothing holds you at ${s}, ${d}: ${fall.toFixed(1)} m drop`);
  }
  assert.ok(rails > 100);
});

test('tuna: the real hills never bury the road or leave it in the air', () => {
  readLand(tuna);
  for (let s = 6; s < tuna.length - 6; s += 3) {
    for (let d = -6; d <= 6; d += 1) { const h = tuna.land.ground(...tuna.plan(s, d)) - tuna.roadY(s); assert.ok(h < .05 && h > -.5, `${s}, ${d}: ${h.toFixed(2)} m`); }
    for (const d of [-8.5, 8.5]) assert.ok(Math.abs(tuna.land.ground(...tuna.plan(s, d)) - tuna.roadY(s)) < 5, `a step beside the road at ${s}, ${d}`);
  }
});

test('tuna: bushes and trees stand on the ground and keep off the road', () => {
  const land = readLand(tuna), all = plants(tuna, land); assert.ok(all.length > 8000 && all.length < 60000, `${all.length} plants`);
  for (const p of all) assert.ok(tuna.clearance(p.x, p.z) - p.r > 6.3 && Math.abs(p.y - land.ground(p.x, p.z)) < 1e-6);
  assert.ok(plants(tuna, land, .4).length < all.length * .5); assert.ok(all.some(p => p.kind === 3));
});

test('tuna: away from the road the hills are the real ones', () => {
  readLand(tuna); const [x, , z] = [line.x - 900, 0, line.z]; assert.equal(tuna.land.ground(x, z), tuna.land.real(x, z));
  assert.ok(tuna.land.real(line.x, line.z) > 300 && Math.abs(tuna.land.real(line.x, line.z) - line.y) < 8);
  assert.ok(tuna.land.real(...tuna.plan(0, 0).map((v, i) => i ? -1500 : v)) <= 0, 'the sea lies to the south');
});

test('the rail and the bank are in the same place on every road', () => { assert.equal(RAIL, 5.9); assert.equal(BANK, 6.5); });
