// Steering by tilting the phone, for those who choose it. The arrows go on working.
const RAD = Math.PI / 180, clamp = v => Math.max(-1, Math.min(1, v));
export const TILT = { still: 2.5, full: 24, curve: 1.35, smooth: .06 };       // degrees: ignored below, full lock from; curve: gentle near the middle; smooth: seconds

// How far the right side of the picture is below the left, in degrees, however the phone is held.
// beta and gamma say where "up" is as the phone feels it; angle is how far the picture has turned on the phone.
export function lean(beta, gamma, angle = 0) {
  const b = beta * RAD, g = gamma * RAD, a = angle * RAD, x = -Math.cos(b) * Math.sin(g), y = Math.sin(b);
  return -Math.asin(clamp(x * Math.cos(a) - y * Math.sin(a))) / RAD;
}
export function steerOf(degrees) {
  const k = (Math.abs(degrees) - TILT.still) / (TILT.full - TILT.still);
  return k <= 0 ? 0 : Math.sign(degrees) * Math.min(1, k) ** TILT.curve;
}

export function makeTilt(w = globalThis) {
  let wanted = false, live = false, at = 0, last = 0, first = null;
  const angle = () => w.screen?.orientation?.angle ?? w.orientation ?? 0;
  const read = e => {
    if (e.beta == null || e.gamma == null) return;                            // no sensor inside
    const now = lean(e.beta, e.gamma, angle()), dt = Math.max(0, (e.timeStamp - last) / 1000); last = e.timeStamp;
    at = live ? at + (now - at) * (1 - Math.exp(-dt / TILT.smooth)) : now; live = true; first?.();
  };
  function stop() { wanted = live = false; at = 0; w.removeEventListener('deviceorientation', read); }
  // Call it from a tap: iPhones ask the player only then. 'on', 'no' (not allowed), 'none' (no sensor), 'http' (page not secure), 'off' (stopped meanwhile)
  async function start(patience = 1500) {
    if (live) return 'on'; if (!w.isSecureContext) return 'http'; const D = w.DeviceOrientationEvent; if (!D) return 'none';
    wanted = true;
    if (D.requestPermission) { let say; try { say = await D.requestPermission(); } catch { say = 'denied'; } if (!wanted) return 'off'; if (say !== 'granted') { stop(); return 'no'; } }
    w.addEventListener('deviceorientation', read);
    await new Promise(done => { const t = w.setTimeout(done, patience); first = () => { w.clearTimeout(t); first = null; done(); }; });
    if (!wanted) return 'off'; if (!live) { stop(); return 'none'; } return 'on';
  }
  return { start, stop, get live() { return live; }, get steer() { return live ? steerOf(at) : 0; } };
}
