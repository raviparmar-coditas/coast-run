// Solo play must not change when shared races do. Compares whole races with a recording.
// Recorded before there were ramps, so ridden without them.
// After a change to solo that is meant:  RECORD=1 node --test test/solo.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { buildTrack, mulberry } from '../src/track.js';
import { newRide, stepTraffic, autopilot } from '../src/physics.js';
import { makeRivals, stepRace } from '../src/race.js';
import { target } from '../src/fight.js';
import { placeCans } from '../src/boost.js';

const file = new URL('./solo.json', import.meta.url), track = { ...buildTrack(), ramps: [] }, DT = 1 / 120;
function race(seed) {
  const rand = mulberry(seed), q = newRide(track), rivals = makeRivals(track, rand), cars = [], cans = placeCans(track), all = [q, ...rivals], news = {}, at = [];
  for (let i = 0; i < 300 / DT && all.some(a => !a.finished); i++) {
    stepTraffic(cars, q, DT, track, rand);
    const input = { ...autopilot(q, track, cars, all), kick: seed % 2 === 1 && !!target(q, rivals), boost: q.tank >= 1 && i % 700 < 3 };
    for (const e of stepRace(q, rivals, input, DT, track, cars, cans)) news[e.type] = (news[e.type] ?? 0) + 1;
    if (i % 1200 === 0) at.push(all.map(a => [+a.s.toFixed(6), +a.d.toFixed(6), +a.v.toFixed(6), +a.balance.toFixed(6)]));
  }
  return { news, at, score: q.score, times: all.map(a => +a.time.toFixed(6)) };
}
test('solo races play out exactly as recorded', () => {
  const now = [1, 2, 3, 4, 5, 6].map(race);
  if (process.env.RECORD) writeFileSync(file, JSON.stringify(now));
  assert.deepEqual(now, JSON.parse(readFileSync(file, 'utf8')));
});
