// A second of play takes a second, whatever the screen's refresh rate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { timer } from '../src/timer.js';

for (const hz of [30, 60, 120, 144]) test(`ten seconds at ${hz} pictures a second are ten seconds of play`, () => {
  const next = timer(500); let played = 0; for (let i = 1; i <= hz * 10; i++) played += next(500 + i * 1000 / hz).dt;
  assert.ok(Math.abs(played - 10) < 1e-6, `${played} s`);
});
test('a frame dated before the start adds nothing, and a long pause adds one short step', () => {
  const next = timer(1000); assert.equal(next(400).dt, 0); assert.ok(Math.abs(next(416).dt - .016) < 1e-9);
  const late = next(9416); assert.equal(late.dt, .05); assert.equal(late.real, 9); assert.ok(Math.abs(next(9432).dt - .016) < 1e-9);
});
test('the game loop takes its time from here', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8').split('\n').map(l => l.replace(/\/\/.*$/, '')).join('\n');   // without comments: code hidden in one once made the game run three times too fast
  assert.match(main, /^  const t = time\(now\), real = t\.real, dt = t\.dt \* [^/]*; clock \+= dt;/m);
});
