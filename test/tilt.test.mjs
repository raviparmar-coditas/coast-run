// Steering by tilting the phone: which way is right, however it is held, and what happens when the phone says no.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { lean, steerOf, makeTilt, TILT } from '../src/tilt.js';
const near = (a, b, by = .01) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);

test('held upright or flat: right side down is right, left side down is left', () => {
  near(lean(0, 0, 0), 0); near(lean(60, 0, 0), 0); near(lean(0, 20, 0), 20); near(lean(0, -20, 0), -20);
  assert.ok(lean(60, 30, 0) > 10); assert.ok(lean(60, -30, 0) < -10);
});
test('held sideways, either way round', () => {
  near(lean(0, -60, 90), 0); near(lean(20, 0, 90), 20); near(lean(-20, 0, 90), -20);      // top of the phone to the left: raising it lowers your right hand
  for (const a of [270, -90]) { near(lean(0, 60, a), 0); near(lean(20, 0, a), -20); near(lean(-20, 0, a), 20); }
  near(lean(0, 20, 180), -20);
});
test('level is straight on, small leans are gentle, a big lean is full lock', () => {
  assert.equal(steerOf(0), 0); assert.equal(steerOf(TILT.still), 0); assert.equal(steerOf(-TILT.still), 0);
  const mid = steerOf((TILT.still + TILT.full) / 2); assert.ok(mid > .2 && mid < .5, String(mid));
  for (const d of [TILT.full, 60]) { near(steerOf(d), 1); near(steerOf(-d), -1); }
  for (let d = 0, last = 0; d < 40; d += .5) { const s = steerOf(d); assert.ok(s >= last); near(steerOf(-d), -s); last = s; }
});

const phone = ({ secure = true, sensor = true, ask, angle = 0 } = {}) => { const w = new EventTarget(); Object.assign(w, { isSecureContext: secure, screen: { orientation: { angle } }, setTimeout, clearTimeout });
  if (sensor) { w.DeviceOrientationEvent = class {}; if (ask) w.DeviceOrientationEvent.requestPermission = ask; } w.turn = (beta, gamma, timeStamp = 0) => { const e = new Event('deviceorientation'); Object.defineProperty(e, 'timeStamp', { value: timeStamp }); w.dispatchEvent(Object.assign(e, { beta, gamma })); }; return w; };
test('turned on, it follows the phone; turned off, it lets go', async () => {
  const w = phone(), t = makeTilt(w), on = t.start(); assert.equal(t.live, false); w.turn(0, 0, 0); assert.equal(await on, 'on'); assert.ok(t.live);
  for (let i = 1; i < 40; i++) w.turn(0, 30, i * 16); near(t.steer, 1); for (let i = 40; i < 80; i++) w.turn(0, -30, i * 16); near(t.steer, -1);
  t.stop(); assert.equal(t.live, false); assert.equal(t.steer, 0); w.turn(0, 30, 2000); assert.equal(t.steer, 0);
});
test('a shaky hand does not shake the board', async () => {
  const w = phone(), t = makeTilt(w), on = t.start(); w.turn(0, 10, 0); await on; const seen = [];
  for (let i = 1; i < 60; i++) { w.turn(0, 10 + (i % 2 ? 4 : -4), i * 16); if (i > 30) seen.push(t.steer); } assert.ok(Math.max(...seen) - Math.min(...seen) < .12);
});
test('an iPhone asks first, and no means no', async () => {
  let asked = 0; const yes = phone({ ask: async () => { asked++; return 'granted'; } }), t = makeTilt(yes), on = t.start(); assert.equal(asked, 1, 'asked within the tap itself'); setTimeout(() => yes.turn(0, 0), 20); assert.equal(await on, 'on');
  assert.equal(await makeTilt(phone({ ask: async () => 'denied' })).start(), 'no');
  assert.equal(await makeTilt(phone({ ask: async () => { throw new Error('NotAllowedError'); } })).start(), 'no');
});
test('no sensor, or a page that is not secure: it says so and stays off', async () => {
  assert.equal(await makeTilt(phone({ sensor: false })).start(), 'none'); assert.equal(await makeTilt(phone({ secure: false })).start(), 'http');
  const w = phone(), t = makeTilt(w), on = t.start(60); w.turn(null, null); assert.equal(await on, 'none'); assert.equal(t.live, false);     // computers send one empty reading
});
test('switched off while the phone is still asking: stays off', async () => {
  let yes; const w = phone({ ask: () => new Promise(r => { yes = r; }) }), t = makeTilt(w), on = t.start(60); t.stop(); yes('granted'); assert.equal(await on, 'off'); w.turn(0, 30); assert.equal(t.live, false);
});
