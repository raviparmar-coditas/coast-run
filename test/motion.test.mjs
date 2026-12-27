import test from 'node:test';
import assert from 'node:assert/strict';
import { spring, ragdoll, loose, stride, SOLID } from '../src/motion.js';

const REST = { hips: [0, .95, 0], chest: [0, 1.15, 0], neck: [0, 1.38, 0], head: [0, 1.45, 0], thighL: [.08, .9, 0], thighR: [-.08, .9, 0], shinL: [.09, .5, .01], shinR: [-.09, .5, .01], footL: [.1, .08, 0], footR: [-.1, .08, 0],
  upperarmL: [.15, 1.33, 0], upperarmR: [-.15, 1.33, 0], forearmL: [.33, 1.15, 0], forearmR: [-.33, 1.15, 0], handL: [.5, .98, 0], handR: [-.5, .98, 0] };
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), copy = () => Object.fromEntries(Object.entries(REST).map(([k, v]) => [k, [...v]]));
const LIMBS = [['thighL', 'shinL'], ['shinR', 'footR'], ['upperarmL', 'forearmL'], ['forearmR', 'handR'], ['hips', 'chest'], ['chest', 'neck']];
function fall(v, side, n, secs = 1.4, fps = 60) { const r = ragdoll(REST); r.start(copy(), { v, side, n }); for (let t = 0, w = v; t < secs; t += 1 / fps) { w = Math.max(0, w - 13 / fps); r.step(1 / fps, w); check(r.at); } return r; }
function check(at) { for (const [k, p] of Object.entries(at)) { assert.ok(p.every(Number.isFinite), k); assert.ok(p[1] >= SOLID(k) - .03, `${k} is ${p[1].toFixed(3)} into the road`); assert.ok(Math.hypot(p[0], p[2]) < (k === 'hips' ? 1.3 : 2.6), `${k} flew away: ${p.map(x => x.toFixed(1))}`); } }

test('a spring overshoots a little, then comes to rest where it should, at any frame rate', () => {
  for (const dt of [1 / 144, 1 / 60, 1 / 20, .2]) { const s = spring(2.5, .5); s.set([0, 0, 0]); let top = 0; for (let t = 0; t < 4; t += dt) { s.step([1, 0, 0], dt); top = Math.max(top, s.x[0]); } assert.ok(top > 1.03 && top < 1.4, `${dt}: ${top}`); assert.ok(Math.abs(s.x[0] - 1) < .01); }
});
test('a falling rider stays in one piece, on the road and near the camera', () => {
  for (const v of [2, 9, 16, 26]) for (const side of [-1, 1]) for (let n = 0; n < 4; n++) { const r = fall(v, side, n); for (const [a, b] of LIMBS) { const want = gap(REST[a], REST[b]), is = gap(r.at[a], r.at[b]); assert.ok(Math.abs(is - want) < want * .08, `${a}-${b} ${is.toFixed(3)} not ${want.toFixed(3)} at ${v}`); } }
});
test('after the tumble they are lying down, and nearly still', () => {
  for (const v of [6, 16, 24]) { const r = fall(v, 1, 1, 1.9); assert.ok(r.at.hips[1] < .45, `hips at ${r.at.hips[1]}`); assert.ok(r.at.neck[1] < .75, `neck at ${r.at.neck[1]}`); const was = structuredClone(r.at); r.step(1 / 60, 0); assert.ok(gap(was.hips, r.at.hips) * 60 < 1.2); }
});
test('no two falls look the same, and a slow frame rate does not break one', () => {
  const a = fall(16, 1, 0), b = fall(16, 1, 1), c = fall(16, -1, 0); assert.ok(gap(a.at.head, b.at.head) > .05); assert.ok(gap(a.at.head, c.at.head) > .05); fall(20, 1, 2, 1.4, 15);
});
test('a dropped board bounces along the road and never under it', () => {
  const b = loose(); b.start(1, 18); let up = 0; for (let i = 0; i < 90; i++) { b.step(1 / 60); assert.ok(b.at[1] >= 0); up = Math.max(up, b.at[1]); } assert.ok(up > .2);
});
test('a push plants the foot in front, drives it back along the road, and swings it round again', () => {
  const at = p => stride(p), front = at(.18), back = at(.5); assert.ok(front.y < .03 && back.y < .03 && at(.34).y < .03, 'on the road while it drives');
  assert.ok(front.z > .2 && back.z < -.35); assert.ok(at(.8).y > .08, 'clear of the road on the way back'); for (let p = 0; p < 1; p += .01) assert.ok(Math.abs(at(p).z - at((p + .01) % 1).z) < .09, `jumps at ${p}`);
});
