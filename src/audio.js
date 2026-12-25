// Wind, wheels and slide noise, all made from filtered white noise.
export function makeAudio() {
  let ctx, wind, roll, skid, jet, master, muted = false;
  const chain = (type, freq, q) => {
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = chain.buf; src.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
    src.connect(f).connect(g).connect(master); src.start(0, Math.random()); return { f, g, src };
  };
  return {
    start() {                                  // browsers only allow sound after a key press
      if (ctx) { if (ctx.state !== 'running') ctx.resume(); return; }   // phones suspend sound when you switch app
      ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = muted ? 0 : .6; master.connect(ctx.destination);
      const b = chain.buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      wind = chain('bandpass', 500, .6); roll = chain('lowpass', 180, .8); skid = chain('bandpass', 1700, 2.2); jet = chain('bandpass', 620, .5);
    },
    toggle() { muted = !muted; if (ctx) master.gain.setTargetAtTime(muted ? 0 : .6, ctx.currentTime, .03); return muted; },
    update(q, paused) {
      if (!ctx) return;
      const t = ctx.currentTime, v = paused ? 0 : q.v / 26, set = (p, x) => p.setTargetAtTime(x, t, .06);
      set(wind.g.gain, v * v * .55); set(wind.f.frequency, 350 + v * 750);
      set(roll.g.gain, q.crashed > 0 ? 0 : Math.min(1, v * 1.6) * .5); set(roll.f.frequency, 110 + v * 260 + (q.offRoad ? 500 : 0));
      set(jet.g.gain, !paused && q.nitro > 0 ? .7 : 0);
      set(skid.g.gain, paused ? 0 : q.crashed > 0 ? Math.min(.3, q.v * .03) : q.slide * .34 * Math.min(1, v * 2)); set(skid.f.frequency, 1300 + v * 900);
    },
    ping() {                                   // picked something up
      if (!ctx) return;
      [880, 1320].forEach((hz, i) => { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * .08; o.frequency.value = hz; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.22, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + .3); o.connect(g).connect(master); o.start(t); o.stop(t + .32); });
    },
    whoosh() {
      if (!ctx) return;
      const { f, g, src } = chain('bandpass', 400, 1.4), t = ctx.currentTime;
      g.gain.setTargetAtTime(.5, t, .08); g.gain.setTargetAtTime(0, t + .3, .22); f.frequency.exponentialRampToValueAtTime(2600, t + .7);
      src.stop(t + 2);
    },
    power(who) {                               // [wave, from Hz, to Hz, seconds, loudness], and how much rushing air
      if (!ctx) return; const S = { spark: [['sine', 240, 980, .28, .5], .3], kage: [['triangle', 2600, 1700, .14, .3], .35], volt: [['square', 1500, 90, .20, .25], .5], bones: [['sine', 620, 210, .5, .5], .25], ren: [['triangle', 700, 2400, .16, .22], .9] }[who]; if (!S) return;
      const [[wave, a, b, secs, loud], air] = S, o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
      o.type = wave; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + secs); g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(.001, t + secs); o.connect(g).connect(master); o.start(); o.stop(t + secs + .02);
      const n = chain('bandpass', who === 'kage' || who === 'volt' || who === 'ren' ? 3200 : 700, .8); n.g.gain.setValueAtTime(air, t); n.g.gain.exponentialRampToValueAtTime(.001, t + secs * 1.2); n.src.stop(t + secs * 1.3);
    },
    smack() {                                  // boot on jacket
      if (!ctx) return;
      const { g, src } = chain('bandpass', 1100, .7), t = ctx.currentTime;
      g.gain.setValueAtTime(1.1, t); g.gain.exponentialRampToValueAtTime(.001, t + .13); src.stop(t + .15);
    },
    thump() {
      if (!ctx) return;
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
      o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(38, t + .25); g.gain.setValueAtTime(.8, t); g.gain.exponentialRampToValueAtTime(.001, t + .35);
      o.connect(g).connect(master); o.start(); o.stop(t + .4);
    },
  };
}
