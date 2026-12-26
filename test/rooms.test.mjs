import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack } from '../src/track.js';
import { newRide } from '../src/physics.js';
import { pack } from '../src/wire.js';
import { makeRooms, cleanName, LIMIT } from '../server/rooms.js';

const track = buildTrack();
function world(release) {
  let t = 100; const rooms = makeRooms({ track, now: () => t, release });
  const person = () => { const got = [], c = { got, dropped: false, send: m => got.push(JSON.parse(JSON.stringify(m))), drop() { this.dropped = true; }, say: m => rooms.message(c, typeof m === 'string' ? m : JSON.stringify(m)), last: k => got.filter(m => m.t === k).at(-1) }; rooms.open(c); return c; };
  const wait = (secs, each = () => {}) => { for (const end = t + secs; t < end - 1e-9;) { t += .05; each(t); rooms.tick(); } };
  const party = n => { const all = [person()]; all[0].say({ t: 'create', name: 'Ann' }); const code = all[0].last('seat').code; for (let i = 1; i < n; i++) { const p = person(); p.say({ t: 'join', code: code.toLowerCase(), name: 'P' + i }); all.push(p); } return Object.assign(all, { code }); };
  return { rooms, person, wait, party, get t() { return t; } };
}
const beat = (w, ...ps) => () => ps.forEach(p => p.say({ t: 'st', at: w.t, q: pack({ ...newRide(track), s: 100, d: 1 }) }));

test('create, join by code in any case, and everyone sees the list', () => {
  const w = world(), [a, b] = w.party(2); assert.match(a.last('seat').code, /^[A-HJKMNP-Z]{4}$/);
  assert.deepEqual(a.last('room').players.map(p => p.name), ['Ann', 'P1']); assert.equal(b.last('room').host, a.last('seat').id); assert.equal(new Set(a.last('room').players.map(p => p.kit)).size, 2);
});
test('names are tidied, and never the same twice', () => {
  assert.equal(cleanName('  a\n\u0000b   c '), 'a b c'); assert.equal(cleanName(''), 'Rider'); assert.equal(cleanName('x'.repeat(40)).length, 12); assert.equal(cleanName({}).length <= 12, true);
  const w = world(), [a] = w.party(1), b = w.person(); b.say({ t: 'join', code: a.last('seat').code, name: 'Ann' }); assert.equal(b.last('room').players[1].name, 'Ann 2');
});
test('wrong code, full room, too many tries', () => {
  const w = world(), all = w.party(6), x = w.person(); x.say({ t: 'join', code: all.code }); assert.match(x.last('err').m, /full/); x.say({ t: 'join', code: 'ZZZ' }); assert.match(x.last('err').m, /No room/);
  for (let i = 0; i < 10; i++) x.say({ t: 'join', code: 'ZZZ' }); assert.match(x.last('err').m, /Too many/);
});
test('only the host starts, and only with company', () => {
  const w = world(), [a, b] = w.party(2); b.say({ t: 'start' }); assert.ok(!a.last('grid')); a.say({ t: 'start' }); assert.equal(a.last('grid').goAt, b.last('grid').goAt);
  const alone = w.party(1)[0]; alone.say({ t: 'start' }); assert.match(alone.last('err').m, /two/);
});
test('a latecomer waits in the lobby', () => { const w = world(), all = w.party(2); all[0].say({ t: 'start' }); const c = w.person(); c.say({ t: 'join', code: all.code, name: 'Cat' }); assert.ok(c.last('room').racing); assert.ok(!c.last('grid')); });
test('a dropped player gets their place back with their token, and only with it', () => {
  const w = world(), all = w.party(2), [a, b] = all, seat = b.last('seat'); a.say({ t: 'start' }); w.wait(6, beat(w, a, b)); w.rooms.close(b); w.wait(5, beat(w, a)); assert.equal(a.last('room').players[1].on, false);
  const fake = w.person(); fake.say({ t: 'join', code: all.code, token: 'nope', name: 'P1' }); assert.notEqual(fake.last('seat').id, seat.id);
  const back = w.person(); back.say({ t: 'join', code: all.code, token: seat.token }); assert.equal(back.last('seat').id, seat.id); assert.ok(back.last('grid').you, 'gets their rider back'); w.wait(8, beat(w, a, back)); assert.ok(!a.got.some(m => m.t === 'left' && m.id === seat.id));
});
test('ten seconds away and they are out', () => { const w = world(), [a, b] = w.party(2); w.rooms.close(b); w.wait(11); assert.equal(a.last('room').players.length, 1); });
test('the host leaves: the next in line is host', () => { const w = world(), [a, b, c] = w.party(3); a.say({ t: 'leave' }); assert.equal(c.last('room').host, b.last('seat').id); w.rooms.close(b); w.wait(.1); assert.equal(c.last('room').host, c.last('seat').id); });
test('an empty room and an idle room both close', () => { const w = world(), [a] = w.party(1); w.rooms.close(a); w.wait(11); assert.equal(w.rooms.rooms.size, 0); const [b] = w.party(1); w.wait(LIMIT.idle + 1); assert.ok(b.last('shut')); assert.equal(w.rooms.rooms.size, 0); });
test('a flood or a huge message ends the connection', () => { const w = world(), a = w.person(), b = w.person(); for (let i = 0; i <= LIMIT.rate; i++) a.say({ t: 'ping' }); assert.ok(a.dropped); b.say(JSON.stringify({ t: 'x', x: 'y'.repeat(3000) })); assert.ok(b.dropped); });
test('garbage is ignored', () => { const w = world(), [a, b] = w.party(2); a.say({ t: 'start' }); w.wait(5, beat(w, a, b)); for (const g of ['{', 'null', '3', '[]', '{"t":"constructor"}', '{"t":"__proto__"}', { t: 'st', q: 'x', at: 'y' }, { t: 'strike' }, { t: 'grab', i: '__proto__' }, { t: 'grab', i: -1 }, { t: 'fin', time: {} }]) a.say(g); w.wait(.2, beat(w, a, b)); assert.ok(!a.dropped); assert.ok(a.last('snap')); });
test('no more than fifty rooms', () => { const w = world(); for (let i = 0; i < LIMIT.rooms; i++) w.party(1); const x = w.person(); x.say({ t: 'create' }); assert.match(x.last('err').m, /in use/); });
test('an old page is told to reload', () => { const w = world('src-new'), a = w.person(); a.say({ t: 'create', v: 'src-old' }); assert.equal(a.last('err').why, 'reload'); a.say({ t: 'create', v: 'src-new' }); assert.ok(a.last('seat')); });

test('everyone picks a rider, the host picks the road, nonsense falls back', () => {
  const w = world(), a = w.person(), b = w.person(); a.say({ t: 'create', name: 'Ann', who: 'spark', road: 'mountain' }); b.say({ t: 'join', code: a.last('seat').code, name: 'Bob', who: '__proto__' });
  assert.equal(b.last('room').road, 'mountain'); assert.deepEqual(b.last('room').players.map(p => p.who), ['spark', 'riko']);
  b.say({ t: 'who', who: 'volt' }); assert.deepEqual(a.last('room').players.map(p => p.who), ['spark', 'volt']); b.say({ t: 'who', who: { x: 1 } }); assert.equal(a.last('room').players[1].who, 'riko');
  b.say({ t: 'road', road: 'coast' }); assert.equal(a.last('room').road, 'mountain'); a.say({ t: 'road', road: 'coast' }); assert.equal(b.last('room').road, 'coast');
  a.say({ t: 'start' }); const g = b.last('grid'); assert.equal(g.road, 'coast'); assert.equal(g.riders.length, 6); assert.ok(g.riders.every(r => typeof r.who === 'string'));
  a.say({ t: 'road', road: 'coast' }); w.wait(6, beat(w, a, b)); assert.equal(b.last('room').road, 'coast'); assert.ok(b.last('snap'));
});
test('the host picks the level, and the race is run on it', () => {
  const w = world(), a = w.person(), b = w.person(); a.say({ t: 'create', name: 'Ann', level: 'easy' }); b.say({ t: 'join', code: a.last('seat').code, name: 'Bo' }); assert.equal(b.last('room').level, 'easy');
  b.say({ t: 'level', level: 'hard' }); assert.equal(a.last('room').level, 'easy'); a.say({ t: 'level', level: 'hard' }); assert.equal(b.last('room').level, 'hard'); a.say({ t: 'level', level: 'silly' }); assert.equal(b.last('room').level, 'normal');
  a.say({ t: 'level', level: 'hard' }); a.say({ t: 'start' }); assert.equal(b.last('grid').level, 'hard');
});
