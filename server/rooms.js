// Rooms: codes, names, who is host, who is connected. Hands races to shared.js and passes messages along.
// A connection is anything with send(object) and drop(). Times are in seconds.
import { randomBytes, randomInt } from 'node:crypto';
import { makeShared, RIDERS, R } from './shared.js';
import { buildTrack } from '../src/track.js';
import { courseId } from '../src/courses.js';
import { riderId } from '../src/cast.js';
import { levelId } from '../src/levels.js';

export const LIMIT = { rooms: 50, tries: 10, idle: 600, bytes: 2048, rate: 60, name: 12, away: 10 };
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ', COUNTDOWN = 4, SNAP = .05;   // no I, L or O: too easy to misread
export const cleanName = n => String(n ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, LIMIT.name).trim() || 'Rider';

// pick(n): a whole number below n. Tests pass their own, so that a race can be repeated.
// track: use this one as the coast.
export function makeRooms({ track, now, release = '', pick = randomInt }) {
  const roads = new Map(track ? [['coast', track]] : []), roadOf = id => roads.get(id) ?? roads.set(id, buildTrack(id)).get(id);
  const rooms = new Map(), who = new Map();            // who: connection -> { room, id, ... }

  const tell = (room, msg) => { for (const p of room.players) p.conn?.send(msg); };
  const show = room => { for (const p of room.players) p.conn?.send({ t: 'room', code: room.code, you: p.id, host: room.players[0].id, racing: !!room.race, road: room.road, level: room.level, lan: p.conn.lan,
    players: room.players.map(x => ({ id: x.id, name: x.name, kit: x.kit, who: x.who, on: !!x.conn })) }); };
  const fail = (conn, m, why) => conn.send({ t: 'err', m, why });

  function enter(conn, room, { name, who: rider }) {
    const taken = new Set(room.players.map(p => p.name)); let label = cleanName(name);
    for (let i = 2; taken.has(label); i++) label = `${cleanName(name).slice(0, LIMIT.name - 2).trim()} ${i}`;
    const kit = [...Array(RIDERS).keys()].find(k => !room.players.some(p => p.kit === k));
    const p = { id: 'p' + room.next++, name: label, kit, who: riderId(rider), token: randomBytes(12).toString('hex'), conn, gone: 0 };
    room.players.push(p); room.used = now(); who.get(conn).room = room; who.get(conn).p = p;
    conn.send({ t: 'seat', code: room.code, id: p.id, token: p.token }); show(room);
  }
  function remove(room, p) {
    room.players.splice(room.players.indexOf(p), 1);
    if (p.conn && who.has(p.conn)) who.get(p.conn).room = who.get(p.conn).p = null;
    if (room.race) for (const m of room.race.leave(p.id)) tell(room, m);
    if (room.players.length) show(room); else rooms.delete(room.code);
  }
  function create(conn, m) {
    if (rooms.size >= LIMIT.rooms) return fail(conn, 'All rooms are in use. Try again in a few minutes.');
    let code; do code = Array.from({ length: 4 }, () => LETTERS[pick(LETTERS.length)]).join(''); while (rooms.has(code));
    const room = { code, players: [], race: null, road: courseId(m.road), level: levelId(m.level), next: 1, used: now(), snap: 0 }; rooms.set(code, room); enter(conn, room, m);
  }
  function join(conn, m) {
    const w = who.get(conn), t = now(); w.tries = w.tries.filter(x => t - x < 60);
    if (w.tries.length >= LIMIT.tries) return fail(conn, 'Too many tries. Wait a minute.');
    w.tries.push(t);
    const room = rooms.get(String(m.code ?? '').toUpperCase().trim()); if (!room) return fail(conn, 'No room has that code.', 'code');
    const back = typeof m.token === 'string' && room.players.find(p => p.token === m.token);
    if (back) {
      const old = back.conn; back.conn = conn; back.gone = 0; w.room = room; w.p = back; if (old && old !== conn) { who.get(old).room = who.get(old).p = null; old.drop(); }
      conn.send({ t: 'seat', code: room.code, id: back.id, token: back.token }); show(room); if (room.race) { conn.send(room.race.grid(back.id)); for (const f of room.said) conn.send(f); }
      return;
    }
    if (room.players.length >= RIDERS) return fail(conn, 'That room is full.');
    enter(conn, room, m);
  }
  function start(room) {
    const on = room.players.filter(p => p.conn); if (on.length < 2) return fail(room.players[0].conn, 'You need at least two people.');
    room.race = makeShared({ players: on, track: roadOf(room.road), level: room.level, seed: pick(2 ** 31), goAt: now() + COUNTDOWN }); room.said = []; room.snap = 0;
    for (const p of on) p.conn.send(room.race.grid(p.id)); show(room);
  }
  // Finishing times are kept, for people who find their way back.
  const spread = (room, news) => { for (const m of news) { if (m.t === 'fin' || m.t === 'left') room.said.push(m); tell(room, m); } };

  const DO = {
    ping: (w, m, conn) => conn.send({ t: 'pong', c: m.c, s: now() }),
    create: (w, m, conn) => { if (!w.room) create(conn, m); },
    join: (w, m, conn) => { if (!w.room) join(conn, m); },
    leave: w => { if (w.room) remove(w.room, w.p); },
    start: w => { if (w.room && w.p === w.room.players[0] && !w.room.race) start(w.room); },
    who: (w, m) => { if (w.room && w.p.who !== riderId(m.who)) { w.p.who = riderId(m.who); show(w.room); } },
    road: (w, m) => { if (w.room && w.p === w.room.players[0] && w.room.road !== courseId(m.road)) { w.room.road = courseId(m.road); show(w.room); } },   // the race that is on keeps its own road
    level: (w, m) => { if (w.room && w.p === w.room.players[0] && w.room.level !== levelId(m.level)) { w.room.level = levelId(m.level); show(w.room); } },
    st: (w, m) => { if (w.room?.race) spread(w.room, w.room.race.state(w.p.id, m.q, m.at, now())); },
    strike: (w, m) => { if (w.room?.race) spread(w.room, w.room.race.strike(w.p.id, m.id, m.side, m.at, now())); },
    blast: (w, m) => { if (w.room?.race) spread(w.room, w.room.race.blast(w.p.id, m.at, now())); },
    block: (w, m) => { if (w.room?.race) spread(w.room, w.room.race.block(w.p.id, m.id, now())); },
    grab: (w, m) => { if (w.room?.race) spread(w.room, w.room.race.grab(w.p.id, m.i)); },
    fin: (w, m) => { if (w.room?.race) spread(w.room, w.room.race.finish(w.p.id, m.time, now())); },
  };

  return {
    rooms,
    open(conn) { who.set(conn, { room: null, p: null, tries: [], from: now(), count: 0 }); },
    message(conn, text) {
      const w = who.get(conn), t = now(); if (!w) return;
      if (t - w.from >= 1) { w.from = t; w.count = 0; }
      if (++w.count > LIMIT.rate || text.length > LIMIT.bytes) { conn.drop(); this.close(conn); return; }
      let m; try { m = JSON.parse(text); } catch { return; }
      if (!m || typeof m !== 'object' || !Object.hasOwn(DO, m.t)) return;
      if ((m.t === 'create' || m.t === 'join') && release && m.v && m.v !== release) return fail(conn, 'There is a new version of the game. Reload the page.', 'reload');
      if (w.room && m.t !== 'ping') w.room.used = t;
      DO[m.t](w, m, conn);
    },
    close(conn) { const w = who.get(conn); who.delete(conn); if (w?.p) { w.p.conn = null; w.p.gone = now(); show(w.room); } },
    tick() {
      const t = now();
      for (const room of [...rooms.values()]) {
        for (const p of [...room.players]) if (!p.conn && t - p.gone > LIMIT.away) remove(room, p);
        if (!room.players.length) continue;
        if (!room.players[0].conn && room.players.some(p => p.conn)) {   // the host is away: the next one present takes over
          room.players.push(...room.players.splice(0, room.players.findIndex(p => p.conn))); show(room);
        }
        if (t - room.used > LIMIT.idle) { tell(room, { t: 'shut', m: 'The room closed because nothing happened for ten minutes.' }); for (const p of [...room.players]) remove(room, p); continue; }
        if (!room.race) continue;
        spread(room, room.race.step(t));
        if (t - room.snap >= SNAP) { room.snap = t; const s = room.race.snapshot(); for (const p of room.players) if (p.conn && !(p.conn.busy?.())) p.conn.send(s); }
        if (room.race.over(t)) { tell(room, { t: 'over', board: room.race.board() }); room.race = null; show(room); }
      }
    },
  };
}
