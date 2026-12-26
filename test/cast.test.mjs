// Riders: names from the network are checked, rivals never copy a person, and the model file has every part.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { CAST, riderId, castFor } from '../src/cast.js';

const ids = Object.keys(CAST), ai = n => Array.from({ length: n }, (_, i) => ({ id: 'r' + i, kit: 5 - i, ai: true }));
test('six riders, and unknown names mean Riko', () => {
  assert.equal(ids.length, 6); for (const bad of [undefined, null, 'drako', '__proto__', 'constructor', 3, []]) assert.equal(riderId(bad), 'riko');
});
test('alone, the five rivals are the five riders you did not pick', () => {
  for (const who of ids) { const c = castFor([{ id: 'me', kit: 0, who }, ...ai(5)]); assert.equal(c.me, who); assert.deepEqual(Object.values(c).sort(), [...ids].sort()); }
});
test('two people may be the same rider; order does not matter', () => {
  const list = [{ id: 'a', kit: 0, who: 'volt' }, { id: 'b', kit: 1, who: 'volt' }, { id: 'c', kit: 2, who: 'nobody' }, ...ai(3)], c = castFor(list);
  assert.equal(c.a, 'volt'); assert.equal(c.b, 'volt'); assert.equal(c.c, 'riko');
  const r = [c.r0, c.r1, c.r2]; assert.equal(new Set(r).size, 3); assert.ok(!r.includes('volt') && !r.includes('riko'));
  assert.deepEqual(castFor([...list].reverse()), c);
});
test('the model file has every part and every bone they need, and stays small enough for a phone', () => {
  const file = new URL('../assets/cast.glb', import.meta.url), bytes = readFileSync(file), json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
  const nodes = new Set(json.nodes.map(n => n.name)); for (const c of Object.values(CAST)) for (const p of c.parts) assert.ok(nodes.has(p), p);
  for (const b of ['hips', 'chest', 'scarf3', 'pony3']) assert.ok(nodes.has(b), b);
  assert.ok(bytes.length < 3.4e6, `${bytes.length} bytes`); assert.ok(!existsSync(new URL('../assets/rider.glb', import.meta.url)), 'the old rider file is no longer used');
});
test('a rider with a file of their own has every bone the game poses, a grip in each hand, and a small file', () => {
  const own = Object.entries(CAST).filter(([, c]) => c.model); assert.deepEqual(own.map(([w]) => w), ['ren']);
  for (const [who, c] of own) {
    const bytes = readFileSync(new URL(`../assets/${c.model}.glb`, import.meta.url)), json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString()), nodes = new Set(json.nodes.map(n => n.name));
    const need = ['hips', 'spine', 'chest', 'neck', 'head', ...['upperarm', 'forearm', 'hand', 'thigh', 'shin', 'foot', 'grip'].flatMap(b => [b + 'L', b + 'R']), ...(c.flow ? [1, 2, 3].map(i => c.flow + i) : []), who + '_body', who + '_bits'];
    for (const n of need) assert.ok(nodes.has(n), `${who}: ${n}`); assert.ok(bytes.length < 9e5, `${bytes.length} bytes`);
    const tris = json.meshes.flatMap(m => m.primitives).reduce((n, p) => n + json.accessors[p.indices].count / 3, 0); assert.ok(tris < 22000, `${tris} triangles`);
  }
});
