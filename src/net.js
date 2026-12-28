// This device's side of a shared race: the connection, the server's clock, and where everyone else is right now.
import { ruled } from './race.js';
import { newRide, knock, trick } from './physics.js';
import { damp } from './track.js';
import { STUNTS } from './air.js';
import { F, COMBO, BLOCK, SUPER, charge, spent, strike, chained, blocks, stagger, parry } from './fight.js';
import { fill, earn, placeCans } from './boost.js';
import { pack, unpack, ahead } from './wire.js';

const SEND = .05, LATE = .15, BLEND = 20, JUMP = 8, RETRY = 1, GIVE_UP = 12;
const SMOOTH = ['psi', 'lean', 'steer', 'tuck', 'slide', 'push', 'brake', 'load', 'kick', 'kickAim', 'jolt'], PLAIN = ['v', 'slideDir', 'crashed', 'kickSide', 'joltSide', 'balance', 'shove', 'nitro', 'mercy', 'form', 'open', 'swing', 'vh', 'stunt'];

// track: the road, or a function that gives the road with a certain name.
// on(kind, message): 'seat', 'room', 'err', 'grid', 'over', 'shut', 'lost', 'back'. now: seconds, any starting point.
export function makeNet({ url, track: roads, on, now = () => performance.now() / 1000, open = u => new WebSocket(u), release = '' }) {
  let track = typeof roads === 'function' ? roads('coast') : roads, sock = null, up = false, want = null, seat = null, lostAt = 0, retryAt = 0, pingAt = 0, sentAt = 0, pings = [], inbox = [], race = null;
  const net = { room: null, views: [], cars: [], cans: [], get race() { return race; }, get seat() { return seat; }, get up() { return up; } };
  const send = m => { if (up) sock.send(JSON.stringify(m)); };
  const ping = () => { pingAt = now(); send({ t: 'ping', c: pingAt }); };

  function connect() {
    let mine; try { mine = sock = open(url); } catch { return gone(); }
    mine.onopen = () => { if (mine !== sock) return; up = true; ping(); if (want) send({ ...want, v: release || undefined }); };
    mine.onmessage = e => { if (mine === sock) hear(JSON.parse(e.data)); };
    mine.onclose = mine.onerror = () => { if (mine === sock) { sock = null; up = false; gone(); } };
  }
  function gone() {
    if (!want) return;
    if (!seat) { want = null; return on('err', { m: 'Could not reach the host. Is the game still running there?' }); }
    if (!lostAt) { lostAt = now(); on('lost', { trying: true }); }
    retryAt = now() + RETRY;
  }
  function giveUp() { reset(); on('lost', { trying: false }); }
  function reset() { const s = sock; sock = null; up = false; want = seat = race = net.room = null; lostAt = retryAt = 0; pings = []; inbox = []; net.views = []; net.cars = []; if (s) s.close(); }

  // The server's clock: trust the quickest of the last ten pings.
  net.time = () => now() + (pings.length ? pings.reduce((m, p) => p.trip < m.trip ? p : m).off : 0);

  function hear(m) {
    if (m.t === 'pong') { const trip = now() - m.c; pings.push({ trip, off: m.s + trip / 2 - now() }); if (pings.length > 10) pings.shift(); if (pings.length < 6) ping(); return; }
    if (m.t === 'seat') { seat = { code: m.code, id: m.id, token: m.token }; want = { t: 'join', code: m.code, token: m.token, name: want?.name, who: want?.who }; if (lostAt) { lostAt = 0; on('back', m); } on('seat', m); return; }
    if (m.t === 'room') { net.room = m; on('room', m); return; }
    if (m.t === 'err') { if (!seat || m.why === 'code') { const had = !!seat; reset(); on(had ? 'shut' : 'err', m); } else on('err', m); return; }
    if (m.t === 'shut') { reset(); on('shut', m); return; }
    if (m.t === 'over') { race = null; on('over', m); return; }
    if (m.t === 'grid') return grid(m);
    if (m.t === 'snap') return snap(m);
    if (m.t === 'car') { net.cars.push({ ...m.c, from: m.c.s, at: m.at }); return; }
    if (m.t === 'uncar') { const i = net.cars.findIndex(c => c.id === m.id); if (i >= 0) net.cars.splice(i, 1); return; }
    inbox.push(m);
  }
  function grid(m) {
    if (typeof roads === 'function') track = roads(m.road);
    const same = race && race.goAt === m.goAt, me = m.riders.find(r => r.id === seat.id);
    net.cars.splice(0, net.cars.length, ...m.cars.map(c => ({ ...c, from: c.s, at: m.at })));
    if (!same) {
      net.cans = placeCans(track); inbox = []; race = { goAt: m.goAt, me, sim: m.goAt };
      net.views = m.riders.filter(r => r !== me && !r.left).map(r => Object.assign(newRide(track), { id: r.id, name: r.name, kit: r.kit, who: r.who, ai: r.ai, s: r.s, d: r.d, ahead: r.s > me.s, beaten: false, es: 0, ed: 0, eh: 0, at: m.goAt, finished: r.finished, time: r.time, ...r.ai && ruled(m.level) }));
      for (const v of net.views) v.raw = { ...v };
    }
    for (const i of m.taken) net.cans[i].taken = true;
    if (!same) on('grid', { goAt: m.goAt, road: m.road, level: m.level, me, you: m.you && unpack(m.you) });
  }
  function snap(m) {
    if (!race) return;
    const t = net.time();
    for (const [id, at, away, ...list] of m.r) {
      const v = net.views.find(x => x.id === id); if (!v) continue;
      v.away = !!away; if (at <= v.at) continue;
      const raw = unpack(list); if (!raw) continue;
      const old = ahead(v.raw, t - v.at, track), p = ahead(raw, t - at, track); v.eh += (old.h ?? v.raw.h) - (p.h ?? raw.h); v.raw = raw; v.at = at;
      v.es += old.s - p.s; v.ed += old.d - p.d; if (Math.hypot(v.es, v.ed) > JUMP) v.es = v.ed = 0;     // both guesses are for this very moment; the difference is blended away below
    }
  }

  net.create = (name, who, road, level) => { reset(); want = { t: 'create', name, who, road, level }; connect(); };
  net.join = (code, name, token, who) => { reset(); want = { t: 'join', code, name, token, who }; connect(); };
  net.pick = (what, id) => { if (want && what === 'who') want.who = id; send({ t: what, [what]: id }); };   // your rider ('who'), or as host the 'road' or the 'level'
  net.leave = () => { send({ t: 'leave' }); reset(); };
  net.start = () => send({ t: 'start' });
  net.finish = q => send({ t: 'fin', time: q.time });
  net.claim = e => race && send(e.type === 'strike' ? { t: 'strike', id: e.id, side: e.side, at: race.sim } : e.type === 'blast' ? { t: 'blast', at: race.sim } : { t: 'grab', i: e.i });

  // Call often. Keeps the connection alive, reports your rider, and moves everyone else to where they are now.
  net.frame = (q, dt) => {
    const t = now();
    if (lostAt && t - lostAt > GIVE_UP) return giveUp();
    if (lostAt && !sock && t >= retryAt) connect();
    if (up && t - pingAt > 5) ping();
    if (!race) return;
    const s = net.time();
    if (q && s >= race.goAt && t - sentAt >= SEND) { sentAt = t; send({ t: 'st', at: +race.sim.toFixed(4), q: pack(q) }); }
    for (const c of net.cars) c.s = c.from + c.v * (s - c.at);
    const fade = Math.exp(-BLEND * dt);
    for (const v of net.views) {
      const p = s < race.goAt ? v.raw : ahead(v.raw, s - v.at, track); v.es *= fade; v.ed *= fade; v.s = p.s + v.es; v.d = p.d + v.ed; v.eh *= fade; v.h = Math.max(0, (p.h ?? v.raw.h) + v.eh); v.spun = v.raw.stunt ? Math.min(1, v.raw.spun + Math.max(0, s - v.at) / STUNTS[Math.abs(v.raw.stunt)].secs) : 0;
      for (const k of PLAIN) v[k] = v.raw[k];
      for (const k of SMOOTH) v[k] = damp(v[k], v.raw[k], 22, dt);
    }
  };

  // How many steps of length dt your rider must take to be where the shared clock says it is. race.sim is the
  // moment your rider's state is true for: reports carry that, not the moment they were sent.
  net.steps = (q, dt) => {
    if (!race || net.time() < race.goAt) return 0;
    if (net.time() - race.sim > .3) race.sim = net.time() - .1;            // this device slept: carry on from here
    const n = Math.max(0, Math.floor((net.time() - race.sim) / dt + 1e-6));
    if (!q.finished) q.time = race.sim - race.goAt;
    race.sim += n * dt; return n;
  };

  // What the server has decided since last time, applied to your rider q. Returns events, as the solo rules do.
  net.news = q => {
    const events = [], view = id => net.views.find(v => v.id === id), me = seat?.id;
    for (const m of inbox.splice(0)) {
      if (m.t === 'hit' && m.b === me) {
        const a = view(m.a); if (!a || q.crashed || q.finished || q.mercy) continue;
        a.kickSide = m.side;
        if (blocks(q, m.side, LATE)) { parry(q, a); send({ t: 'block', id: m.a }); const e = { type: 'block', name: a.name, id: m.a, pts: BLOCK.pts }; earn(q, e); events.push(e, ...charge(q)); continue; }   // only this device knows when you swung
        events.push(strike(a, q, m.form) ? { ...knock(q, 'kick')[0], name: a.name, who: a.who, form: m.form } : { type: 'kicked', name: a.name, who: a.who, form: m.form });
      } else if (m.t === 'hit' && m.a === me) {
        const b = view(m.b); if (!b || q.finished) continue;
        const pts = COMBO.pts[m.form] ?? F.hit; q.foe = b; trick(q, pts); chained(q, m.form); const e = { type: 'kick', name: b.name, id: m.b, pts, form: m.form }; earn(q, e); events.push(e, ...charge(q));
      } else if (m.t === 'blast') {
        const a = view(m.a); if (m.a !== me) events.push({ type: 'blast', id: m.a, name: a?.name });
        if (m.a === me && !q.finished) { spent(q); trick(q, SUPER.pts); events.push({ type: 'super', count: m.hit.length, names: m.hit.map(id => view(id)?.name), pts: SUPER.pts }); }
        else if (a && m.hit.includes(me) && !q.crashed && !q.finished && !q.mercy) { q.hitBy = q.foe = a; q.jolt = 1; q.joltSide = q.d < a.d ? -1 : 1; events.push({ ...knock(q, 'kick')[0], name: a.name, who: a.who, form: 3 }); }
      } else if (m.t === 'block') {
        const b = view(m.b); if (m.a === me && b && !q.crashed && !q.finished) { stagger(q, b); events.push({ type: 'blocked', name: b.name, id: m.b }); }
      } else if (m.t === 'down' && m.by === me) {
        q.downs++; if (q.finished) continue;
        trick(q, F.down); const e = { type: 'down', name: view(m.id)?.name ?? 'Rider', pts: F.down }; earn(q, e); events.push(e);
      } else if (m.t === 'can') {
        if (m.by === me && net.cans[m.i]) { net.cans[m.i].taken = true; fill(q, 1); events.push({ type: 'can' }); }      // the others' are still on the road for you
      } else if (m.t === 'fin') { const v = view(m.id); if (v) { v.finished = true; v.time = m.time; } events.push({ type: 'home', id: m.id, time: m.time, name: v?.name }); }
      else if (m.t === 'left') { const v = view(m.id); net.views = net.views.filter(x => x !== v); events.push(m.id === me ? { type: 'out' } : { type: 'left', id: m.id, name: v?.name }); }
    }
    return events;
  };
  return net;
}
