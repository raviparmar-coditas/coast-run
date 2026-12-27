// Full screen on phones: in by a tap, remembered when switched off, and an honest answer where the browser cannot.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, existsSync } from 'node:fs';
import { makeFull } from '../src/full.js';
const phone = ({ can = true, refuse = false, app = false, prefix = false } = {}) => {
  const doc = new EventTarget(), el = {}, name = prefix ? 'webkitFullscreenElement' : 'fullscreenElement', change = v => { doc[name] = v; doc.dispatchEvent(new Event(prefix ? 'webkitfullscreenchange' : 'fullscreenchange')); };
  doc.documentElement = el; doc[name] = null; doc.swipeOut = () => change(null);
  if (can) { doc[prefix ? 'webkitFullscreenEnabled' : 'fullscreenEnabled'] = true; el[prefix ? 'webkitRequestFullscreen' : 'requestFullscreen'] = o => { el.asked = o; if (refuse) return Promise.reject(new TypeError('no')); change(el); return prefix ? undefined : Promise.resolve(); }; doc[prefix ? 'webkitExitFullscreen' : 'exitFullscreen'] = () => { change(null); return prefix ? undefined : Promise.resolve(); }; }
  return { document: doc, navigator: { standalone: app }, matchMedia: () => ({ matches: false }) };
};
test('a tap fills the screen and hides the phone\'s own bars', async () => { for (const prefix of [false, true]) { const w = phone({ prefix }), f = makeFull(w); assert.ok(f.able); assert.equal(f.on, false); assert.equal(await f.enter(), 'on'); assert.ok(f.on); assert.equal(w.document.documentElement.asked.navigationUI, 'hide'); assert.equal(await f.enter(), 'on'); await f.leave(); assert.equal(f.on, false); } });
test('it says when the player swiped out of it', async () => { let news = 0; const w = phone(), f = makeFull(w, () => news++); await f.enter(); assert.equal(news, 1); w.document.swipeOut(); assert.equal(news, 2); assert.equal(f.on, false); });
test('a browser that cannot, or will not, says so', async () => { const f = makeFull(phone({ can: false })); assert.equal(f.able, false); assert.equal(await f.enter(), 'cannot'); assert.equal(await makeFull(phone({ refuse: true })).enter(), 'cannot'); });
test('opened from the home screen it already fills the screen', async () => { const f = makeFull(phone({ can: false, app: true })); assert.ok(f.app); assert.ok(f.on); assert.equal(await f.enter(), 'on'); });
test('the home screen gets a name, an icon and the whole screen', () => {
  const at = f => new URL('../' + f, import.meta.url), page = readFileSync(at('index.html'), 'utf8'), href = page.match(/<link rel="manifest" href="([^"]+)"/)?.[1]; assert.ok(href);
  const m = JSON.parse(readFileSync(at(href), 'utf8')); assert.equal(m.display, 'fullscreen'); assert.equal(m.name, 'Coast Run'); assert.equal(new URL(m.start_url, 'https://x.test/' + href).pathname, '/');
  for (const i of m.icons) assert.ok(existsSync(new URL(i.src, at(href))), i.src); assert.ok(existsSync(at(page.match(/<link rel="apple-touch-icon" href="([^"]+)"/)[1])));
});
