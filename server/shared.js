// One shared race. Each person's device decides its own rider and reports it; this decides everything they share:
// cars, computer rivals, canisters, whether kicks landed, and places. Times are in seconds on the server's clock.
// Knows nothing about connections: methods return messages for everyone in the race.
import { mulberry } from '../src/track.js';
import { newRide, stepTraffic, knock } from '../src/physics.js';
import { makeRivals, stepRivals } from '../src/race.js';
import { F, COMBO, SUPER, strike, enrage, stagger, moveOf, around, flatten } from '../src/fight.js';
import { placeCans, B } from '../src/boost.js';
import { pack, unpack, ahead } from '../src/wire.js';
import { castFor } from '../src/cast.js';
import { LEVELS, levelId } from '../src/levels.js';

export const RIDERS = 6;
export const R = {
  silent: 1, lost: 10,             // seconds without word before a rider fades, and before they are out
  slack: .8,                       // extra metres of reach for a kick between two devices
  fresh: 1.2,                      // seconds in which someone may still say they blocked a hit
  early: .1,                       // how much sooner than allowed a kick may come, for uneven networks
  late: 60,                        // seconds the others get once the first person is home
};
const DT = 1 / 120;

export function makeShared({ players, track, seed, goAt, level }) {
  level = levelId(level);
  const rand = mulberry(seed), order = [...Array(RIDERS).keys()].map(i => [rand(), i]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const spot = i => ({ s: track.start + Math.floor(order[i] / 3) * 5, d: -.4 + order[i] % 3 * 1.8 });
  const humans = players.map((p, i) => Object.assign(newRide(track), { id: p.id, name: p.name, kit: p.kit, who: p.who, ...spot(i), seen: goAt, at: goAt, kicked: -9, rest: 0, run: 0, power: 0, hitAt: -9, cans: new Set() }));
  for (const h of humans) h.raw = { ...h };
  const kits = [...Array(RIDERS).keys()].filter(k => !players.some(p => p.kit === k));
  const rivals = makeRivals(track, rand, level).map(r => [rand(), r]).sort((a, b) => a[0] - b[0]).slice(0, RIDERS - players.length)
    .map(([, r], i) => Object.assign(r, { id: 'r' + i, ai: true, kit: kits[i], ...spot(players.length + i) }));
  const looks = castFor([...humans, ...rivals]); for (const a of [...humans, ...rivals]) a.who = looks[a.id];
  const all = [...humans, ...rivals], cars = [], cans = placeCans(track), find = id => all.find(a => a.id === id), person = id => humans.find(h => h.id === id);
  let t = goAt, first = 0;

  const move = (h, now) => Object.assign(h, ahead(h.raw, now - h.at, track));
  const credit = (by, whom) => { by.downs++; return { t: 'down', by: by.id, id: whom.id }; };

  function tick(news) {
    t += DT;
    for (const h of humans) move(h, t);
    const racing = humans.filter(h => !h.left && !h.finished), on = racing.length ? racing : humans, was = new Set(cars);
    const lead = on.reduce((m, h) => h.s > m.s ? h : m), last = on.reduce((m, h) => h.s < m.s ? h : m);
    stepTraffic(cars, lead, DT, track, rand, last, LEVELS[level].cars);
    for (const c of cars) if (!was.delete(c)) news.push({ t: 'car', c: { ...c }, at: t });
    for (const c of was) news.push({ t: 'uncar', id: c.id });

    const done = rivals.filter(r => r.finished);
    for (const e of stepRivals(rivals, humans, DT, track, cars)) if (e.type === 'strike') {
      const h = person(e.id); h.hitBy = find(e.by); h.hitAt = t; news.push({ t: 'hit', a: e.by, b: e.id, side: e.side });
    }
    for (const r of rivals) {
      if (r.finished && !done.includes(r)) news.push({ t: 'fin', id: r.id, time: r.time });
      if (r.crashes > r.falls) { r.falls = r.crashes; if (r.hitAgo && r.hitBy) news.push(credit(r.hitBy, r)); }
    }
  }

  return {
    humans, rivals, cars, cans, goAt,
    // What a device needs to set the race up, or to find its way back into it.
    grid: id => ({ t: 'grid', goAt, road: track.id, level, riders: all.map(a => ({ id: a.id, name: a.name, kit: a.kit, who: a.who, ai: !!a.ai, s: a.s, d: a.d, finished: a.finished, time: a.time, left: !!a.left })),
      cars: cars.map(c => ({ ...c })), at: t, taken: [...person(id)?.cans ?? []], you: person(id) && t > goAt ? pack(person(id).raw) : null }),

    step(now) {
      const news = [];
      if (now - t > 5) t = now - 5;                      // the computer slept: do not replay all of it
      while (t + DT <= now) tick(news);
      for (const h of humans) if (!h.left && !h.finished && now > goAt) {
        h.away = now - h.seen > R.silent;
        if (now - h.seen > R.lost) news.push(...this.leave(h.id));
      }
      return news;
    },

    state(id, list, at, now) {
      const h = person(id), raw = h && !h.left && Number.isFinite(at) && unpack(list);
      if (!raw || raw.s > track.length || now < goAt) return [];
      h.seen = now; h.away = false; at = Math.min(Math.max(at, now - 1), now + .1);
      if (at <= h.at && h.reported) return [];
      const fell = raw.crashed > 0 && !(h.raw.crashed > 0), done = h.finished; h.reported = true;
      h.raw = raw; h.at = at; Object.assign(h, raw, { finished: done }); move(h, t);
      if (!fell) return [];
      h.crashes++; const by = h.hitBy; h.hitBy = null;
      return by && !by.ai && now - h.hitAt < F.credit ? [credit(by, h)] : [];
    },

    // a's device says its foot reached b. at: when, on the server's clock.
    strike(id, target, side, at, now) {
      const a = person(id), b = find(target);
      if (!a || !b || a === b || (side !== 1 && side !== -1) || !Number.isFinite(at) || Math.abs(at - now) > 1) return [];
      if (a.left || a.finished || a.crashed || b.left || b.away || b.finished || b.crashed || b.mercy > 0 || now - a.kicked < (a.rest || moveOf(a).wait) - R.early) return [];
      const pa = ahead(a.raw, at - a.at, track), pb = b.ai ? { s: b.s - b.v * (t - at), d: b.d } : ahead(b.raw, at - b.at, track), dd = pb.d - pa.d, gap = pb.s - pa.s, m = moveOf(a);
      if (gap < -m.back - R.slack || gap > m.ahead + R.slack || Math.abs(dd) > m.reach + R.slack || dd * side < -R.slack) return [];
      const form = !a.who ? undefined : now - a.kicked <= COMBO.gap + m.windup + R.early ? a.run : 0;                    // which hit of a combo: counted here, not believed
      a.kicked = now; a.power = Math.min(SUPER.hits, a.power + 1); if (a.who) { a.run = (form + 1) % 3; a.rest = m.windup + (form === 2 ? COMBO.rest : COMBO.wait); }
      if (b.ai) { a.kickSide = side; if (strike(a, b, form)) knock(b, 'kick'); enrage(b, a); } else { b.hitBy = a; b.hitAt = now; b.run = 0; }
      return [{ t: 'hit', a: id, b: target, side, ...(form !== undefined && { form }) }];
    },

    // id's device says its super attack has come round. Whether it was earned, and who was near enough, is decided here.
    blast(id, at, now) {
      const a = person(id); if (!a || !a.who || a.power < SUPER.hits || a.left || a.finished || a.crashed || !Number.isFinite(at) || Math.abs(at - now) > 1) return [];
      const then = (b, p) => ({ ...b, s: p.s, d: p.d, self: b }), me = then(a, ahead(a.raw, at - a.at, track));
      const hit = around(me, all.filter(b => b !== a && !b.left).map(b => then(b, b.ai ? { s: b.s - b.v * (t - at), d: b.d } : ahead(b.raw, at - b.at, track))), R.slack / 2).map(b => b.self);
      if (!hit.length) return [];
      a.power = a.run = 0; a.kicked = now; a.rest = SUPER.rest;
      for (const b of hit) if (b.ai) flatten(a, b); else { b.hitBy = a; b.hitAt = now; b.run = 0; }
      return [{ t: 'blast', a: id, hit: hit.map(b => b.id) }];
    },

    // id's device says it blocked the hit that by gave it a moment ago. Then nobody was hit, by staggers, and id may hit back at once.
    block(id, by, now) {
      const h = person(id), a = find(by); if (!h?.hitBy || h.hitBy !== a || now - h.hitAt > R.fresh || h.left || h.finished) return [];
      h.hitBy = null; h.kicked = -9; h.power = Math.min(SUPER.hits, h.power + 1); if (a.ai) stagger(a, h); else { a.run = 0; a.kicked = now; }
      return [{ t: 'block', a: by, b: id }];
    },

    // Every canister is there for everybody: taking one removes it for you only.
    grab(id, i) {
      const h = person(id), c = Number.isInteger(i) && cans[i];
      if (!h || h.left || h.finished || !c || h.cans.has(i) || Math.abs(c.s - h.s) > B.long + 8) return [];
      h.cans.add(i); return [{ t: 'can', i, by: id }];
    },

    finish(id, time, now) {
      const h = person(id); if (!h || h.left || h.finished || h.raw.s < track.finish - 8) return [];
      const mine = now - goAt; h.finished = true; h.time = Number.isFinite(time) && Math.abs(time - mine) <= 1 ? time : mine; first ||= now;
      return [{ t: 'fin', id, time: h.time }];
    },

    leave(id) { const h = person(id); if (!h || h.left) return []; h.left = h.away = true; return [{ t: 'left', id }]; },
    over: now => humans.every(h => h.left || h.finished) || (first > 0 && now > first + R.late),
    snapshot: () => ({ t: 'snap', r: all.filter(a => !a.left).map(a => a.ai ? [a.id, +t.toFixed(3), 0, ...pack(a)] : [a.id, +a.at.toFixed(3), a.away ? 1 : 0, ...pack({ ...a.raw, finished: a.finished })]) }),
    board() {
      const rank = a => a.left ? 2 : a.finished ? 0 : 1;
      return [...all].sort((a, b) => rank(a) - rank(b) || (a.finished ? a.time - b.time : b.s - a.s))
        .map(a => ({ id: a.id, name: a.name, kit: a.kit, who: a.who, ai: !!a.ai, left: !!a.left, time: a.finished ? a.time : null, downs: a.downs, crashes: a.crashes }));
    },
  };
}
