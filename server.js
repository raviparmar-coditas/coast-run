// Serves the game for Coditas Lab (and locally: `node server.js`, then http://localhost:3000).
// Only the files the game needs are public: index.html, src/, assets/, vendor/.
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT) || 3000;
const PUBLIC = ['src', 'assets', 'vendor'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.glb': 'model/gltf-binary' };

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/health') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
  const rel = path === '/' ? 'index.html' : normalize(path.slice(1));
  const allowed = rel === 'index.html' || PUBLIC.some(dir => rel.startsWith(dir + sep));
  const file = join(root, rel);
  try {
    if (!allowed || rel.includes('..') || !(await stat(file)).isFile()) throw 0;
    // code is always fetched fresh, or a release could mix old and new files and fail to start
    res.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'cache-control': rel === 'index.html' || rel.startsWith('src' + sep) ? 'no-cache' : 'public, max-age=3600',
    });
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
  }
}).listen(port, '0.0.0.0', () => console.log(`Coast Run on http://localhost:${port}`));
