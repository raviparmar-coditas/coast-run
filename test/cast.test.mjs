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
const HAIR = { riko: ['tailL', 'tailR'], kage: ['scarf'], bones: ['mane'], ren: ['pony'] };   // what streams in the wind
test('every rider has a file with each bone the game poses and a grip in each hand, small enough for a phone', () => {
  for (const who of ids) {
    const bytes = readFileSync(new URL(`../assets/${who}.glb`, import.meta.url)), json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString()), nodes = new Set(json.nodes.map(n => n.name));
    const need = ['hips', 'spine', 'chest', 'neck', 'head', ...['upperarm', 'forearm', 'hand', 'thigh', 'shin', 'foot', 'grip'].flatMap(b => [b + 'L', b + 'R']), ...(HAIR[who] ?? []).flatMap(c => [1, 2, 3].map(i => c + i)), who + '_body', who + '_bits'];
    for (const n of need) assert.ok(nodes.has(n), `${who}: ${n}`); assert.ok(bytes.length < 9e5, `${who}: ${bytes.length} bytes`);
    const tris = json.meshes.flatMap(m => m.primitives).reduce((n, p) => n + json.accessors[p.indices].count / 3, 0); assert.ok(tris < 22500, `${who}: ${tris} triangles`);
  }
  assert.ok(!existsSync(new URL('../assets/cast.glb', import.meta.url)), 'the old riders are no longer used');
});
