// The page itself: one name, one thing; and everything the game looks up by name exists.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), page = read('index.html'), ids = [...page.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
test('no two things on the page share a name', () => assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []));
test('whatever the game looks up by name is on the page', () => {
  for (const f of readdirSync(new URL('../src/', import.meta.url))) for (const m of read('src/' + f).matchAll(/(?:\$|getElementById)\('([\w-]+)'\)/g)) assert.ok(ids.includes(m[1]), `${f}: ${m[1]}`);
});
