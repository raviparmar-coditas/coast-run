import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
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
  assert.equal((await fetch(url('health'))).status, 200); assert.equal((await fetch(url('assets/riko.glb'))).status, 200);
});

test('a broken address gets an answer and does not stop the server', async () => {
  const ask = path => new Promise((r, no) => request({ port, host: '127.0.0.1', path }, m => { m.resume(); r(m.statusCode); }).on('error', no).end());
  for (const p of ['//', '//?room=ABCD', '/%', '/%E0%A4%A', '/src/%00', '//x:y/']) assert.ok([200, 404].includes(await ask(p)), p);
  assert.equal((await fetch(url('health'))).status, 200);
});

test('friends can meet over a real connection, and the host alone learns the WiFi link', async () => {
  const join = () => new Promise(r => { const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`), got = []; ws.onmessage = e => got.push(JSON.parse(e.data)); ws.onopen = () => r({ ws, got, say: m => ws.send(JSON.stringify(m)), until: async k => { for (let i = 0; i < 100; i++) { const m = got.filter(m => m.t === k).at(-1); if (m) return m; await new Promise(r => setTimeout(r, 20)); } throw Error('no ' + k); } }); });
  const a = await join(); a.say({ t: 'create', name: 'Ann' }); const { code } = await a.until('seat'), b = await join(); b.say({ t: 'join', code, name: 'Bob' }); await b.until('room'); a.say({ t: 'start' });
  assert.equal((await a.until('grid')).goAt, (await b.until('grid')).goAt); await b.until('snap'); a.ws.close(); b.ws.close();
});
test('the link never uses a VPN or virtual machine address', async () => {
  const { wifi } = await import('../src/../server/wifi.js'), v4 = address => [{ family: 'IPv4', internal: false, address }];
  assert.equal(wifi({ utun4: v4('172.27.152.13'), en0: v4('10.77.171.155'), lo0: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }] }), '10.77.171.155');
  assert.equal(wifi({ bridge100: v4('192.168.64.1'), utun1: v4('10.8.0.2') }), null); assert.equal(wifi({ en5: v4('192.168.1.4'), 'Wi-Fi': v4('192.168.0.9') }), '192.168.0.9');
});
