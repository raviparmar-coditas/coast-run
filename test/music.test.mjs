// The music as notes: in key, in time, and never empty.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SONGS, notesAt, PASS, pluck } from '../src/music.js';
import { COURSES } from '../src/courses.js';
const DRUMS = ['kick', 'snare', 'clap', 'hat', 'shaker', 'tom'];
test('the first screen, every road and the finish have a song of their own', () => { for (const id of ['title', 'finish', ...Object.keys(COURSES)]) assert.ok(SONGS[id], id); });
test('every song is eight whole bars, and nothing runs out of its bar', () => {
  for (const [id, s] of Object.entries(SONGS)) { assert.equal(s.chords.length, 8, id); assert.equal(s.lead.length, 8, id); assert.equal(s.arp.length, 16, id); for (const [d, l] of Object.entries(s.drums)) assert.equal(l.length, 16, `${id} ${d}`); for (const b of s.lead) for (const [at, , long] of b) assert.ok(at + long <= 16, id); for (const [at, long] of s.bass) assert.ok(at + long <= 16, id); }
});
test('every note is in the key, and held notes do not rub against the chord', () => {
  for (const [id, s] of Object.entries(SONGS)) s.chords.forEach(([low, chord], bar) => {
    for (const n of [low, ...chord, ...s.lead[bar].map(x => x[1])]) assert.ok(s.key.includes(n % 12), `${id}, bar ${bar + 1}: ${n}`);
    for (const [at, n, long] of s.lead[bar]) if (long >= 6) for (const c of [low, ...chord]) assert.notEqual((n - c + 144) % 12, 1, `${id}, bar ${bar + 1}, step ${at}: ${n} right above ${c}`);
    for (const c of chord) assert.ok(c >= 55 && c <= 72, id); assert.ok(low >= 36 && low <= 48, id);
  });
});
test('there is always something to hear, never a wall of it, and excitement adds drums', () => {
  for (const [id, s] of Object.entries(SONGS)) { let calm = 0, wild = 0, most = 0; for (let k = 0; k < PASS * 4; k++) { const a = notesAt(s, k, 0), b = notesAt(s, k, 1); for (const [, n, long, v] of b) assert.ok(Number.isFinite(n + long + v) && v > 0 && v <= 1.05, id); most = Math.max(most, b.length); calm += a.filter(x => DRUMS.includes(x[0])).length; wild += b.filter(x => DRUMS.includes(x[0])).length; if (k % 16 === 0) assert.ok(b.length >= 5, `${id} ${k}`); } assert.ok(wild > calm, id); assert.ok(most <= 13, `${id}: ${most}`); }
});
test('the plucked strings are in tune, and fade away', () => {
  for (const rate of [44100, 48000]) for (const f of [98, 220, 440, 880]) for (const short of [false, true]) {
    const { wave, hz } = pluck(rate, f, short), from = rate * .2 | 0, n = rate * .25 | 0, like = lag => { let s = 0; for (let i = 0; i < n; i++) s += wave[from + i] * wave[from + i + lag]; return s; };
    let best = 0, top = -1e9; const about = rate / hz; for (let lag = Math.floor(about * .8); lag <= about * 1.2; lag++) { const s = like(lag); if (s > top) { top = s; best = lag; } }
    const [a, b, c] = [like(best - 1), top, like(best + 1)], exact = best + (a - c) / (2 * (a - 2 * b + c)), cents = 1200 * Math.log2(rate / exact / hz); assert.ok(Math.abs(cents) < 8, `${f} Hz: ${cents.toFixed(1)} hundredths of a semitone out`);
    assert.ok(Math.max(...wave.slice(-2000).map(Math.abs)) < .2); assert.ok(wave.every(Number.isFinite));
  }
});
