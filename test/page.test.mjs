// The page itself: one name, one thing; and everything the game looks up by name exists.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), page = read('index.html'), ids = [...page.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
test('no two things on the page share a name', () => assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []));
test('whatever the game looks up by name is on the page', () => {
  for (const f of readdirSync(new URL('../src/', import.meta.url))) for (const m of read('src/' + f).matchAll(/(?:\$|getElementById)\('([\w-]+)'\)/g)) assert.ok(ids.includes(m[1]), `${f}: ${m[1]}`);
});
test('the power bar has a mark for every hit it takes', async () => { const { SUPER } = await import('../src/fight.js'); for (const m of page.matchAll(/class="power"[^>]*>((?:<i><\/i>)+)/g)) assert.equal(m[1].length / 7, SUPER.hits); });
test('tilt steering can be switched on wherever a phone shows a menu', () => { assert.match(page, /<button id="btilt">/); assert.match(page, /id="tiltsay"/); for (const s of ['#menu.paused', '#menu.how', '#menu.shared:not(.end)']) assert.ok(page.includes(`.touch ${s} `) && new RegExp(`\\.touch ${s.replace(/[.()#]/g, '\\$&')} (:is\\()?#btilt`).test(page), s); });
