import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack, placeProps, mulberry, ASPHALT, RAIL } from '../src/track.js';
import { carAhead, newRide, step, stepTraffic, autopilot, trick, COMBO, P } from '../src/physics.js';
import { makeRivals, stepRace, place } from '../src/race.js';
import { recorder, ghostAt, ghostTime, valid } from '../src/ghost.js';

const track = buildTrack();
const DT = 1 / 120;
const idle = { steer: 0, up: false, down: false, slide: false };
// a fake road for testing one thing at a time
const flat = (grade, k = 0) => ({ ...track, grade: () => grade, curvature: () => k, finish: 1e9, length: 1e9 });

test('road runs downhill the whole way', () => {
  for (let s = 0; s < track.length - 2; s += 2) assert.ok(track.roadY(s + 2) < track.roadY(s), `uphill at ${s}`);
});

test('land never folds over itself', () => {
  const bad = [];
  for (let s = 10; s < track.length - 10; s += 4) for (let d = -150; d <= 150; d += 5) {
    const [x, z] = track.plan(s, d), [x1, z1] = track.plan(s + 1, d), [x2, z2] = track.plan(s, d + 1);
    if ((x1 - x) * (z2 - z) - (z1 - z) * (x2 - x) <= 0) bad.push([s, d]);
  }
  assert.equal(bad.length, 0, `${bad.length} folded cells, e.g. ${JSON.stringify(bad.slice(0, 6))}`);
});

test('nothing solid stands on the road (measured in world space)', () => {
  const props = placeProps(track);
  const centre = [];
  for (let s = 0; s <= track.length; s += 2) centre.push(track.plan(s, 0));
  const reach = { oaks: 1.0, rocks: 1.0, poles: .3, signs: .5, posts: .1 };
  for (const [kind, r] of Object.entries(reach)) for (const p of props[kind]) {
    const [x, z] = track.plan(p.s, p.d);
    let near = 1e9;
    for (const [cx, cz] of centre) near = Math.min(near, Math.hypot(cx - x, cz - z));
    assert.ok(near - r * (p.scale ?? 1) > ASPHALT, `${kind} at s=${p.s.toFixed(0)} is ${near.toFixed(1)} m from the centre line`);
  }
  for (const g of props.grass) assert.ok(Math.abs(g.d) > ASPHALT + .3);
});

test('tucking is faster than standing', () => {
  const run = up => { const q = newRide(track); for (let i = 0; i < 40 / DT; i++) step(q, { ...idle, up }, DT, flat(.09)); return q.v; };
  assert.ok(run(true) > run(false) + 4, `${run(true)} vs ${run(false)}`);
});

test('sliding turns tighter and loses speed', () => {
  const run = slide => {
    const q = newRide(track); q.v = 22; let turned = 0;
    const road = flat(.09);
    for (let i = 0; i < .8 / DT; i++) { const b = q.psi; step(q, { ...idle, steer: 1, slide }, DT, road); turned += q.psi - b; q.d = 0; }
    return { turned, v: q.v };
  };
  const a = run(false), b = run(true);
  assert.ok(b.turned > a.turned * 1.25, `${b.turned} vs ${a.turned}`);
  assert.ok(b.v < a.v - 2);
});

test('left is left', () => {
  const q = newRide(track); q.v = 12; q.d = 0;
  for (let i = 0; i < .5 / DT; i++) step(q, { ...idle, steer: -1 }, DT, flat(.08));
  assert.ok(q.d < 0 && q.d > -RAIL);
});

test('riding into a car crashes, then puts you back on the road', () => {
  const q = newRide(track); q.v = 15;
  const seen = [];
  const cars = [{ s: q.s + 12, d: q.d, v: 0 }];
  for (let i = 0; i < 4 / DT; i++) { seen.push(...step(q, idle, DT, flat(.08), cars).map(e => e.type)); if (seen.includes('crash')) cars.length = 0; }
  assert.ok(seen.includes('crash') && seen.includes('respawn'));
  assert.ok(Math.abs(q.d) < ASPHALT && q.v > 0);
});

test('never steering does not win the race cleanly', () => {
  const q = newRide(track); let hits = 0;
  for (let i = 0; i < 300 / DT && !q.finished; i++)
    hits += step(q, { ...idle, up: true }, DT, track).filter(e => e.type === 'scrape' || e.type === 'crash').length;
  assert.ok(hits > 3, `only ${hits} hits`);
});

test('autopilot can finish, with traffic, in a sensible time', () => {
  for (const seed of [1, 2, 3, 4]) {
    const q = newRide(track), cars = [], rand = mulberry(seed); let t = 0;
    while (!q.finished && t < 400) { stepTraffic(cars, q, DT, track, rand); step(q, autopilot(q, track, cars), DT, track, cars); t += DT; }
    console.log(`  seed ${seed}: ${q.time.toFixed(1)} s, top ${(q.topSpeed * 2.237).toFixed(0)} mph, ${q.crashes} crashes, score ${q.score}, longest slide ${q.best.toFixed(0)} m`);
    assert.ok(q.finished, `stuck at ${q.s}`);
    assert.ok(q.time > 60 && q.time < 200);
    assert.ok(q.crashes <= 3);
  }
});

test('linked tricks multiply, and pay out when you stop', () => {
  const q = newRide(track); q.v = 10; trick(q, 100); trick(q, 100); trick(q, 100);
  assert.ok(q.score < 1);
  const seen = []; for (let i = 0; i < (COMBO.hold + .2) / DT; i++) seen.push(...step(q, idle, DT, flat(.05)));
  assert.equal(seen.find(e => e.type === 'bank').pts, 900);
  assert.ok(q.score >= 900 && q.chain === 0);
});

test('a crash throws the combo away', () => {
  const q = newRide(track); q.v = 15; trick(q, 100); trick(q, 100);
  const e = step(q, idle, DT, flat(.05), [{ s: q.s + 1, d: q.d, v: 0 }]).find(x => x.type === 'crash');
  assert.equal(e.lost, 400); assert.equal(q.chain, 0); assert.ok(q.score < 400);
});

test('a rival brushing past a car does not use up your close pass', () => {
  const a = newRide(track), b = newRide(track), car = { s: a.s, d: a.d + 1.8, v: 0 };
  a.v = b.v = 12;
  for (const q of [a, b]) assert.ok(step(q, idle, DT, flat(.05), [car]).some(e => e.type === 'near'));
});

test('slipstream is faster, and pulling out slings you', () => {
  const run = follow => {
    const q = newRide(track), lead = newRide(track), road = flat(.09), seen = []; q.v = lead.v = 18; q.d = 1.8;
    for (let i = 0; i < 5 / DT; i++) { lead.s = q.s + (follow ? 4 : 60); lead.d = q.d; lead.finished = false; seen.push(...stepRace(q, [{ ...lead, ahead: true, base: 1 }], { ...idle, up: true }, DT, road, [])); }
    const v = q.v; seen.push(...stepRace(q, [], { ...idle, up: true }, DT, road, []));
    return { v, sling: seen.some(e => e.type === 'sling') };
  };
  const a = run(true), b = run(false);
  assert.ok(a.v > b.v + 1, `${a.v} vs ${b.v}`); assert.ok(a.sling && !b.sling);
});

function race(seed, bold = 1) {
  const rand = mulberry(seed), q = newRide(track), rivals = makeRivals(track, rand), cars = [], rec = recorder(), log = []; q.bold = bold;
  let t = 0, places = new Set(), overlap = 0;
  while ((!q.finished || rivals.some(r => !r.finished)) && t < 300) {
    stepTraffic(cars, q, DT, track, rand); log.push(...stepRace(q, rivals, autopilot(q, track, cars, [q, ...rivals]), DT, track, cars));
    if (!q.finished) { rec.add(q); places.add(place(q, rivals)); }
    const all = [q, ...rivals]; for (let i = 0; i < 6; i++) for (let j = 0; j < i; j++) if (!all[i].crashed && !all[j].crashed && Math.hypot(all[i].s - all[j].s, all[i].d - all[j].d) < .3) overlap += DT;
    t += DT;
  }
  return { q, rivals, rec, log, places, overlap, t };
}
const races = [1, 2, 3, 4, 5, 6].map(s => race(s));

test('races are close: places change, and everybody finishes', () => {
  races.forEach((r, i) => {
    const gaps = r.rivals.map(x => (x.time - r.q.time).toFixed(1)).join(' ');
    console.log(`  race ${i + 1}: ${place(r.q, r.rivals)} of 6 in ${r.q.time.toFixed(1)} s, score ${r.q.score}, best combo x${r.q.bestChain}, rivals ${gaps} s, rival crashes ${r.rivals.map(x => x.crashes)}, overlap ${r.overlap.toFixed(2)} s`);
    assert.ok(r.q.finished && r.rivals.every(x => x.finished));
    assert.ok(r.places.size >= 3, 'the order hardly changed');
    assert.ok(r.overlap < 1, 'riders inside each other');
  });
  const ends = races.map(r => place(r.q, r.rivals));
  assert.ok(new Set(ends).size > 1, `always finishing ${ends[0]}`);
});

test('ghost replays the run it recorded', () => {
  const { q, rec } = races[0], g = JSON.parse(JSON.stringify(rec.done(q)));
  assert.ok(valid(g)); assert.ok(JSON.stringify(g).length < 120000);
  assert.ok(Math.abs(ghostAt(g, 0).s - track.start) < 1);
  assert.ok(Math.abs(ghostAt(g, g.time).s - track.finish) < 4);
  for (const t of [5, 30, 77.7]) assert.ok(Math.abs(ghostTime(g, ghostAt(g, t).s) - t) < .15);
  for (const bad of [null, {}, { time: 3, data: [1, 2] }]) assert.ok(!valid(bad));
});

test('you are warned about a car you are about to meet, and only that one', () => {
  const q = { s: 100, d: 1.6, v: 20 }, car = (gap, d, v) => ({ s: 100 + gap, d, v });
  const ahead = car(60, 1.85, 10), oncoming = car(80, -1.85, -11);
  assert.equal(carAhead(q, [ahead]), null, 'six seconds away is not news');
  assert.equal(carAhead(q, [oncoming]), null, 'the other lane is theirs');
  const slow = car(25, 1.85, 10); assert.equal(carAhead(q, [ahead, slow, oncoming]), slow);
  assert.equal(carAhead({ ...q, d: -1.2 }, [slow, oncoming]), oncoming, 'on the wrong side the oncoming one matters');
  assert.equal(carAhead(q, [car(-5, 1.8, 0), car(20, 1.8, 30)]), null, 'behind you, or getting away');
});
