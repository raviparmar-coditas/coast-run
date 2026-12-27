// Full screen on phones. Browsers allow it only from a tap. Where they do not (some iPhones), the game added to the home screen opens without the browser's bars.
export function makeFull(w = globalThis, onChange = () => {}) {
  const doc = w.document, el = doc.documentElement, ask = el.requestFullscreen ?? el.webkitRequestFullscreen, leave = doc.exitFullscreen ?? doc.webkitExitFullscreen;
  const able = !!(ask && (doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled));
  const app = w.navigator.standalone === true || ['fullscreen', 'standalone'].some(m => w.matchMedia(`(display-mode: ${m})`).matches) && !filled();      // opened from the home screen
  function filled() { return !!(doc.fullscreenElement ?? doc.webkitFullscreenElement); }
  for (const e of ['fullscreenchange', 'webkitfullscreenchange']) doc.addEventListener(e, () => onChange());
  return { able, app, get on() { return app || filled(); },
    async enter() { if (app || filled()) return 'on'; if (!able) return 'cannot'; try { await ask.call(el, { navigationUI: 'hide' }); return 'on'; } catch { return 'cannot'; } },
    async leave() { if (filled()) await leave.call(doc); } };
}
