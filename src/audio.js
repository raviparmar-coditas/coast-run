// Wind, wheels and slide noise, all made from filtered white noise. The songs are in music.js.
import { makeMusic } from './music.js';

export function makeAudio({ lite = false, music: wanted = true } = {}) {
  let ctx, wind, roll, skid, jet, master, music, muted = false;
  const chain = (type, freq, q) => {
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = chain.buf; src.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
    src.connect(f).connect(g).connect(master); src.start(0, Math.random()); return { f, g, src };
  };
  return {
    start() {                                  // browsers only allow sound after a key press
      if (ctx) { if (ctx.state !== 'running') ctx.resume(); return; }   // phones suspend sound when you switch app
      ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = muted ? 0 : .6; const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -5; limit.knee.value = 4; limit.ratio.value = 14; limit.attack.value = .002; limit.release.value = .12; master.connect(limit).connect(ctx.destination);   // when everything happens at once, nothing distorts
      const b = chain.buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      wind = chain('bandpass', 500, .6); roll = chain('lowpass', 180, .8); skid = chain('bandpass', 1700, 2.2); jet = chain('bandpass', 620, .5);
      music = makeMusic(ctx, master, { lite }); music.turn(wanted);
    },
    toggle() { muted = !muted; if (ctx) master.gain.setTargetAtTime(muted ? 0 : .6, ctx.currentTime, .03); return muted; },
    // Which song, how exciting (0..1), how clear (0: from another room), how loud. Call every frame.
    song(name, exciting, clear, loud) { if (!music || ctx.state !== 'running') return; music.play(name); music.mood(exciting, clear); music.level(loud); music.ahead(); },
    toggleMusic() { wanted = !wanted; music?.turn(wanted); return wanted; },
    update(q, paused) {
      if (!ctx) return;
      const t = ctx.currentTime, v = paused ? 0 : q.v / 26, set = (p, x) => p.setTargetAtTime(x, t, .06);
      set(wind.g.gain, v * v * .55); set(wind.f.frequency, 350 + v * 750);
      set(roll.g.gain, q.crashed > 0 || q.h > .05 && !q.on ? 0 : Math.min(1, v * 1.6) * (wanted ? .3 : .5)); set(roll.f.frequency, 110 + v * 260 + (q.offRoad ? 500 : 0));       // the wheels rumble where the bass plays: they give way to it
      set(jet.g.gain, !paused && q.nitro > 0 ? .7 : 0);
      set(skid.g.gain, paused ? 0 : q.crashed > 0 ? Math.min(.3, q.v * .03) : q.slide * .34 * Math.min(1, v * 2)); set(skid.f.frequency, 1300 + v * 900);
    },
    ping() {                                   // picked something up
      if (!ctx) return;
      [880, 1320].forEach((hz, i) => { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * .08; o.frequency.value = hz; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.22, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + .3); o.connect(g).connect(master); o.start(t); o.stop(t + .32); });
    },
    horn() {                                   // two notes, falling a little as the car comes by
      if (!ctx) return; const t = ctx.currentTime;
      for (const hz of [392, 494]) { const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter(); o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 1500; o.frequency.setValueAtTime(hz, t); o.frequency.linearRampToValueAtTime(hz * .93, t + .75); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.13, t + .03); g.gain.setValueAtTime(.13, t + .55); g.gain.exponentialRampToValueAtTime(.001, t + .8); o.connect(f).connect(g).connect(master); o.start(t); o.stop(t + .82); }
    },
    whoosh() {
      if (!ctx) return;
      const { f, g, src } = chain('bandpass', 400, 1.4), t = ctx.currentTime;
      g.gain.setTargetAtTime(.5, t, .08); g.gain.setTargetAtTime(0, t + .3, .22); f.frequency.exponentialRampToValueAtTime(2600, t + .7);
      src.stop(t + 2);
    },
    swing(who) {                               // a weapon through the air: [from Hz, to Hz, seconds, loudness]
      if (!ctx) return; const [a, b, secs, loud] = { riko: [300, 1300, .20, 1], spark: [350, 1500, .22, .9], kage: [1800, 5200, .14, .7], volt: [220, 800, .30, 1.2], bones: [500, 2600, .30, .9], ren: [1200, 4600, .18, .9] }[who] ?? [500, 1800, .2, .7];
      const { f, g, src } = chain('bandpass', a, 1.6), t = ctx.currentTime; f.frequency.setValueAtTime(a, t); f.frequency.exponentialRampToValueAtTime(b, t + secs); g.gain.setValueAtTime(.01, t); g.gain.linearRampToValueAtTime(loud, t + secs * .45); g.gain.exponentialRampToValueAtTime(.001, t + secs * 1.3); src.stop(t + secs * 1.4);
    },
    clash(who) {                               // and when it lands: a few ringing notes, [Hz ...], wave, seconds, loudness
      if (!ctx) return; const S = { riko: [[430, 1080, 1890], 'triangle', .085, .5], spark: [[310, 620, 905], 'triangle', .13, .35], kage: [[2350, 3710, 5230], 'sine', .28, .12], volt: [[95, 190, 1430], 'sawtooth', .24, .22], bones: [[1450, 2290, 3890], 'sine', .45, .12], ren: [[1880, 3010, 4620], 'sine', .50, .13] }[who]; if (!S) return;
      const [notes, wave, secs, loud] = S, t = ctx.currentTime;
      notes.forEach((hz, i) => { const o = ctx.createOscillator(), g = ctx.createGain(), long = secs / (1 + i * .5); o.type = wave; o.frequency.setValueAtTime(hz, t); if (who === 'volt') o.frequency.exponentialRampToValueAtTime(hz * .5, t + long); g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(.001, t + long); o.connect(g).connect(master); o.start(t); o.stop(t + long + .02); });
    },
    glint() {                                  // now is the time to block
      if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime; o.type = 'triangle'; o.frequency.setValueAtTime(2100, t); o.frequency.exponentialRampToValueAtTime(3300, t + .07); g.gain.setValueAtTime(.16, t); g.gain.exponentialRampToValueAtTime(.001, t + .16); o.connect(g).connect(master); o.start(t); o.stop(t + .2);
    },
    parry() {                                  // steel on steel
      if (!ctx) return; const t = ctx.currentTime;
      [1480, 2230, 3340, 5010].forEach((hz, i) => { const o = ctx.createOscillator(), g = ctx.createGain(), long = .55 / (1 + i * .45); o.type = 'sine'; o.frequency.value = hz; g.gain.setValueAtTime(.17 / (1 + i * .4), t); g.gain.exponentialRampToValueAtTime(.0008, t + long); o.connect(g).connect(master); o.start(t); o.stop(t + long + .02); });
      const { g, src } = chain('bandpass', 3800, .9); g.gain.setValueAtTime(.7, t); g.gain.exponentialRampToValueAtTime(.001, t + .07); src.stop(t + .1);
    },
    smack() {                                  // boot on jacket
      if (!ctx) return;
      const { g, src } = chain('bandpass', 1100, .7), t = ctx.currentTime;
      g.gain.setValueAtTime(1.1, t); g.gain.exponentialRampToValueAtTime(.001, t + .13); src.stop(t + .15);
    },
    pop() {                                    // the tail of the board on the road
      if (!ctx) return; const t = ctx.currentTime, { g, src } = chain('bandpass', 1900, 2.2), o = ctx.createOscillator(), h = ctx.createGain();
      g.gain.setValueAtTime(1.3, t); g.gain.exponentialRampToValueAtTime(.001, t + .06); src.stop(t + .08);
      o.type = 'triangle'; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(170, t + .06); h.gain.setValueAtTime(.5, t); h.gain.exponentialRampToValueAtTime(.001, t + .09); o.connect(h).connect(master); o.start(t); o.stop(t + .1);
    },
    land(hard) {                               // four wheels coming down. hard: 0..1
      if (!ctx) return; const t = ctx.currentTime;
      for (const [at, hz] of [[0, 900], [.035, 700]]) { const { g, src } = chain('bandpass', hz, 1.1); g.gain.setValueAtTime(.0001, t); g.gain.setValueAtTime(.5 + hard * .8, t + at); g.gain.exponentialRampToValueAtTime(.001, t + at + .11); src.stop(t + at + .14); }
      const o = ctx.createOscillator(), h = ctx.createGain(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(48, t + .14); h.gain.setValueAtTime(.2 + hard * .4, t); h.gain.exponentialRampToValueAtTime(.001, t + .2); o.connect(h).connect(master); o.start(t); o.stop(t + .22);
    },
    thump() {
      if (!ctx) return;
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
      o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(38, t + .25); g.gain.setValueAtTime(.8, t); g.gain.exponentialRampToValueAtTime(.001, t + .35);
      o.connect(g).connect(master); o.start(); o.stop(t + .4);
    },
  };
}
