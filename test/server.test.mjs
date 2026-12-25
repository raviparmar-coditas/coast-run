import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';

const port = 20000 + process.pid % 20000, url = p => `http://127.0.0.1:${port}/${p}`;
let server;
before(async () => {
  server = spawn('node', [new URL('../server.js', import.meta.url).pathname], { env: { ...process.env, PORT: port } });
  await new Promise(r => server.stdout.once('data', r));
});
after(() => server.kill());
const entry = async () => (await (await fetch(url(''))).text()).match(/<script type="module" src="([^"]+)"/)[1];

test('the page loads code from an address that belongs to this release', async () => {
  const src = await entry(); assert.match(src, /^src-[0-9a-f]{10}\/main\.js$/);
  for (const f of ['main.js', 'boost.js']) {
    const r = await fetch(url(src.replace('main.js', f)));
    assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'text/javascript; charset=utf-8');
    assert.equal(await r.text(), readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'));
  }
});

test('code of another release is not found, and nobody may remember that', async () => {
  const r = await fetch(url('src-0000000000/main.js')); assert.equal(r.status, 404); assert.equal(r.headers.get('cache-control'), 'no-store');
});

test('nothing outside the game is served', async () => {
  const v = (await entry()).split('/')[0];
  for (const p of ['package.json', 'server.js', `${v}/../server.js`, `${v}/%2e%2e/server.js`, `${v}/..%2fserver.js`, 'src/..%2fserver.js']) assert.equal((await fetch(url(p))).status, 404, p);
  assert.equal((await fetch(url('health'))).status, 200); assert.equal((await fetch(url('assets/rider.glb'))).status, 200);
});
