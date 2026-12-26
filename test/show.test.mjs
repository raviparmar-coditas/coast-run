// The openings on the first screen: everyone has one, nothing jumps, and it comes round again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAST } from '../src/cast.js';
import { SHOWS, HOLD, showAt, beats } from '../src/show.js';

const ids = Object.keys(CAST), flat = k => Object.values(k).flat();
test('every rider has an opening of their own that ends still, on the board', () => {
  assert.deepEqual(Object.keys(SHOWS).sort(), [...ids].sort());
  for (const who of ids) { const k = showAt(who, SHOWS[who].end); for (const n of ['back', 'hop', 'up', 'rib', 'flip']) assert.equal(k[n], 0, `${who} ${n}`); assert.ok(Number.isInteger(k.w) && Number.isInteger(k.spin), who); }
});
test('every moment is made of real numbers, and nobody teleports', () => {
  for (const who of ids) {
    let was = showAt(who, 0); const round = SHOWS[who].end * 2 + HOLD * 2;
    for (let t = 1 / 60; t < round; t += 1 / 60) {
      const k = showAt(who, t); assert.ok(flat(k).every(Number.isFinite), `${who} at ${t}`);
      for (const n of ['p', 'L', 'R']) assert.ok(Math.hypot(...k[n].map((x, i) => x - was[n][i])) < .24, `${who}: ${n} jumps at ${t.toFixed(2)}`);
      for (const n of ['hop', 'back', 'up']) assert.ok(Math.abs(k[n] - was[n]) < .6, `${who}: ${n} jumps at ${t.toFixed(2)}`);
      for (const n of ['a', 'a2']) assert.ok(Math.hypot(...k[n]) > .2, `${who}: ${n} points nowhere at ${t.toFixed(2)}`);
      was = k;
    }
  }
});
test('the move comes round again, without rolling in again', () => {
  for (const who of ids) { const s = SHOWS[who], again = showAt(who, s.end + HOLD + .4); assert.equal(again.back, 0); const first = showAt(who, s.again + .4); again.p.forEach((x, i) => assert.ok(Math.abs(x - first.p[i]) < 1e-9, who)); assert.notDeepEqual(again.p, showAt(who, s.end).p); }
});
test('its sounds play once each, however slow the computer', () => {
  for (const who of ids) for (const step of [1 / 144, 1 / 60, .1]) { let n = 0; for (let t = 0; t < 40; t += step) n += beats(who, t, t + step).length; assert.equal(n, SHOWS[who].beats.length, who); }
});
test('for someone who asked for less movement everybody simply stands there', () => { for (const who of ids) assert.deepEqual(showAt(who, 0, true), showAt(who, 9, true)); });
