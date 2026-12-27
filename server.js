// Serves the game for Coditas Lab (and locally: `node server.js`, then http://localhost:3000).
// Only the files the game needs are public: index.html, src/, assets/, vendor/.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { createReadStream, readdirSync, readFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { wifi } from './server/wifi.js';
import { makeRooms, LIMIT } from './server/rooms.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT) || 3000;
const PUBLIC = ['src', 'assets', 'vendor'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.bin': 'application/octet-stream', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

// The network in front of the lab keeps .js files for hours, whatever we ask. So each release serves its
// code from a folder named after its contents (src-1a2b3c.../), and a page can never get old or mixed files.
const hash = createHash('sha256');
for (const f of readdirSync(join(root, 'src')).sort()) hash.update(f).update(readFileSync(join(root, 'src', f)));
const release = `src-${hash.digest('hex').slice(0, 10)}`;
const page = readFileSync(join(root, 'index.html'), 'utf8').replace('src="src/main.js"', `src="${release}/main.js"`);

const web = createServer(async (req, res) => {
  let path; try { path = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '/'); } catch { path = '/nothing'; }      // anyone can send any address: a broken one must not stop the server
  if (path === '/health') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
  if (path === '/' || path === '/index.html') return res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-cache' }).end(page);
  let rel = normalize(path.slice(1)); if (rel.startsWith(release + sep)) rel = 'src' + rel.slice(release.length);
  const allowed = PUBLIC.some(dir => rel.startsWith(dir + sep));
  const file = join(root, rel);
  try {
    if (!allowed || rel.includes('..') || !(await stat(file)).isFile()) throw 0;
    res.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'public, max-age=3600',
    });
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain', 'cache-control': 'no-store' }).end('Not found');
  }
});

// Shared races. Friends reach /ws from the page they opened.
const seconds = () => performance.now() / 1000, rooms = makeRooms({ now: seconds, release });
const sockets = new WebSocketServer({ server: web, path: '/ws', maxPayload: LIMIT.bytes * 2, perMessageDeflate: false });
sockets.on('connection', (ws, req) => {
  const local = /^(localhost|127\.|\[::1\])/.test(req.headers.host ?? '');
  const conn = {
    get lan() { const a = local && wifi(); return a ? `http://${a}:${port}` : undefined; },   // only the host's own browser is told
    send(m) { if (ws.readyState === 1) ws.send(JSON.stringify(m)); }, drop() { ws.terminate(); }, busy: () => ws.bufferedAmount > 32768,
  };
  rooms.open(conn); ws.alive = true;
  ws.on('message', d => rooms.message(conn, d.toString())); ws.on('close', () => rooms.close(conn)); ws.on('error', () => {}); ws.on('pong', () => { ws.alive = true; });
});
setInterval(() => rooms.tick(), 1000 / 60);
setInterval(() => { for (const ws of sockets.clients) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping(); } } }, 5000);   // notices phones that vanish

web.listen(port, '0.0.0.0', () => console.log(`Coast Run on http://localhost:${port}${wifi() ? `, and for friends on this WiFi: http://${wifi()}:${port}` : ''}`));
