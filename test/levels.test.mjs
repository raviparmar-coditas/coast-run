// Easy, Normal and Hard: different to race against, and Normal is the game as it always was.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, levelId } from '../src/levels.js';
import { COURSES } from '../src/courses.js';
import { buildTrack, mulberry } from '../src/track.js';
import { newRide, stepTraffic, autopilot } from '../src/physics.js';
import { makeRivals, stepRace, place } from '../src/race.js';
import { placeCans } from '../src/boost.js';
import { BLOCK, target, incoming } from '../src/fight.js';
import { castFor } from '../src/cast.js';
const DT = 1 / 120, ids = Object.keys(LEVELS);

test('there are three levels, and anything unknown is Normal', () => { assert.deepEqual(ids, ['easy', 'normal', 'hard']); for (const bad of [undefined, null, 'x', '__proto__', 'toString', 2, {}]) assert.equal(levelId(bad), 'normal'); });
test('without a level, rivals and traffic are as on Normal', () => {
  const road = buildTrack(); assert.deepEqual(makeRivals(road, mulberry(3)), makeRivals(road, mulberry(3), 'normal'));
  const run = most => { const q = newRide(road), cars = [], r = mulberry(2); for (let i = 0; i < 2000; i++) { q.s += .1; stepTraffic(cars, q, DT, road, r, q, most); } return cars; }; assert.deepEqual(run(undefined), run(LEVELS.normal.cars));
});
test('a swing can be seen coming and blocked on every level', () => { for (const id of ids) assert.ok(LEVELS[id].tell > BLOCK.window + .05, id); });

// A middling player: the autopilot, a little careful, who boosts and hits when it can.
// good: a skilled one, who sees swings coming and blocks them, and rides cleaner.
export function race(id, level, seed, good = false) {
  const track = buildTrack(id), rand = mulberry(seed), q = Object.assign(newRide(track), { who: 'riko', pace: good ? 1.12 : 1, bold: good ? 1.02 : .97 }), rivals = makeRivals(track, rand, level), cars = [], cans = placeCans(track), all = [q, ...rivals], n = { taken: 0, most: 0 };
  const looks = castFor([{ id: 'me', kit: 0, who: 'riko' }, ...rivals.map(r => ({ id: r.name, kit: r.kit, ai: true }))]); for (const r of rivals) r.who = looks[r.name];
  for (let i = 0; i < 300 / DT && !q.finished; i++) {
    stepTraffic(cars, q, DT, track, rand, q, LEVELS[level].cars); n.most = Math.max(n.most, cars.length);
    for (const e of stepRace(q, rivals, { ...autopilot(q, track, cars, all), kick: good ? rivals.some(r => incoming(r, q)) || (i % 90 < 2 && !!target(q, rivals)) : i % 240 < 2 && !!target(q, rivals), boost: q.tank >= 1 && Math.abs(track.curvature(q.s + 30)) < .01 }, DT, track, cars, cans)) if (e.type === 'kicked' || (e.type === 'crash' && e.into === 'kick')) n.taken++;
  }
  assert.ok(q.finished, `${id}, ${level}, ${seed}: never got there`); return { ...n, place: place(q, rivals), falls: q.crashes, time: q.time, theirs: rivals.reduce((a, r) => a + r.crashes, 0) / 5 };
}
const mean = (all, k) => +(all.reduce((a, x) => a + x[k], 0) / all.length).toFixed(2), roads = Object.keys(COURSES);
test('Hard can be won by someone good', () => { const all = roads.flatMap(id => [1, 2, 3].map(seed => race(id, 'hard', seed, true))); console.log('  good on hard: place', mean(all, 'place'), 'wins', all.filter(x => x.place === 1).length, 'of', all.length, 'falls', mean(all, 'falls')); assert.ok(mean(all, 'place') < 3.3 && all.some(x => x.place === 1)); });
test('each level is harder than the one before: place, blows and cars', () => {
  const sum = {}; for (const level of ids) { const all = []; for (const id of roads) for (let seed = 1; seed <= 4; seed++) all.push(race(id, level, seed)); sum[level] = Object.fromEntries(['place', 'taken', 'most', 'falls', 'time', 'theirs'].map(k => [k, mean(all, k)])); }
  console.log(' ', JSON.stringify(sum)); const { easy, normal, hard } = sum;
  assert.ok(easy.place < normal.place - .4 && normal.place < hard.place - .6, 'place'); assert.ok(easy.taken < normal.taken * .7 && normal.taken * 1.2 < hard.taken * LEVELS.hard.harm, 'blows'); assert.ok(easy.most < normal.most && normal.most < hard.most, 'cars'); assert.ok(easy.place < 2.2 && hard.place > 3 && hard.place < 5.2, 'spread'); assert.ok(hard.theirs < 2);
});
