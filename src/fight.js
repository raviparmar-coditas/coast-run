// Kicking, Road Rash style. You kick whoever is beside you; rivals only ever kick you.
// A kick shoves, slows and unbalances. Lose all your balance, or get shoved into the rail, and you fall.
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

const sideOf = (a, b) => b.d < a.d ? -1 : 1;
const beside = (a, b) => !b.crashed && !b.finished && Math.abs(b.s - a.s) < F.along && Math.abs(b.d - a.d) < F.reach;
const ready = a => !a.swing && !a.tired && !a.crashed && !a.finished && a.slide < .4;
const start = (a, b, side = sideOf(a, b)) => { a.kickSide = side; a.kickAim = b ? b.s - a.s : 0; a.swing = 1e-6; a.landed = false; a.tired = F.wait; };

// Riders beside you, or failing that nearby, nearest first.
const nearest = (q, rivals) => rivals.filter(r => !r.crashed && !r.finished && Math.abs(r.s - q.s) < 5)
  .sort((a, b) => Math.hypot(a.s - q.s, a.d - q.d) - Math.hypot(b.s - q.s, b.d - q.d));
export const target = (q, rivals) => nearest(q, rivals).find(r => beside(q, r));

function hit(a, b) {
  b.balance = Math.max(0, b.balance - F.hurt); b.sore = F.sore; b.shove = a.kickSide * F.shove; b.jolt = 1; b.joltSide = a.kickSide;
  b.v *= F.slow; b.hitBy = a; b.hitAgo = F.credit;
  a.foe = b; b.foe = a;
}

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

export function stepFight(q, rivals, input, dt) {
  const events = [], all = [q, ...rivals];
  for (const a of all) {
    for (const k of ['tired', 'sore', 'grudge', 'hitAgo', 'mercy']) a[k] = Math.max(0, a[k] - dt);
    a.jolt = damp(a.jolt, 0, 5, dt);
    if (!a.sore) a.balance = Math.min(1, a.balance + F.heal * dt);
    if (a.crashed || a.finished) { a.swing = a.load = a.kick = a.shove = a.temper = 0; a.balance = 1; a.mercy = F.mercy; continue; }
    a.d += a.shove * dt; a.shove = damp(a.shove, 0, F.settle, dt);
    const lo = -RAIL + .45, hi = BANK - .3;
    if (a.d < lo || a.d > hi) {
      a.d = clamp(a.d, lo, hi);
      if (Math.abs(a.shove) > F.smash) { const fall = knock(a, a.d < 0 ? 'rail' : 'bank'); if (a === q) events.push(...fall); }
      a.shove = 0;
    }
  }

  if (input.kick && ready(q)) {
    const r = target(q, rivals) ?? nearest(q, rivals)[0];
    if (r) start(q, r); else start(q, null, Math.sign(q.steer) || 1);
  }
  for (const r of rivals) {
    const cross = beside(r, q) && !q.mercy;
    if (!r.tired) r.temper = clamp(r.temper + (cross ? (r.grudge ? F.angry : r.mean) : r.grudge ? 0 : -.5) * dt, 0, 1);
    if (r.temper >= 1 && ready(r) && !rivals.some(o => o.swing)) { r.temper = 0; start(r, q); }
  }

  for (const a of all) if (a.swing) {
    const wind = a === q ? F.windup : F.tell;
    a.swing += dt; const t = a.swing - wind;            // knee up, leg out, hold it a moment, leg in, foot down
    a.load = clamp(t < 0 ? a.swing / wind : (F.swing - t) / .2, 0, 1);
    a.kick = clamp(t < 0 ? 1 + t / .07 : 1 - (t - .12) / .2, 0, 1);
    if (a.swing >= wind + F.swing) a.swing = a.load = a.kick = 0;
    if (a.landed || a.swing < wind) continue;
    a.landed = true;                                   // the foot arrives
    const b = (a === q ? nearest(q, rivals) : [q]).find(x => beside(a, x) && !(x === q && q.mercy) && sideOf(a, x) === a.kickSide);
    if (!b) { a.v *= F.whiff; if (a === q) events.push({ type: 'miss' }); continue; }
    hit(a, b);
    if (a === q) { b.grudge = F.grudge; b.temper = Math.max(b.temper, F.temper); }
    const floored = b.balance <= 0;
    if (a === q && !floored) { trick(q, F.hit); events.push({ type: 'kick', name: b.name, pts: F.hit }); }
    if (a !== q && !floored) events.push({ type: 'kicked', name: a.name });
    if (floored) { const fall = knock(b, 'kick'); if (b === q) events.push({ ...fall[0], name: a.name }); }
  }

  for (const r of rivals) if (r.crashes > r.falls) {   // rail, car or boot: if you caused it, you get it
    r.falls = r.crashes;
    if (r.hitBy === q && r.hitAgo && !q.finished) { q.downs++; trick(q, F.down); events.push({ type: 'down', name: r.name, pts: F.down }); }
  }
  return events;
}
