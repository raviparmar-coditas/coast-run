// The music, written as notes and played live: no recordings. A calm theme for the first screen, one song for each road,
// and one for the finish. It follows the ride: more drums when it gets exciting, muffled when you fall or pause.
//
// A song is eight bars of chords that go round, in four passes that differ (form). Notes are MIDI numbers (60 is middle C),
// time inside a bar is counted in sixteenths. chords: [bass note, [the chord]]. lead: per bar [when, note, how long].
// drums: X hard, x normal, o soft. arp: which note of the chord on each sixteenth. bass: [when, how long, octaves up].
const ROYAL = [[43, [59, 62, 66, 69]], [45, [61, 64, 66, 69]], [42, [57, 61, 64, 69]], [47, [57, 62, 66, 69]], [43, [59, 62, 66, 69]], [45, [57, 61, 64, 69]], [38, [57, 62, 64, 66]], [42, [57, 62, 66, 69]]];
const DAWN = [[[0, 69, 6], [6, 71, 2], [8, 74, 6]], [[0, 73, 6], [6, 69, 2], [8, 76, 8]], [[0, 73, 4], [4, 76, 4], [8, 78, 8]], [[0, 74, 10], [12, 71, 4]], [[0, 71, 4], [4, 74, 4], [8, 78, 6], [14, 79, 2]], [[0, 76, 6], [6, 73, 2], [8, 76, 8]], [[0, 78, 4], [4, 76, 4], [8, 74, 8]], [[0, 69, 4], [8, 66, 4], [12, 69, 4]]];
export const SONGS = {
  title: { key: [2, 4, 6, 7, 9, 11, 1], bpm: 86, swing: .16, loud: 1.15, chords: ROYAL, lead: DAWN, voice: 'keys', pluck: 'soft', arp: '0.2.1.3.2.3.1.2.', bass: [[0, 6, 0], [7, 2, 0], [10, 5, 0]], bassist: 'round',
    drums: { kick: 'X......x..x.....', snare: '....x.......x...', hat: 'x.o.x.o.x.o.x.oo' }, form: ['calm', 'lead', 'break', 'lead'] },
  coast: { key: [9, 11, 1, 2, 4, 6, 8], bpm: 116, swing: 0, loud: 1, voice: 'guitar', pluck: 'bright', arp: '0213213202132132', bassist: 'drive',
    chords: [[45, [61, 64, 69, 71]], [44, [59, 64, 68, 71]], [42, [57, 61, 64, 69]], [38, [57, 61, 66, 69]], [45, [61, 64, 69, 71]], [37, [59, 64, 68, 71]], [38, [57, 62, 66, 69]], [40, [59, 64, 66, 71]]],
    lead: [[[0, 76, 3], [3, 73, 3], [6, 76, 2], [8, 81, 6]], [[0, 80, 3], [3, 78, 3], [6, 76, 2], [8, 71, 6]], [[0, 69, 3], [3, 73, 3], [6, 76, 2], [8, 78, 6]], [[0, 78, 3], [3, 76, 3], [6, 74, 2], [8, 73, 4], [12, 69, 4]],
      [[0, 73, 3], [3, 76, 3], [6, 81, 4], [10, 83, 4]], [[0, 80, 6], [6, 76, 4], [10, 73, 4]], [[0, 78, 3], [3, 81, 3], [6, 78, 4], [10, 74, 4]], [[0, 76, 8], [8, 78, 4], [12, 80, 4]]],
    bass: [[0, 2, 0], [2, 1, 0], [4, 2, 1], [6, 2, 0], [8, 2, 0], [10, 1, 0], [12, 2, 1], [14, 2, 0]], drums: { kick: 'X...X...X...X...', clap: '....x.......x...', hat: 'o.x.o.x.o.x.o.x.', shaker: 'o.oxo.oxo.oxo.ox' }, form: ['calm', 'lead', 'break', 'lead'] },
  mountain: { key: [4, 6, 7, 9, 11, 0, 2], bpm: 98, swing: 0, loud: 1.1, voice: 'koto', pluck: 'bell', arp: '0...2...1...3...', bassist: 'round',
    chords: [[40, [59, 64, 66, 67]], [36, [55, 59, 64, 67]], [43, [59, 62, 67, 69]], [42, [57, 62, 66, 69]], [45, [57, 60, 64, 67]], [40, [59, 62, 64, 67]], [36, [55, 59, 64, 67]], [47, [59, 64, 66, 71]]],
    lead: [[[0, 71, 4], [4, 76, 8], [12, 74, 4]], [[0, 71, 6], [6, 67, 2], [8, 71, 8]], [[0, 74, 4], [4, 79, 6], [10, 76, 2], [12, 74, 4]], [[0, 69, 8], [8, 74, 4], [12, 78, 4]],
      [[0, 76, 6], [6, 79, 2], [8, 81, 8]], [[0, 79, 4], [4, 76, 4], [8, 74, 4], [12, 71, 4]], [[0, 76, 8], [8, 74, 4], [12, 71, 4]], [[0, 71, 12]]],
    bass: [[0, 7, 0], [8, 3, 0], [11, 5, 0]], drums: { kick: 'X.........x.....', snare: '........x.......', tom: '......o.....o.x.', hat: 'o.o.x.o.o.o.x.oo' }, form: ['calm', 'lead', 'break', 'lead'] },
  tuna: { key: [4, 6, 7, 9, 11, 1, 2, 0], bpm: 126, swing: 0, loud: .95, voice: 'twang', pluck: 'soft', arp: '0.1.2.1.3.2.1.2.', bassist: 'drive',
    chords: [[40, [59, 64, 67, 71]], [40, [59, 64, 67, 71]], [43, [59, 62, 67, 71]], [45, [57, 61, 64, 69]], [40, [59, 64, 67, 71]], [38, [57, 62, 66, 69]], [36, [55, 60, 64, 67]], [38, [57, 62, 66, 69]]],
    lead: [[[0, 64, 2], [2, 67, 2], [4, 69, 3], [7, 67, 1], [8, 64, 2], [10, 62, 2], [12, 64, 4]], [[0, 64, 2], [2, 67, 2], [4, 69, 4], [8, 71, 3], [11, 69, 1], [12, 67, 4]], [[0, 71, 4], [4, 74, 4], [8, 71, 2], [10, 69, 2], [12, 67, 4]], [[0, 69, 3], [3, 73, 3], [6, 76, 2], [8, 73, 4], [12, 69, 4]],
      [[0, 76, 4], [4, 74, 2], [6, 71, 2], [8, 67, 4], [12, 71, 4]], [[0, 69, 6], [6, 66, 2], [8, 62, 4], [12, 69, 4]], [[0, 67, 4], [4, 72, 4], [8, 76, 6], [14, 74, 2]], [[0, 74, 8], [8, 78, 4], [12, 74, 4]]],
    bass: [0, 2, 4, 6, 8, 10, 12, 14].map(k => [k, 2, k === 6 || k === 14 ? 1 : 0]), drums: { kick: 'X.....x.X.x.....', snare: '....X.......X...', hat: 'x.xox.xox.xox.xo' }, form: ['calm', 'lead', 'break', 'lead'] },
  finish: { key: [2, 4, 6, 7, 9, 11, 1], bpm: 104, swing: 0, loud: 1.1, chords: ROYAL, lead: DAWN, voice: 'bell', pluck: 'bright', arp: '0.2.1.3.2.3.1.2.', bass: [[0, 3, 0], [4, 2, 1], [8, 3, 0], [11, 1, 0], [12, 3, 1]], bassist: 'round', cheer: [[0, 62], [2, 66], [4, 69], [6, 74], [10, 73], [12, 74]],
    drums: { kick: 'X...x...X...x...', clap: '....x.......x...', hat: 'o.x.o.x.o.x.o.x.' }, form: ['lead', 'break', 'lead', 'calm'] },
};
const HIT = { X: 1, x: .7, o: .35 }, hz = n => 440 * 2 ** ((n - 69) / 12);
export const PASS = 128;                               // sixteenths in one pass of eight bars

// What sounds on sixteenth k of a song: [instrument, note, length in sixteenths, how hard]. exciting: 0..1
export function notesAt(song, k, exciting = .5) {
  const out = [], bar = Math.floor(k / 16) % 8, at = k % 16, part = song.form[Math.floor(k / PASS) % 4], first = k < 16, [low, chord] = song.chords[bar], alive = 1 - (k * 7919 % 13) / 80;   // nobody plays every note equally hard
  if (first && song.cheer) for (const [when, n] of song.cheer) if (when === at) out.push(['bell', n, 4, 1], ['guitar', n, 4, .6]);
  if (at === 0) for (const n of chord) out.push(['pad', n, 16, part === 'break' ? 1 : .8]);
  const a = song.arp[at]; if (a !== '.' && !(first && song.cheer)) out.push([song.pluck, chord[+a] + (part === 'break' ? 12 : 0), 2, (part === 'break' ? .8 : .55) * alive]);
  if (part !== 'break' || bar > 3) for (const [when, long, up] of song.bass) if (when === at) out.push([song.bassist, low + up * 12, long, .9 * alive]);
  if (part === 'lead' && !(first && song.cheer)) for (const [when, n, long] of song.lead[bar]) if (when === at) out.push([song.voice, n, long, alive]);
  if (part === 'break' && at % 8 === 0) out.push(['flute', chord[at ? 2 : 3] + 12, 8, .6]);
  const quiet = part === 'break' && bar < 4, fill = bar === 7 && at >= 12;
  for (const [name, line] of Object.entries(song.drums)) {
    const hit = HIT[line[at]]; if (!hit || (quiet && name !== 'hat') || (fill && name !== 'kick')) continue;
    if ((name === 'shaker' || (name === 'hat' && line[at] === 'o')) && exciting < .3) continue;      // the small sounds come in when things happen
    out.push([name, 0, 1, hit * alive]);
  }
  if (fill && song.bpm > 90) out.push([at % 2 ? 'tom' : 'snare', 0, 1, .35 + (at - 12) * .15]);
  return out;
}

// A plucked string: a burst of noise that goes round a loop as long as the note, losing its edge each time. Returns the wave and its exact pitch.
export function pluck(rate, f, short = false) {
  const N = Math.round(rate / f - .5), d = new Float32Array(rate * 1.8 | 0), keep = short ? .9965 : .998, mild = short ? .75 : .5; let soft = 0, sum = 0, top = 0;
  for (let i = 0; i < N; i++) { soft += (Math.random() * 2 - 1 - soft) * mild; d[i] = soft; sum += soft; } for (let i = 0; i < N; i++) d[i] -= sum / N;      // no thump
  for (let i = N; i < d.length; i++) d[i] = keep * .5 * (d[i - N] + (i > N ? d[i - N - 1] : 0));
  for (const x of d) top = Math.max(top, Math.abs(x)); for (let i = 0; i < d.length; i++) d[i] *= Math.min(1, (d.length - i) / (rate * .1)) / top;
  return { wave: d, hz: rate / (N + .5) };
}

export function makeMusic(ctx, out, { lite = false } = {}) {
  const rate = ctx.sampleRate, node = (type, o = {}) => { const n = ctx['create' + type](); for (const [k, v] of Object.entries(o)) if (n[k] instanceof AudioParam) n[k].value = v; else n[k] = v; return n; };
  const main = node('Gain', { gain: 0 }), tone = node('BiquadFilter', { type: 'lowpass', frequency: 16000, Q: .3 }), glue = node('DynamicsCompressor'); glue.threshold.value = -16; glue.ratio.value = 3; glue.attack.value = .01; glue.release.value = .2; tone.connect(glue).connect(main).connect(out);
  // a room, and an echo in time with the song
  const hall = node('Convolver'), wet = node('Gain', { gain: .55 }), size = lite ? 1.1 : 2.3, ir = ctx.createBuffer(2, rate * size | 0, rate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let soft = 0; for (let i = 0; i < d.length; i++) { soft += (Math.random() * 2 - 1 - soft) * .45; d[i] = soft * (1 - i / d.length) ** 3.2; } } hall.buffer = ir; hall.connect(wet).connect(tone);
  const echo = node('Delay', { delayTime: .35 }), again = node('Gain', { gain: .34 }), dull = node('BiquadFilter', { type: 'lowpass', frequency: 2600 }); echo.connect(dull).connect(again).connect(echo); dull.connect(tone); dull.connect(hall);
  const hiss = ctx.createBuffer(1, rate, rate); { const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const strings = {};
  function string(kind, n) {                           // one recording for every seven notes, played faster or slower for those between
    const base = Math.round(n / 7) * 7, key = kind + base; if (!strings[key]) { const p = pluck(rate, hz(base), kind === 'koto'), buf = ctx.createBuffer(1, p.wave.length, rate); buf.getChannelData(0).set(p.wave); strings[key] = { buf, hz: p.hz }; }
    return strings[key];
  }
  const bite = node('WaveShaper'); bite.curve = Float32Array.from({ length: 512 }, (_, i) => Math.tanh((i / 256 - 1) * 3.2) * .6); bite.connect(tone); bite.connect(echo);

  let player = null; const old = [];
  const env = (t, up, peak, long, down) => { const g = node('Gain', { gain: 0 }); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + up); g.gain.setValueAtTime(peak, t + Math.max(up, long)); g.gain.exponentialRampToValueAtTime(.0004, t + Math.max(up, long) + down); return g; };
  const osc = (type, f, t, end, to, off = 0) => { const o = node('Oscillator', { type, detune: off }); o.frequency.setValueAtTime(f, t); o.connect(to); o.start(t); o.stop(end); return o; };
  const noise = (t, long, type, f, q, peak, to) => { const s = node('BufferSource', { buffer: hiss }), b = node('BiquadFilter', { type, frequency: f, Q: q }), g = node('Gain'); g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(.0004, t + long); s.connect(b).connect(g).connect(to); s.start(t, (t * 7.3) % .5, long + .02); };
  // every instrument: (moment, note, seconds, how hard, the band it plays in)
  const I = {
    pad(t, n, s, v, b) { const f = node('BiquadFilter', { type: 'lowpass', frequency: 1300 + v * 900, Q: .4 }), g = env(t, s * .3, .038 * v, s * .85, s * .5); f.connect(g).connect(b.soft); for (const d of lite ? [5] : [-7, 7]) osc('sawtooth', hz(n), t, t + s * 1.4, f, d); },
    soft(t, n, s, v, b) { const g = env(t, .006, .12 * v, .01, .5); g.connect(b.soft); g.connect(b.send); osc('triangle', hz(n), t, t + .55, g); },
    bright(t, n, s, v, b) { const f = node('BiquadFilter', { type: 'lowpass', Q: 2 }), g = env(t, .004, .085 * v, .02, .26); f.frequency.setValueAtTime(5200, t); f.frequency.exponentialRampToValueAtTime(600, t + .2); f.connect(g).connect(b.soft); g.connect(b.send); osc('sawtooth', hz(n), t, t + .32, f, 4); if (!lite) osc('square', hz(n), t, t + .32, f, -5); },
    bell(t, n, s, v, b) { const g = env(t, .003, .19 * v, .01, 1.5); g.connect(b.dry); g.connect(b.send); osc('sine', hz(n), t, t + 1.55, g); const h = env(t, .002, .045 * v, .005, .5); h.connect(b.dry); osc('sine', hz(n) * 2.76, t, t + .55, h); },
    keys(t, n, s, v, b) {                              // an electric piano: one wave bends another
      const g = env(t, .005, .22 * v, s * .5, .7), end = t + s * .5 + .75, a = osc('sine', hz(n), t, end, g), m = node('Gain'); m.gain.setValueAtTime(hz(n) * 2.1 * v, t); m.gain.exponentialRampToValueAtTime(hz(n) * .12, t + .5); m.connect(a.frequency); osc('sine', hz(n), t, end, m); g.connect(b.dry); g.connect(b.send); },
    flute(t, n, s, v, b) { const g = env(t, .09, .11 * v, s * .8, .3), o = osc('sine', hz(n), t, t + s + .4, g), w = node('Gain', { gain: hz(n) * .006 }); osc('sine', 5.2, t, t + s + .4, w); w.connect(o.frequency); g.connect(b.dry); g.connect(b.send); },
    string(kind, t, n, s, v, to) { const { buf, hz: f } = string(kind, n), o = node('BufferSource', { buffer: buf }), g = env(t, .002, v, Math.max(.12, s), .25); o.playbackRate.setValueAtTime(hz(n) / f, t); o.connect(g); for (const x of to) g.connect(x); o.start(t); o.stop(t + Math.max(.12, s) + .3); },
    guitar(t, n, s, v, b) { I.string('guitar', t, n, s * 1.3, .72 * v, [b.dry, b.send]); },
    koto(t, n, s, v, b) { I.string('koto', t, n, s * 1.6, .72 * v, [b.dry, b.send]); if (s > .5) I.string('koto', t + .045, n - 12, s, .12 * v, [b.dry]); },
    twang(t, n, s, v, b) { I.string('guitar', t, n - 12, s * 1.1, .20 * v, [b.bite]); I.string('guitar', t + .008, n, s, .24 * v, [b.dry]); },
    round(t, n, s, v, b) { const g = env(t, .012, .155 * v, s * .75, .12); g.connect(b.dry); osc('sine', hz(n), t, t + s + .2, g); const h = env(t, .01, .06 * v, s * .4, .15); h.connect(b.dry); osc('triangle', hz(n) * 2, t, t + s + .2, h); },
    drive(t, n, s, v, b) { const f = node('BiquadFilter', { type: 'lowpass', Q: 3 }), g = env(t, .006, .115 * v, s * .7, .07); f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(260, t + .14); f.connect(g).connect(b.dry); osc('sawtooth', hz(n), t, t + s + .1, f); osc('sine', hz(n), t, t + s + .1, g); },
    kick(t, n, s, v, b) { const g = env(t, .002, .36 * v, .03, .20), o = osc('sine', 140, t, t + .3, g); o.frequency.exponentialRampToValueAtTime(46, t + .09); g.connect(b.drums); b.soft.gain.cancelScheduledValues(t); b.soft.gain.setValueAtTime(.45, t); b.soft.gain.linearRampToValueAtTime(1, t + .22); },        // the soft sounds make room for it
    snare(t, n, s, v, b) { noise(t, .17, 'bandpass', 2400, .5, .36 * v, b.drums); const g = env(t, .001, .13 * v, .01, .1); g.connect(b.drums); osc('triangle', 190, t, t + .13, g); },
    clap(t, n, s, v, b) { for (const d of [0, .011, .024]) noise(t + d, d ? .16 : .02, 'bandpass', 1700, .9, .30 * v, b.drums); },
    hat(t, n, s, v, b) { noise(t, .045, 'highpass', 7200, .5, .17 * v, b.drums); },
    shaker(t, n, s, v, b) { noise(t, .06, 'bandpass', 6200, .8, .13 * v, b.drums); },
    tom(t, n, s, v, b) { const g = env(t, .002, .24 * v, .02, .28), o = osc('sine', 150, t, t + .34, g); o.frequency.exponentialRampToValueAtTime(82, t + .2); g.connect(b.drums); g.connect(hall); },
  };
  let exciting = .3, open = 1, on = true;
  const music = {
    get song() { return player?.name ?? null; }, get on() { return on; },
    play(name) {                                       // fades from one song to the next
      if (player?.name === name) return; const t = ctx.currentTime, song = SONGS[name];
      if (player) { player.all.gain.cancelScheduledValues(t); player.all.gain.setTargetAtTime(0, t, .25); old.push([t + 2, player]); player = null; }
      while (old.length && old[0][0] < t) old.shift()[1].all.disconnect();
      if (!song) return;
      const all = node('Gain', { gain: song.loud }), send = node('Gain', { gain: .22 }), band = { dry: node('Gain'), soft: node('Gain'), drums: node('Gain'), send, bite: node('Gain') };
      band.dry.connect(all); band.soft.connect(all); band.drums.connect(all); all.connect(tone); send.connect(echo); send.connect(hall); band.soft.connect(send); band.bite.connect(bite);
      echo.delayTime.setTargetAtTime(60 / song.bpm * .75, t, .02); player = { name, song, all, band, k: 0, next: t + .12 };
    },
    // how exciting it is (0..1), and how open the sound: 1 clear, 0 as if from another room
    mood(e, o = 1) { exciting = e; if (Math.abs(o - open) > .02) { open = o; tone.frequency.setTargetAtTime(420 * (16000 / 420) ** o, ctx.currentTime, .12); } if (player) player.band.drums.gain.setTargetAtTime(.62 + .5 * e, ctx.currentTime, .4); },
    level(v) { main.gain.setTargetAtTime(on ? v : 0, ctx.currentTime, .15); },
    turn(yes) { on = yes; if (!on) main.gain.setTargetAtTime(0, ctx.currentTime, .05); },
    // Call often. Writes down everything that sounds before 'until'; after a hiccup it carries on where it was.
    ahead(until = ctx.currentTime + .3) {
      if (!player || !on) return; const beat = 60 / player.song.bpm / 4; if (player.next < ctx.currentTime - .02) player.next = ctx.currentTime + .05;
      while (player.next < until) { const { k, song, band, next } = player, t = next + (k % 2 ? song.swing * beat : 0); for (const [name, n, long, v] of notesAt(song, k, exciting)) I[name](t, n, long * beat, v, band); player.k++; player.next += beat; }
    },
  };
  return music;
}
