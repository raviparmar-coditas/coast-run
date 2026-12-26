// The music, written as notes and played live: no recordings. A theme for the first screen, a race track for each road, all of them
// carried by the bass, and one song for the finish. It follows the ride: more drums and a wider open bass when it gets exciting, muffled when you fall or pause.
//
// A song is eight bars of chords that go round, in four passes that differ (form): calm has no tune, break rests the snare and builds up again (bass and kick never stop: in a race that sounds like a fault), drop is all bass (an anthem keeps its tune there). cheer: a fanfare in place of the first bar's tune.
// Notes are MIDI numbers (60 is middle C), time inside a bar is counted in sixteenths. chords: [bass note, [the chord]]. lead: per bar [when, note, how long].
// drums, stab: X hard, x normal, o soft. arp: which note of the chord on each sixteenth. bass, and riff in the drop: [when, how long, octaves up].
// The bass plays the last two sixteenths of a bar on the next bar's note already: that is what pushes it forward.
const ROYAL = [[43, [59, 62, 66, 69]], [45, [61, 64, 66, 69]], [42, [57, 61, 64, 69]], [47, [57, 62, 66, 69]], [43, [59, 62, 66, 69]], [45, [57, 61, 64, 69]], [38, [57, 62, 64, 66]], [42, [57, 62, 66, 69]]];
const DAWN = [[[0, 69, 6], [6, 71, 2], [8, 74, 6]], [[0, 73, 6], [6, 69, 2], [8, 76, 8]], [[0, 73, 4], [4, 76, 4], [8, 78, 8]], [[0, 74, 10], [12, 71, 4]], [[0, 71, 4], [4, 74, 4], [8, 78, 6], [14, 79, 2]], [[0, 76, 6], [6, 73, 2], [8, 76, 8]], [[0, 78, 4], [4, 76, 4], [8, 74, 8]], [[0, 69, 4], [8, 66, 4], [12, 69, 4]]];
const RACE = ['calm', 'lead', 'break', 'drop'], run = s => [...s].flatMap((c, i) => c === '.' ? [] : [[i, 1, +c]]);      // run: a bass line of short notes, each its octave
export const SONGS = {
  title: { key: [2, 4, 6, 7, 9, 11, 1], bpm: 112, swing: 0, loud: .95, chords: ROYAL, lead: DAWN, voice: 'keys', pluck: 'soft', arp: '0.2.1.3.2.3.1.2.', bassist: 'reese', bass: [[0, 6, 0], [6, 2, 0], [8, 3, 0], [11, 2, 0], [14, 2, 0]], riff: [[0, 3, 0], [3, 3, 0], [6, 2, 1], [8, 3, 0], [11, 3, 0], [14, 2, 0]], stab: 'x.....x...x.....',
    drums: { kick: 'X...X...X...X...', snare: '....x.......x...', hat: 'o.x.o.x.o.x.o.xo' }, form: RACE },
  coast: { key: [9, 11, 1, 2, 4, 6, 8], bpm: 140, swing: 0, loud: .86, voice: 'guitar', pluck: 'bright', arp: '0213213202132132', bassist: 'drive',      // a rock band with a synth bass that gallops
    chords: [[45, [61, 64, 69, 71]], [44, [59, 64, 68, 71]], [42, [57, 61, 64, 69]], [38, [57, 61, 66, 69]], [45, [61, 64, 69, 71]], [37, [59, 64, 68, 71]], [38, [57, 62, 66, 69]], [40, [59, 64, 66, 71]]],
    lead: [[[0, 76, 3], [3, 73, 3], [6, 76, 2], [8, 81, 6]], [[0, 80, 3], [3, 78, 3], [6, 76, 2], [8, 71, 6]], [[0, 69, 3], [3, 73, 3], [6, 76, 2], [8, 78, 6]], [[0, 78, 3], [3, 76, 3], [6, 74, 2], [8, 73, 4], [12, 69, 4]],
      [[0, 73, 3], [3, 76, 3], [6, 81, 4], [10, 83, 4]], [[0, 80, 6], [6, 76, 4], [10, 73, 4]], [[0, 78, 3], [3, 81, 3], [6, 78, 4], [10, 74, 4]], [[0, 76, 8], [8, 78, 4], [12, 80, 4]]],
    bass: run('0.000.000.000.00'), riff: run('0.0010.00.0010.0'), stab: 'X..x..x.........', drums: { kick: 'X...X...X...X...', snare: '....X.......X...', hat: 'o.x.o.x.o.x.o.x.', shaker: 'o.oxo.oxo.oxo.ox' }, form: RACE },
  mountain: { key: [4, 6, 7, 9, 11, 0, 2], bpm: 144, swing: 0, loud: .95, voice: 'koto', pluck: 'cow', arp: '0..2..1.0..3..2.', bassist: 'eight',              // drift music: a cowbell and a booming, broken bass
    chords: [[40, [59, 64, 66, 67]], [36, [55, 59, 64, 67]], [43, [59, 62, 67, 69]], [42, [57, 62, 66, 69]], [45, [57, 60, 64, 67]], [40, [59, 62, 64, 67]], [36, [55, 59, 64, 67]], [47, [59, 64, 66, 71]]],
    lead: [[[0, 71, 4], [4, 76, 8], [12, 74, 4]], [[0, 71, 6], [6, 67, 2], [8, 71, 8]], [[0, 74, 4], [4, 79, 6], [10, 76, 2], [12, 74, 4]], [[0, 69, 8], [8, 74, 4], [12, 78, 4]],
      [[0, 76, 6], [6, 79, 2], [8, 81, 8]], [[0, 79, 4], [4, 76, 4], [8, 74, 4], [12, 71, 4]], [[0, 76, 8], [8, 74, 4], [12, 71, 4]], [[0, 71, 12]]],
    bass: [[0, 3, 0], [3, 3, 0], [6, 4, 0], [10, 4, 0], [14, 2, 0]], riff: [[0, 3, 0], [3, 3, 0], [6, 2, 1], [8, 2, 0], [10, 3, 0], [13, 1, 1], [14, 2, 0]], stab: 'x.......o..o....', drums: { kick: 'X..x..X...X..x..', clap: '....X.......X...', hat: 'xoxoxoxoxoxoxoxx', tom: '..............o.' }, form: RACE },
  sunset: { key: [9, 11, 0, 2, 4, 5, 7], bpm: 128, swing: 0, loud: .92, voice: 'saw', pluck: 'bright', arp: '0.1.2.3.2.1.2.3.', bassist: 'drive',                 // an evening drive in the eighties
    chords: [[45, [57, 60, 64, 69]], [41, [57, 60, 65, 69]], [36, [55, 60, 64, 67]], [43, [55, 59, 62, 67]], [45, [57, 60, 64, 69]], [41, [57, 60, 65, 69]], [38, [57, 62, 65, 69]], [40, [55, 59, 64, 67]]],
    lead: [[[0, 76, 6], [6, 72, 2], [8, 69, 4], [12, 71, 2], [14, 72, 2]], [[0, 72, 6], [6, 69, 2], [8, 77, 4], [12, 76, 4]], [[0, 79, 6], [6, 76, 2], [8, 72, 4], [12, 74, 2], [14, 76, 2]], [[0, 74, 8], [8, 71, 4], [12, 67, 4]],
      [[0, 76, 3], [3, 76, 3], [6, 81, 2], [8, 84, 6], [14, 83, 2]], [[0, 81, 6], [6, 77, 2], [8, 72, 4], [12, 69, 4]], [[0, 74, 3], [3, 77, 3], [6, 81, 2], [8, 79, 4], [12, 77, 4]], [[0, 76, 8], [8, 79, 4], [12, 83, 4]]],
    bass: run('0000000000000000'), riff: run('0001001000010010'), stab: 'x.......x..x....', drums: { kick: 'X...X...X...X...', snare: '....X.......X..o', hat: '..x...x...x...x.', shaker: 'oooooooooooooooo' }, form: RACE },
  island: { key: [2, 4, 6, 7, 9, 11, 1], bpm: 126, swing: .12, loud: 1.2, voice: 'steel', pluck: 'soft', arp: '0..1..2..3..2.1.', bassist: 'reese',                  // a beach party: the bass bounces between the beats
    chords: [[43, [59, 62, 67, 71]], [45, [57, 61, 64, 69]], [47, [59, 62, 66, 71]], [42, [57, 61, 66, 69]], [43, [59, 62, 67, 71]], [45, [57, 61, 64, 69]], [38, [57, 62, 66, 69]], [45, [57, 61, 64, 69]]],
    lead: [[[0, 74, 3], [3, 71, 3], [6, 74, 2], [8, 78, 3], [11, 76, 3], [14, 74, 2]], [[0, 76, 3], [3, 73, 3], [6, 69, 2], [8, 73, 4], [12, 76, 4]], [[0, 78, 3], [3, 74, 3], [6, 71, 2], [8, 74, 3], [11, 73, 3], [14, 71, 2]], [[0, 73, 6], [6, 69, 2], [8, 66, 4], [12, 69, 4]],
      [[0, 71, 3], [3, 74, 3], [6, 79, 2], [8, 78, 3], [11, 74, 3], [14, 71, 2]], [[0, 76, 3], [3, 81, 3], [6, 76, 2], [8, 73, 4], [12, 69, 4]], [[0, 78, 3], [3, 81, 3], [6, 78, 2], [8, 74, 3], [11, 76, 3], [14, 78, 2]], [[0, 76, 8], [8, 73, 4], [12, 76, 4]]],
    bass: [[2, 2, 0], [6, 2, 0], [10, 2, 0], [12, 1, 1], [14, 2, 0]], riff: [[0, 2, 0], [3, 2, 0], [6, 1, 1], [7, 2, 0], [10, 2, 0], [12, 1, 1], [14, 2, 0]], stab: '..x..x....x..x..', drums: { kick: 'X...X...X...X...', clap: '....x.......x...', hat: '..X...X...X...X.', shaker: 'o.oxo.oxo.oxo.ox', tom: '...o......o..o..' }, form: RACE },
  cliffs: { key: [4, 6, 7, 9, 11, 1, 2], bpm: 172, swing: 0, loud: 1.05, voice: 'whistle', pluck: 'bell', arp: '0.....2.....1...', bassist: 'reese',                 // drum and bass under a tin whistle
    chords: [[40, [59, 64, 67, 71]], [38, [57, 62, 66, 69]], [45, [57, 61, 64, 69]], [40, [59, 64, 67, 71]], [43, [59, 62, 67, 71]], [38, [57, 62, 66, 69]], [45, [57, 61, 64, 69]], [47, [59, 62, 66, 71]]],
    lead: [[[0, 76, 4], [4, 79, 2], [6, 78, 2], [8, 76, 4], [12, 71, 4]], [[0, 74, 4], [4, 78, 2], [6, 76, 2], [8, 74, 4], [12, 69, 4]], [[0, 73, 4], [4, 76, 2], [6, 73, 2], [8, 69, 4], [12, 73, 2], [14, 74, 2]], [[0, 76, 8], [8, 71, 4], [12, 74, 4]],
      [[0, 79, 4], [4, 83, 2], [6, 81, 2], [8, 79, 4], [12, 74, 4]], [[0, 78, 4], [4, 81, 2], [6, 78, 2], [8, 74, 4], [12, 78, 4]], [[0, 76, 4], [4, 73, 2], [6, 76, 2], [8, 81, 6], [14, 79, 2]], [[0, 78, 8], [8, 74, 4], [12, 71, 4]]],
    bass: [[0, 6, 0], [6, 4, 0], [10, 4, 0], [14, 2, 0]], riff: [[0, 3, 0], [3, 3, 0], [6, 2, 1], [8, 2, 0], [10, 3, 0], [13, 1, 1], [14, 2, 0]], stab: 'x.........x.....', drums: { kick: 'X.........X.....', snare: '....X..o.o..X..o', hat: 'x.x.x.x.x.x.x.x.', shaker: '.o.o.o.o.o.o.o.o' }, form: RACE },
  tuna: { key: [4, 6, 7, 9, 11, 1, 2, 0], bpm: 134, swing: 0, loud: 1, voice: 'twang', pluck: 'soft', arp: '0.1.2.1.3.2.1.2.', bassist: 'drive',                  // desert rock
    chords: [[40, [59, 64, 67, 71]], [40, [59, 64, 67, 71]], [43, [59, 62, 67, 71]], [45, [57, 61, 64, 69]], [40, [59, 64, 67, 71]], [38, [57, 62, 66, 69]], [36, [55, 60, 64, 67]], [38, [57, 62, 66, 69]]],
    lead: [[[0, 64, 2], [2, 67, 2], [4, 69, 3], [7, 67, 1], [8, 64, 2], [10, 62, 2], [12, 64, 4]], [[0, 64, 2], [2, 67, 2], [4, 69, 4], [8, 71, 3], [11, 69, 1], [12, 67, 4]], [[0, 71, 4], [4, 74, 4], [8, 71, 2], [10, 69, 2], [12, 67, 4]], [[0, 69, 3], [3, 73, 3], [6, 76, 2], [8, 73, 4], [12, 69, 4]],
      [[0, 76, 4], [4, 74, 2], [6, 71, 2], [8, 67, 4], [12, 71, 4]], [[0, 69, 6], [6, 66, 2], [8, 62, 4], [12, 69, 4]], [[0, 67, 4], [4, 72, 4], [8, 76, 6], [14, 74, 2]], [[0, 74, 8], [8, 78, 4], [12, 74, 4]]],
    bass: run('0.0.0.010.0.0.01'), riff: run('00.00.1.00.00.10'), stab: 'X.....x.X.......', drums: { kick: 'X.....x.X.x.....', snare: '....X.......X...', hat: 'x.xox.xox.xox.xo' }, form: RACE },
  finish: { key: [2, 4, 6, 7, 9, 11, 1, 10, 5, 0], bpm: 128, swing: 0, loud: 1, voice: 'brass', pluck: 'bright', arp: '0213213202132132', bassist: 'drive', anthem: true,      // you made it: brass over a galloping bass. The last two bars climb home by whole steps
    chords: [[38, [57, 62, 66, 69]], [45, [57, 61, 64, 69]], [47, [59, 62, 66, 71]], [43, [59, 62, 67, 71]], [38, [57, 62, 66, 69]], [45, [57, 61, 64, 69]], [46, [58, 62, 65, 70]], [48, [60, 64, 67, 72]]],
    lead: [[[0, 74, 3], [3, 74, 1], [4, 74, 2], [6, 78, 2], [8, 81, 6], [14, 78, 2]], [[0, 76, 3], [3, 76, 1], [4, 76, 2], [6, 81, 2], [8, 85, 4], [12, 81, 4]], [[0, 83, 6], [6, 81, 2], [8, 78, 4], [12, 74, 4]], [[0, 79, 4], [4, 78, 2], [6, 76, 2], [8, 74, 6], [14, 76, 2]],
      [[0, 78, 3], [3, 78, 1], [4, 78, 2], [6, 81, 2], [8, 86, 6], [14, 85, 2]], [[0, 83, 2], [2, 81, 2], [4, 76, 4], [8, 81, 8]], [[0, 82, 4], [4, 77, 2], [6, 82, 2], [8, 86, 8]], [[0, 84, 4], [4, 79, 2], [6, 84, 2], [8, 88, 8]]],
    bass: run('0.000.010.000.01'), riff: run('0.0010.00.0010.1'), stab: 'X..x..x...x.....', cheer: [[0, 69], [2, 69], [3, 69], [4, 74], [8, 78], [10, 76], [12, 81]],
    drums: { kick: 'X...X...X...X...', snare: '....X.......X..o', clap: '....x.......x...', hat: 'o.x.o.x.o.x.o.x.' }, form: ['lead', 'drop', 'break', 'drop'] },
};
const GRIT = Float32Array.from({ length: 1024 }, (_, i) => Math.tanh((i / 512 - 1) * 2.7) * .64);                 // warms the bass up: small speakers cannot play its deepest notes, but they can play these
const HIT = { X: 1, x: .7, o: .35 }, hz = n => 440 * 2 ** ((n - 69) / 12);
export const PASS = 128;                               // sixteenths in one pass of eight bars

// What sounds on sixteenth k of a song: [instrument, note, length in sixteenths, how hard]. exciting: 0..1
export function notesAt(song, k, exciting = .5) {
  const out = [], bar = Math.floor(k / 16) % 8, at = k % 16, part = song.form[Math.floor(k / PASS) % 4], first = k < 16, [low, chord] = song.chords[bar], alive = 1 - (k * 7919 % 13) / 80;   // nobody plays every note equally hard
  if (first && song.cheer) for (const [when, n] of song.cheer) if (when === at) out.push(['brass', n, 4, 1], ['bell', n, 4, .6]);
  const drop = part === 'drop';
  if (at === 0) for (const n of drop ? chord.slice(1, 3) : chord) out.push(['pad', n, 16, part === 'break' ? 1 : .8]);
  const a = song.arp[at]; if (a !== '.' && !(first && song.cheer)) out.push([song.pluck, chord[+a] + (part === 'break' ? 12 : 0), 2, (part === 'break' ? .8 : .55) * alive]);
  for (const [when, long, up] of drop ? song.riff : song.bass) if (when === at) out.push([song.bassist, (at > 13 ? song.chords[(bar + 1) % 8][0] : low) + up * 12, long, (drop ? 1 : .88) * alive]);
  if (drop && HIT[song.stab[at]]) for (const n of chord.slice(1)) out.push(['stab', n, 2, HIT[song.stab[at]]]);
  if (at === 0 && bar === 0 && (drop || part === 'lead')) out.push(['crash', 0, 16, drop ? 1 : .6]);
  if (part === 'break' && bar === 6 && at === 0) out.push(['rise', 0, 32, 1]);                // the breath before the drop
  if ((part === 'lead' || (drop && song.anthem)) && !(first && song.cheer)) for (const [when, n, long] of song.lead[bar]) if (when === at) out.push([song.voice, n, long, alive]);
  if (part === 'break' && at % 8 === 0) out.push(['flute', chord[at ? 2 : 3] + 12, 8, .6]);
  const quiet = part === 'break' && bar < 4, fill = bar === 7 && at >= 12;
  for (const [name, line] of Object.entries(song.drums)) {
    const hit = HIT[line[at]]; if (!hit || (quiet && name !== 'hat' && name !== 'kick') || (fill && name !== 'kick')) continue;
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
  const floor = node('BiquadFilter', { type: 'lowpass', frequency: 16000, Q: .3 }); floor.connect(main);        // bass and kick go past the compressor, or they would press the tune down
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
    saw(t, n, s, v, b) { const f = node('BiquadFilter', { type: 'lowpass', frequency: 3400, Q: .6 }), g = env(t, .012, .075 * v, s * .8, .22); f.connect(g).connect(b.dry); g.connect(b.send); for (const d of lite ? [0] : [-9, 9]) osc('sawtooth', hz(n), t, t + s + .3, f, d); },
    brass(t, n, s, v, b) { const f = node('BiquadFilter', { type: 'lowpass', Q: 1 }), g = env(t, .018, .085 * v, s * .82, .14); f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(4600, t + .06); f.frequency.exponentialRampToValueAtTime(2200, t + .06 + s); f.connect(g).connect(b.dry); g.connect(b.send); for (const d of lite ? [0] : [-8, 7]) osc('sawtooth', hz(n), t, t + s + .2, f, d); osc('sawtooth', hz(n - 12), t, t + s + .2, f, 3); },
    steel(t, n, s, v, b) { const g = env(t, .003, .20 * v, .02, .42); g.connect(b.dry); g.connect(b.send); osc('sine', hz(n), t, t + .5, g); const h = env(t, .002, .075 * v, .01, .20); h.connect(b.dry); osc('sine', hz(n) * 2.01, t, t + .25, h); osc('sine', hz(n) * 3.98, t, t + .25, h); },
    whistle(t, n, s, v, b) { I.flute(t, n, s, v * 1.25, b); const g = env(t, .02, .028 * v, s * .7, .12); g.connect(b.dry); osc('triangle', hz(n) * 2, t, t + s + .2, g); },
    cow(t, n, s, v, b) { const f = node('BiquadFilter', { type: 'bandpass', frequency: hz(n) * 2.4, Q: 1.4 }), g = env(t, .002, .20 * v, .015, .24); f.connect(g).connect(b.dry); g.connect(b.send); osc('square', hz(n), t, t + .3, f); osc('square', hz(n) * 1.483, t, t + .3, f); },
    stab(t, n, s, v, b) { const f = node('BiquadFilter', { type: 'lowpass', Q: 1.5 }), g = env(t, .004, .095 * v, s * .7, .10); f.frequency.setValueAtTime(4200, t); f.frequency.exponentialRampToValueAtTime(900, t + s + .1); f.connect(g).connect(b.dry); g.connect(b.send); for (const d of lite ? [0] : [-11, 11]) osc('sawtooth', hz(n), t, t + s + .15, f, d); },
    // The basses. Each has a clean deep note underneath, and on top enough edge to be heard on a small speaker. They open up when it gets exciting.
    deep(t, n, s, v, b) { const g = env(t, .006, .24 * v, s * .85, .06); g.connect(b.bass); osc('sine', hz(n > 40 ? n - 12 : n), t, t + s + .1, g); },
    drive(t, n, s, v, b) { I.deep(t, n, s, v, b); const f = node('BiquadFilter', { type: 'lowpass', Q: 5 }), g = env(t, .004, .30 * v, s * .75, .05), top = 1100 + 2300 * exciting; f.frequency.setValueAtTime(top, t); f.frequency.exponentialRampToValueAtTime(top * .22, t + .13); f.connect(g).connect(b.bass); osc('sawtooth', hz(n), t, t + s + .08, f); if (!lite) osc('square', hz(n), t, t + s + .08, f, 9); },
    reese(t, n, s, v, b) { I.deep(t, n, s, v, b); const f = node('BiquadFilter', { type: 'lowpass', Q: 3 }), g = env(t, .008, .27 * v, s * .85, .07), top = 520 + 1500 * exciting; f.frequency.setValueAtTime(top * .5, t); f.frequency.linearRampToValueAtTime(top, t + s * .45); f.frequency.linearRampToValueAtTime(top * .45, t + s); f.connect(g).connect(b.bass); for (const d of [-17, 17]) osc('sawtooth', hz(n), t, t + s + .1, f, d); },
    eight(t, n, s, v, b) { const g = env(t, .003, .62 * v, s * .6, .22), o = osc('sine', hz(n) * 2.4, t, t + s + .3, g), top = node('BiquadFilter', { type: 'lowpass', frequency: 900 + 1800 * exciting }), h = env(t, .003, .24 * v, s * .5, .14); o.frequency.exponentialRampToValueAtTime(hz(n), t + .045); g.connect(b.bass); osc('sawtooth', hz(n), t, t + s + .2, top); top.connect(h).connect(b.bass); },
    kick(t, n, s, v, b) {
      const g = env(t, .001, .42 * v, .04, .16), o = osc('sine', 190, t, t + .3, g); o.frequency.exponentialRampToValueAtTime(52, t + .075); g.connect(b.kick); noise(t, .014, 'highpass', 2600, .5, .22 * v, b.drums);
      for (const [x, low, back] of [[b.soft, .35, .2], [b.bass, .22, .13]]) { x.gain.cancelScheduledValues(t); x.gain.setValueAtTime(low, t); x.gain.linearRampToValueAtTime(1, t + back); }        // everything else ducks out of its way
    },
    crash(t, n, s, v, b) { noise(t, 1.5, 'highpass', 4800, .4, .20 * v, b.drums); },
    rise(t, n, s, v, b) { const src = node('BufferSource', { buffer: hiss, loop: true }), f = node('BiquadFilter', { type: 'bandpass', Q: 1.6 }), g = node('Gain', { gain: 0 }); f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(7500, t + s); g.gain.setValueAtTime(.001, t); g.gain.exponentialRampToValueAtTime(.16 * v, t + s * .97); g.gain.linearRampToValueAtTime(0, t + s); src.connect(f).connect(g).connect(b.dry); src.start(t); src.stop(t + s + .02); },
    snare(t, n, s, v, b) { noise(t, .17, 'bandpass', 2400, .5, .36 * v, b.drums); const g = env(t, .001, .13 * v, .01, .1); g.connect(b.drums); osc('triangle', 190, t, t + .13, g); },
    clap(t, n, s, v, b) { for (const d of [0, .011, .024]) noise(t + d, d ? .16 : .02, 'bandpass', 1700, .9, .30 * v, b.drums); },
    hat(t, n, s, v, b) { noise(t, .045, 'highpass', 7200, .5, .23 * v, b.drums); },
    shaker(t, n, s, v, b) { noise(t, .06, 'bandpass', 6200, .8, .13 * v, b.drums); },
    tom(t, n, s, v, b) { const g = env(t, .002, .24 * v, .02, .28), o = osc('sine', 150, t, t + .34, g); o.frequency.exponentialRampToValueAtTime(82, t + .2); g.connect(b.drums); g.connect(hall); },
  };
  let exciting = .3, open = 1, on = true;
  const music = {
    get song() { return player?.name ?? null; }, get on() { return on; },
    play(name) {                                       // fades from one song to the next
      if (player?.name === name) return; const t = ctx.currentTime, song = SONGS[name];
      if (player) { player.all.gain.cancelScheduledValues(t); player.all.gain.setTargetAtTime(0, t, .25); player.band.low.gain.setTargetAtTime(0, t, .25); old.push([t + 2, player]); player = null; }
      while (old.length && old[0][0] < t) { const gone = old.shift()[1]; gone.all.disconnect(); gone.band.low.disconnect(); }
      if (!song) return;
      const all = node('Gain', { gain: song.loud * 1.5 }), send = node('Gain', { gain: .22 }), band = { dry: node('Gain'), soft: node('Gain'), drums: node('Gain'), bass: node('Gain'), kick: node('Gain'), low: node('Gain', { gain: song.loud }), send, bite: node('Gain') };
      band.dry.connect(all); band.soft.connect(all); band.drums.connect(all); all.connect(tone); send.connect(echo); send.connect(hall); band.soft.connect(send); band.bite.connect(bite); const grit = node('WaveShaper'), level = node('Gain', { gain: .62 }); grit.curve = GRIT; band.bass.connect(grit).connect(level).connect(band.low); band.kick.connect(band.low); band.low.connect(floor);
      echo.delayTime.setTargetAtTime(60 / song.bpm * .75, t, .02); player = { name, song, all, band, k: 0, next: t + .12 };
    },
    // how exciting it is (0..1), and how open the sound: 1 clear, 0 as if from another room
    mood(e, o = 1) { exciting = e; if (Math.abs(o - open) > .02) { open = o; for (const f of [tone, floor]) f.frequency.setTargetAtTime(420 * (16000 / 420) ** o, ctx.currentTime, .12); } if (player) { player.band.drums.gain.setTargetAtTime(.95 + .45 * e, ctx.currentTime, .4); player.band.kick.gain.setTargetAtTime(.8 + .2 * e, ctx.currentTime, .4); } },
    level(v) { main.gain.setTargetAtTime(on ? v : 0, ctx.currentTime, .15); },
    turn(yes) { on = yes; if (!on) main.gain.setTargetAtTime(0, ctx.currentTime, .05); },
    // Call often. Plans far enough ahead that a picture that takes long leaves no hole. Writes down everything that sounds before 'until'; after a hiccup it carries on where it was.
    ahead(until = ctx.currentTime + .6) {
      if (!player || !on) return; const beat = 60 / player.song.bpm / 4; if (player.next < ctx.currentTime - .02) player.next = ctx.currentTime + .05;
      while (player.next < until) { const { k, song, band, next } = player, t = next + (k % 2 ? song.swing * beat : 0); for (const [name, n, long, v] of notesAt(song, k, exciting)) I[name](t, n, long * beat, v, band); player.k++; player.next += beat; }
    },
  };
  return music;
}
