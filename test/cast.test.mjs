// Riders: names from the network are checked, rivals never copy a person, and the model file has every part.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { CAST, riderId, castFor } from '../src/cast.js';

const ids = Object.keys(CAST), ai = n => Array.from({ length: n }, (_, i) => ({ id: 'r' + i, kit: 5 - i, ai: true }));
test('five riders, and unknown names mean classic', () => {
  assert.equal(ids.length, 5); for (const bad of [undefined, null, 'drako', '__proto__', 'constructor', 3, []]) assert.equal(riderId(bad), 'classic');
});
test('alone, you race everyone you did not pick, and a second Classic', () => {
  for (const who of ids) { const c = castFor([{ id: 'me', kit: 0, who }, ...ai(5)]); assert.equal(c.me, who); assert.deepEqual(Object.values(c).sort(), [...ids, 'classic'].sort()); }
});
test('two people may be the same rider; order does not matter', () => {
  const list = [{ id: 'a', kit: 0, who: 'volt' }, { id: 'b', kit: 1, who: 'volt' }, { id: 'c', kit: 2, who: 'nobody' }, ...ai(3)], c = castFor(list);
  assert.equal(c.a, 'volt'); assert.equal(c.b, 'volt'); assert.equal(c.c, 'classic');
  const r = [c.r0, c.r1, c.r2]; assert.equal(new Set(r).size, 3); assert.ok(!r.includes('volt') && !r.includes('classic'));
  assert.deepEqual(castFor([...list].reverse()), c);
});
test('the model file has every part and every bone they need, and stays small enough for a phone', () => {
  const file = new URL('../assets/cast.glb', import.meta.url), bytes = readFileSync(file), json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
  const nodes = new Set(json.nodes.map(n => n.name)); for (const c of Object.values(CAST)) for (const p of c.parts) assert.ok(nodes.has(p), p);
  for (const b of ['hips', 'chest', 'scarf3']) assert.ok(nodes.has(b), b);
  assert.ok(bytes.length < 2.2e6, `${bytes.length} bytes`); assert.ok(!existsSync(new URL('../assets/rider.glb', import.meta.url)), 'the old rider file is no longer used');
});
