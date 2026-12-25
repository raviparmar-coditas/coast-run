// Fighting, Road Rash style. Riko kicks whoever is beside them. The others use their power (cast.js) the same way:
// it reaches riders ahead as well, but each hit is weaker and takes longer to come back. Rivals only ever go for people.
// A hit shoves, slows and unbalances. Lose all your balance, or get shoved into the rail, and you fall.
import { clamp, damp, RAIL, BANK } from './track.js';
import { knock, trick } from './physics.js';

export const F = {
  reach: 1.6, along: 1.8,          // how far a foot gets, sideways and along the road, metres
  windup: .14, tell: .45,          // seconds before the foot lands: yours, and a rival's (your warning)
  swing: .5,                       // from landing to standing normally again
  wait: .85,                       // seconds from one kick to the next
  hurt: .34,                       // balance lost per kick, so the third one floors you
  heal: .15, sore: 4,              // balance regained per second, once this long has passed since a hit
  shove: 5.5, settle: 4,           // sideways speed given, and how fast it dies away
  smash: 2.5,                      // shoved into rail or bank faster than this: down you go
  slow: .92, whiff: .96,           // speed kept when hit, and when you miss
  dazed: .8,                       // seconds before a kicked rival can think about you
  grudge: 12, angry: 1.1,          // seconds a kicked rival stays after you, and how quickly they lash out
  temper: .7,                      // how close to lashing out a kick makes them (1: at once)
  mercy: 3,                        // seconds of peace after you get back up
  credit: 2,                       // a fall this soon after your kick is your knockdown
  hit: 100, down: 300,             // points
};

// What an attack can do, by who makes it. No rider named: a kick. back, ahead, reach: metres behind, in front and to the side.
const KICK = { back: F.along, ahead: F.along, near: F.along, reach: F.reach, windup: F.windup, tell: F.tell, wait: F.wait, hurt: F.hurt, shove: F.shove, grudge: F.grudge, temper: F.temper };
export const POWER = { back: F.along, ahead: 12, near: 8, reach: 1.5, windup: .2, tell: .75, wait: 1.7, hurt: .26, shove: 4.4, grudge: 5, temper: .3 };   // near: how far ahead a rival dares to use it
export const moveOf = a => a.who && a.who !== 'riko' ? POWER : KICK;

const sideOf = (a, b) => b.d < a.d ? -1 : 1;
const within = (a, b, far) => { const m = moveOf(a), gap = b.s - a.s; return !b.crashed && !b.finished && !b.away && gap > -m.back && gap < far && Math.abs(b.d - a.d) < m.reach; };
const reaches = (a, b) => within(a, b, moveOf(a).ahead), dares = (a, b) => within(a, b, moveOf(a).near);
const ready = a => !a.swing && !a.tired && !a.crashed && !a.finished && a.slide < .4;
const start = (a, b, side = sideOf(a, b)) => { a.kickSide = side; a.kickAim = b ? b.s - a.s : 0; a.swing = 1e-6; a.landed = false; a.tired = moveOf(a).wait; };

// Riders beside you, or failing that nearby, nearest first.
const nearest = (q, rivals) => rivals.filter(r => !r.crashed && !r.finished && !r.away && r.s - q.s > -5 && r.s - q.s < Math.max(5, moveOf(q).ahead))
  .sort((a, b) => Math.hypot(a.s - q.s, a.d - q.d) - Math.hypot(b.s - q.s, b.d - q.d));
export const target = (q, rivals) => nearest(q, rivals).find(r => reaches(q, r));

// a's foot (or power) reaches b. True if that was the end of b's balance: the caller knocks them down.
export function strike(a, b) {
  b.balance = Math.max(0, b.balance - moveOf(a).hurt); b.sore = F.sore; b.shove = a.kickSide * moveOf(a).shove; b.jolt = 1; b.joltSide = a.kickSide;
  b.v *= F.slow; b.hitBy = a; b.hitAgo = F.credit;
  a.foe = b; b.foe = a;
  return b.balance <= 0;
}
export function enrage(r, by) { const m = moveOf(by); r.enemy = by; r.grudge = Math.max(r.grudge, m.grudge); r.temper = Math.max(r.temper, m.temper); }

// A rival with a score to settle comes to ride at your side, matching your speed as the gap closes.
// Takes what the autopilot would do and returns what they do instead.
export function chase(r, q, input) {
  r.line = r.home;
  const gap = r.s - q.s;
  if (!r.grudge || r.sore > F.sore - F.dazed || q.crashed || q.finished || Math.abs(gap) > 20) return input;
  r.line = clamp(q.d + sideOf(q, r) * 1.25, .4, 4);
  const fast = r.v - (q.v + clamp(-gap, -4, 5));       // above zero: closing too quickly, or getting away
  if (fast < -.3 && input.up && !input.slide) r.boost = Math.max(r.boost, .05);   // only where the autopilot dares go faster
  return fast > .3 ? { ...input, up: false, down: input.down || fast > 1 } : input;
}

// Everything that happens to a rider's body without anyone kicking: healing, being shoved, hitting the rail.
function tend(a, dt) {
  for (const k of ['tired', 'sore', 'grudge', 'hitAgo', 'mercy']) a[k] = Math.max(0, a[k] - dt);
  a.jolt = damp(a.jolt, 0, 5, dt);
  if (!a.sore) a.balance = Math.min(1, a.balance + F.heal * dt);
  if (a.crashed || a.finished) { a.swing = a.load = a.kick = a.shove = a.temper = 0; a.balance = 1; a.mercy = F.mercy; return []; }
  a.d += a.shove * dt; a.shove = damp(a.shove, 0, F.settle, dt);
  const lo = -RAIL + .45, hi = BANK - .3; let fall = [];
  if (a.d < lo || a.d > hi) {
    a.d = clamp(a.d, lo, hi);
    if (Math.abs(a.shove) > F.smash) fall = knock(a, a.d < 0 ? 'rail' : 'bank');
    a.shove = 0;
  }
  return fall;
}
// Your button: kick whoever is beside you, or swing at thin air.
function begin(q, others, input) {
  if (!input.kick || !ready(q)) return;
  const r = target(q, others) ?? nearest(q, others)[0];
  if (r) start(q, r); else start(q, null, Math.sign(q.steer) || 1);
}
// A rival's temper: it rises while someone they dislike is beside them, and at 1 they lash out.
function simmer(r, humans, rivals, dt) {
  const at = r.grudge && humans.includes(r.enemy) ? r.enemy : humans.find(h => dares(r, h)), cross = !!at && dares(r, at) && !at.mercy;
  if (!r.tired) r.temper = clamp(r.temper + (cross ? (r.grudge ? F.angry : r.mean) : r.grudge ? 0 : -.5) * dt, 0, 1);
  if (r.temper >= 1 && at && ready(r) && !rivals.some(o => o.swing && o.aimed === at)) { r.temper = 0; r.aimed = at; start(r, at); }
}
// Moves a kick on. True at the moment the foot arrives.
function swing(a, wind, dt) {
  if (!a.swing) return false;
  a.swing += dt; const t = a.swing - wind;              // knee up, leg out, hold it a moment, leg in, foot down
  a.load = clamp(t < 0 ? a.swing / wind : (F.swing - t) / .2, 0, 1);
  a.kick = clamp(t < 0 ? 1 + t / .07 : 1 - (t - .12) / .2, 0, 1);
  if (a.swing >= wind + F.swing) a.swing = a.load = a.kick = 0;
  if (a.landed || a.swing < wind) return false;
  return a.landed = true;
}
// Beside you, only the side you aimed at counts. Someone further ahead may have drifted across meanwhile.
const aimedAt = (a, x) => { if (Math.abs(x.s - a.s) < F.along) return sideOf(a, x) === a.kickSide; a.kickSide = sideOf(a, x); return true; };
const inWay = (a, list) => list.find(x => dares(a, x) && !x.mercy && aimedAt(a, x));
const ownInWay = (q, others) => nearest(q, others).find(x => reaches(q, x) && aimedAt(q, x));

// Solo: everybody's kicks, judged on the spot.
export function stepFight(q, rivals, input, dt) {
  const events = tend(q, dt); for (const r of rivals) tend(r, dt);
  begin(q, rivals, input);
  for (const r of rivals) simmer(r, [q], rivals, dt);

  if (swing(q, moveOf(q).windup, dt)) {
    const b = ownInWay(q, rivals);
    if (!b) { q.v *= F.whiff; events.push({ type: 'miss' }); }
    else {
      const floored = strike(q, b); enrage(b, q);
      if (floored) knock(b, 'kick'); else { trick(q, F.hit); events.push({ type: 'kick', name: b.name, pts: F.hit }); }
    }
  }
  for (const r of rivals) if (swing(r, moveOf(r).tell, dt)) {
    if (!inWay(r, [q])) { r.v *= F.whiff; continue; }
    if (strike(r, q)) events.push({ ...knock(q, 'kick')[0], name: r.name, who: r.who }); else events.push({ type: 'kicked', name: r.name, who: r.who });
  }

  for (const r of rivals) if (r.crashes > r.falls) {    // rail, car or boot: if you caused it, you get it
    r.falls = r.crashes;
    if (r.hitBy === q && r.hitAgo && !q.finished) { q.downs++; trick(q, F.down); events.push({ type: 'down', name: r.name, pts: F.down }); }
  }
  return events;
}

// Shared race, on each device: your own body and kicks. A landed kick is only a claim.
export function fightOwn(q, others, input, dt) {
  const events = tend(q, dt);
  begin(q, others, input);
  if (swing(q, moveOf(q).windup, dt)) {
    const b = ownInWay(q, others);
    if (b) events.push({ type: 'strike', id: b.id, side: q.kickSide }); else { q.v *= F.whiff; events.push({ type: 'miss' }); }
  }
  return events;
}

// Shared race, on the server: the rivals' bodies and kicks. The people they hit are told, not changed.
export function fightRivals(rivals, humans, dt) {
  const events = [];
  for (const r of rivals) tend(r, dt);
  for (const r of rivals) simmer(r, humans, rivals, dt);
  for (const r of rivals) if (swing(r, moveOf(r).tell, dt)) {
    const b = inWay(r, humans.filter(h => h === r.aimed));
    if (b) events.push({ type: 'strike', by: r.id, id: b.id, side: r.kickSide }); else r.v *= F.whiff;
  }
  return events;
}
