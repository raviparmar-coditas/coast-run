// Riders: names from the network are checked, rivals never copy a person, and the model file has every part.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { CAST, riderId, castFor } from '../src/cast.js';

const ids = Object.keys(CAST), ai = n => Array.from({ length: n }, (_, i) => ({ id: 'r' + i, kit: 5 - i, ai: true }));
test('six riders, and unknown names mean classic', () => {
  assert.equal(ids.length, 6); for (const bad of [undefined, null, 'goku', '__proto__', 'constructor', 3, []]) assert.equal(riderId(bad), 'classic');
});
test('alone, the five rivals are the five riders you did not pick', () => {
  for (const who of ids) { const c = castFor([{ id: 'me', kit: 0, who }, ...ai(5)]); assert.equal(c.me, who); assert.deepEqual(Object.values(c).sort(), [...ids].sort()); }
});
test('two people may be the same rider; order does not matter', () => {
  const list = [{ id: 'a', kit: 0, who: 'drako' }, { id: 'b', kit: 1, who: 'drako' }, { id: 'c', kit: 2, who: 'nobody' }, ...ai(3)], c = castFor(list);
  assert.equal(c.a, 'drako'); assert.equal(c.b, 'drako'); assert.equal(c.c, 'classic');
  const r = [c.r0, c.r1, c.r2]; assert.equal(new Set(r).size, 3); assert.ok(!r.includes('drako') && !r.includes('classic'));
  assert.deepEqual(castFor([...list].reverse()), c);
});
test('the model file has every part and every bone they need, and stays small enough for a phone', () => {
  const file = new URL('../assets/cast.glb', import.meta.url), bytes = readFileSync(file), json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
  const nodes = new Set(json.nodes.map(n => n.name)); for (const c of Object.values(CAST)) for (const p of c.parts) assert.ok(nodes.has(p), p);
  for (const b of ['hips', 'chest', 'tail4', 'scarf3', 'wingL', 'tipR']) assert.ok(nodes.has(b), b);
  assert.ok(bytes.length < 2.6e6, `${bytes.length} bytes`); assert.ok(!existsSync(new URL('../assets/rider.glb', import.meta.url)), 'the old rider file is no longer used');
});
