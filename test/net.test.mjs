// Whole shared races between simulated devices, over a simulated network with delay, unevenness and dropouts.
import test from 'node:test';
import { airborne, airtime } from '../src/air.js';
import assert from 'node:assert/strict';
import { buildTrack, mulberry } from '../src/track.js';
import { newRide, autopilot } from '../src/physics.js';
import { stepOwn, place } from '../src/race.js';
import { target } from '../src/fight.js';
import { makeNet } from '../src/net.js';
import { makeRooms } from '../server/rooms.js';

const roads = Object.fromEntries(['coast', 'mountain', 'island'].map(id => [id, buildTrack(id)])), DT = 1 / 120;
const leap = (q, track) => airborne(q) ? { jump: !q.stunt && airtime(q) > .7, down: false, slide: false } : { jump: !q.h && q.time % 4 < DT * 1.5 && Math.abs(track.curvature(q.s + 14)) < .012 };
function play({ people = 2, seed = 1, delay = .003, jitter = .002, drop = null, kicks = true, max = 260, road = 'coast', whos = [], leaps = false }) {
  const track = roads[road];
  let t = 1000, order = 0; const rand = mulberry(seed), queue = [], rooms = makeRooms({ track: roads.coast, now: () => t, pick: n => Math.floor(rand() * n) });
  const after = (at, f) => queue.push([at, order++, f]);
  const link = () => {                                 // TCP: late, but never out of order
    const ends = {}, line = f => { let last = 0; return m => { last = Math.max(last, t + delay + (rand() * 2 - 1) * jitter); after(last, () => f(m)); }; };
    let live = true; const conn = { send: line(m => live && ends.onmessage?.({ data: JSON.stringify(m) })), drop: () => cut() };
    const up = line(m => live && rooms.message(conn, m)), cut = () => { if (!live) return; live = false; rooms.close(conn); ends.onclose?.(); };
    Object.assign(ends, { send: up, close: cut, cut }); after(t + delay, () => { if (device.offline?.()) return cut(); rooms.open(conn); ends.onopen?.(); }); const device = { offline: null }; ends.device = device; return ends;
  };
  const devices = Array.from({ length: people }, (_, i) => {
    const D = { i, q: null, log: [], board: null, skew: i * 37.7, sock: null, off: false, err: [] };
    D.net = makeNet({ url: 'x', track: id => roads[id], now: () => t + D.skew, open: () => { D.sock = link(); D.sock.device.offline = () => D.off; return D.sock; }, on: (k, m) => {
      D.log.push(k); if (k === 'grid') { D.q = Object.assign(newRide(track), { s: m.me.s, d: m.me.d, id: m.me.id, who: m.me.who, road: m.road, line: 1 + i % 3 }); D.go = m.goAt; } if (k === 'over') D.board = m.board;
    } }); return D;
  });
  const close = [], high = [], step = () => {
    t += 1 / 60; queue.sort((a, b) => a[0] - b[0] || a[1] - b[1]); while (queue.length && queue[0][0] <= t) queue.shift()[2]();
    rooms.tick();
    for (const D of devices) {
      const q = D.q; D.net.frame(q, 1 / 60); if (!q) continue;  D.up = airborne(q) ? (D.up ?? 0) + 1 : 0;     // frames off the ground
      for (const e of D.net.news(q)) D.log.push(e.type);
      for (let k = D.net.steps(q, DT); k > 0; k--) for (const e of stepOwn(q, D.net.views, { ...autopilot(q, track, D.net.cars, [q, ...D.net.views]), kick: kicks && !!target(q, D.net.views), boost: q.tank >= 1 && Math.abs(track.curvature(q.s + 30)) < .01, ...(leaps && leap(q, track)) }, DT, track, D.net.cars, D.net.cans)) {
        if (e.type === 'strike' || e.type === 'grab' || e.type === 'blast') D.net.claim(e); if (e.type === 'finish') D.net.finish(q); D.log.push(e.type);
      }
    }
    for (const A of devices) for (const B of devices) if (A !== B && A.q && B.q && !A.off && !B.off && !A.q.finished && !B.q.finished && Math.abs(A.q.s - B.q.s) < 8 && !B.q.crashed && Math.abs(B.q.shove) < .3 && B.q.v > 8 && A.net.time() > A.go + 1) {   // a shove or a fall is news: nobody can guess it before they hear
      const v = A.net.views.find(x => x.id === B.q.id); if (v && !v.away) close.push(Math.hypot(v.s - B.q.s, v.d - B.q.d)); if (v && !v.away && B.up > 12) high.push([Math.abs(v.h - B.q.h), +(v.stunt === B.q.stunt)]); }
  };
  const until = (f, secs, what) => { for (const end = t + secs; !f();) { assert.ok(t < end, `gave up waiting for ${what}`); step(); } };
  devices[0].net.create('P0', whos[0], road); until(() => devices[0].net.seat, 5, 'a seat');
  for (const D of devices.slice(1)) D.net.join(devices[0].net.seat.code, 'P' + D.i, undefined, whos[D.i]);
  until(() => devices[0].net.room?.players.length === people, 5, 'everyone'); until(() => devices.every(D => D.net.time() && D.log.includes('seat')), 5, 'clocks'); devices[0].net.start(); until(() => devices.every(D => D.q), 5, 'the grid');
  const go = t; until(() => { if (drop) { const D = devices[drop.who], on = t - go > drop.at && t - go < drop.at + drop.secs; if (on && !D.off) { D.off = true; D.sock?.cut(); } if (!on && D.off) D.off = false; } return devices.every(D => D.board || D.off); }, max, 'the finish');
  close.sort((a, b) => a - b); return { devices, rooms, high, near: close.length / 60, p95: close[Math.floor(close.length * .95)] ?? 0, secs: t - go };
}
const count = (R, k) => R.devices.map(D => D.log.filter(x => x === k).length);
function check(name, R) {
  const [a] = R.devices; for (const D of R.devices) if (D.board) assert.deepEqual(D.board, a.board, 'everyone sees the same results');
  assert.equal(a.board.length, 6); for (const D of R.devices) assert.ok(Math.abs(a.board.find(r => r.id === D.q.id).time - D.q.time) < 1.01, 'your time is your time');
  console.log(`  ${name}: ${R.secs.toFixed(0)} s, side by side ${R.near.toFixed(0)} s, 95% within ${R.p95.toFixed(2)} m, landed ${count(R, 'kick')}, taken ${count(R, 'kicked')}, blocks ${count(R, 'block')}, blocked ${count(R, 'blocked')}, downs ${count(R, 'down')}, floored ${R.devices.map(D => D.q.crashes)}, cans ${count(R, 'can')}`);
}

test('two people on a good WiFi', () => { const R = play({}); check('WiFi, 2', R); assert.ok(R.p95 < .25); });
test('six people, all kicking', () => { const R = play({ people: 6, seed: 2 }); check('WiFi, 6', R); assert.ok(R.p95 < .3); assert.ok(count(R, 'kick').reduce((a, b) => a + b) > 5); });
test('blocks work between friends, near and far: whoever is blocked hears of it', () => {
  for (const [delay, jitter] of [[.003, .002], [.06, .02]]) {
    let made = 0, heard = 0; for (const seed of [11, 12]) { const R = play({ people: 6, seed, delay, jitter, whos: ['ren', 'volt', 'riko', 'kage', 'bones', 'spark'] }); check(`blocks, ${delay * 1000} ms`, R); made += count(R, 'block').reduce((a, b) => a + b); heard += count(R, 'blocked').reduce((a, b) => a + b); }
    assert.ok(made >= 3, `${made} blocks`); assert.ok(heard >= made * .6 && heard <= made, `${heard} of ${made} heard`);         // not when they fell or finished meanwhile
  }
});
test('slow and uneven: 150 ms there and back, give or take 50', () => {
  const far = []; for (let seed = 1; seed <= 24; seed++) { const R = play({ people: 3, seed, delay: .075, jitter: .025 }); check('slow, 3', R); far.push(R.p95); }
  const mean = far.reduce((a, b) => a + b) / far.length; assert.ok(mean < .5 && Math.max(...far) < .7, far.map(x => x.toFixed(2)).join(', '));    // single races differ by .08, so many: over 80 of them it was .43 on average, .64 at worst (.44 without super attacks)
});
test('everyone sees your jumps and stunts, at the height you are', () => {
  const R = play({ people: 3, seed: 4, delay: .04, jitter: .02, leaps: true }); check('jumps, 3', R); assert.ok(count(R, 'stunt').every(n => n > 3), String(count(R, 'stunt')));
  const far = R.high.map(x => x[0]).sort((a, b) => a - b), same = R.high.reduce((m, x) => m + x[1], 0) / far.length; assert.ok(far.length > 100, `${far.length} looks`); console.log(`  95% within ${far[far.length * .95 | 0].toFixed(2)} m of the true height, stunt right ${(same * 100).toFixed(0)}% of the time`);
  assert.ok(far[far.length * .95 | 0] < .5); assert.ok(same > .75);
});
test('three seconds without network: back in the same race', () => { const R = play({ people: 3, seed: 5, drop: { who: 1, at: 30, secs: 3 } }); check('dropout', R); assert.ok(R.devices[1].log.includes('back')); assert.ok(!R.devices[0].log.includes('left')); });
test('gone for good: the others race on', () => { const R = play({ people: 3, seed: 6, drop: { who: 2, at: 25, secs: 999 } }); const a = R.devices[0]; assert.ok(a.board.at(-1).left); assert.ok(a.log.includes('left')); assert.ok(R.devices[2].log.filter(k => k === 'lost').length >= 1); });
test('every canister is there for everybody: whoever rides over one gets it, also behind others', () => {
  const R = play({ people: 6, seed: 7, kicks: false }), got = count(R, 'can'), took = R.devices.map(D => D.net.cans.flatMap((c, i) => c.taken ? [i] : [])); check('cans, 6', R);
  assert.deepEqual(got, count(R, 'grab'), 'nobody is refused'); assert.deepEqual(took.map(l => l.length), got, 'and only your own are gone');
  assert.ok(took.some((a, n) => took.some((b, k) => n < k && a.some(i => b.includes(i)))), `nobody shared one: ${JSON.stringify(took)}`);
});

for (const [road, whos] of [['coast', ['bones', 'riko']], ['mountain', ['kage', 'spark', 'volt', 'kage']], ['island', ['ren', 'volt', 'riko']]]) test(`${road}: weapons over an uneven network`, () => {
  const R = play({ people: whos.length, seed: 3, delay: .04, jitter: .02, road, whos }); check(`${road}, ${whos.length} people`, R);
  for (const D of R.devices) { assert.equal(D.q.road, road); assert.equal(D.q.who, whos[D.i]); for (const v of D.net.views) if (!v.ai) assert.equal(v.who, whos[+v.name.slice(1)]); }
  const seen = R.devices.map(D => JSON.stringify([...D.net.views, D.q].map(v => [v.id, v.who]).sort())); assert.ok(seen.every(s => s === seen[0]), 'everyone sees the same riders'); assert.ok(count(R, 'kick').reduce((a, b) => a + b) > 0, 'some weapons landed');
});
