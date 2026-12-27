import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

const root = new URL('..', import.meta.url).pathname, read = p => readFileSync(join(root, p), 'utf8');
const src = readdirSync(join(root, 'src')).filter(f => f.endsWith('.js')).map(f => [f, read('src/' + f)]);

test('everything the game asks the WebGPU painter for is there', () => {
  const kit = read('src/webgpu.js').match(/return \{ renderer, ([^}]+)\};/)[1].split(',').map(s => s.trim());
  const asked = src.flatMap(([f, t]) => f === 'webgpu.js' ? [] : [...t.matchAll(/paint\.gpu\??\.(\w+)/g)].map(m => [f, m[1]]));
  assert.ok(asked.length > 15); for (const [f, name] of asked) assert.ok(kit.includes(name), `${f} asks for ${name}`);
});

test('every file the WebGPU painter needs is served from vendor', () => {
  const map = JSON.parse(read('index.html').match(/<script type="importmap">([\s\S]+?)<\/script>/)[1]).imports, seen = new Set();
  const where = (name, from) => { if (name[0] === '.') return join(dirname(from), name); const k = map[name] ? name : Object.keys(map).find(k => k.endsWith('/') && name.startsWith(k)); assert.ok(k, `${name} is not in the import map`); return join(root, map[k] + name.slice(k.length)); };
  (function follow(file) {
    if (seen.has(file)) return; seen.add(file); assert.ok(existsSync(file), file);
    for (const m of readFileSync(file, 'utf8').matchAll(/^(?:import|export)\s[^'"`;()]*?\sfrom\s+['"]([^'"\n]+)['"]/gm)) follow(where(m[1], file));
  })(join(root, 'src/webgpu.js'));
  assert.ok(seen.size > 6);
});

test('a phone, an old browser and ?webgl never load it', () => {
  const main = read('src/main.js'); assert.doesNotMatch(main, /^import .*webgpu/m); assert.match(main, /LITE && !ask\.has\('webgpu'\)/); assert.match(main, /ask\.has\('webgl'\)/);
});
