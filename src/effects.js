// Flames, smoke and sparks. Only for the eye: who gets hit is decided in fight.js.
import * as THREE from 'three';
import { paint } from './paint.js';
import { CAST } from './cast.js';
import { makeFlame } from './world.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = x => (Math.random() - .5) * 2 * x;
// The colours of each rider's boost flame, and of the sparks when they hit someone: hot, then cooler.
const FLAME = { stars: [[2.4, .35, 1.1], [3, 1.6, 2.4]], aura: [[2.2, 1.3, .12], [3, 2.7, 1.4]], smoke: [[.75, .10, 1.5], [1.6, .7, 2.6]], sparks: [[.1, 1.1, 2.3], [2, 2.8, 3]], ghost: [[.10, 1.8, .35], [1.3, 2.8, 1.4]], wind: [[.15, 1.7, 1.5], [1.9, 2.9, 2.8]] };
const HUE = { riko: [[3, 1.8, 2.4], [2.2, .30, .95]], spark: [[1.6, 1.9, 2.8], [.25, .75, 2.8]], kage: [[2, 2.1, 2.4], [.55, .12, 1.1]], volt: [[2.2, 2.8, 3], [.1, 1.0, 2.6]], bones: [[1.5, 2.8, 1.6], [.08, 1.5, .3]], ren: [[2.2, 3, 2.9], [.12, 1.5, 1.35]] };
export const flameFor = who => makeFlame(...FLAME[CAST[who].boost]);

export function makeEffects(scene, lite = false) {
  // One cloud of soft dots for everything. add: 1 glows, 0 covers.
  const N = lite ? 420 : 900, dots = Array.from({ length: N }, () => ({ life: 0 })), pos = new Float32Array(N * 3), col = new Float32Array(N * 4), size = new Float32Array(N * 2), geo = new THREE.BufferGeometry(); let next = 0;
  for (const [k, a, n] of [['position', pos, 3], ['tint', col, 4], ['look', size, 2]]) geo.setAttribute(k, new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage));
  const cloud = paint.gpu ? paint.gpu.dots(N, pos, col, size) : new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { tall: { value: 720 } },
    vertexShader: 'attribute vec4 tint; attribute vec2 look; varying vec4 c; varying float add; uniform float tall; void main(){ c = tint; add = look.y; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = min(look.x * tall * projectionMatrix[1][1] / max(.3, -p.z), 340.); }',
    fragmentShader: 'varying vec4 c; varying float add; void main(){ float r = length(gl_PointCoord - .5) * 2., a = c.a * pow(max(0., 1. - r), 1.6); if (a < .003) discard; gl_FragColor = vec4(c.rgb * a, a * (1. - add)); }',
  })); cloud.frustumCulled = false; cloud.renderOrder = 3; scene.add(cloud);
  function dot(p, v, o) { const d = dots[next = (next + 1) % N]; d.p = d.p ? d.p.copy(p) : p.clone(); d.v = d.v ? d.v.copy(v) : v.clone(); d.life = d.span = o.span; d.from = o.from; d.to = o.to ?? o.from; d.a = o.a ?? 1; d.s0 = o.s0; d.s1 = o.s1; d.add = o.add ?? 1; d.drag = o.drag ?? 1.5; d.rise = o.rise ?? 0; }

  const at = V(), vel = V(), dir = V(), bone = (b, n, out = at) => (b.bones[n] ?? b.bones.head).getWorldPosition(out), ahead = (b, out = dir) => out.set(0, 0, 1).applyQuaternion(b.root.quaternion);
  const owe = (b, key, rate, dt) => { b.owed ??= {}; b.owed[key] = Math.min(12, (b.owed[key] ?? 0) + rate * dt * (lite ? .5 : 1)); const n = Math.floor(b.owed[key]); b.owed[key] -= n; return n; };

  // ---------------------------------------------------------------- lightning
  const bolts = Array.from({ length: 6 }, () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(13 * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage)); const idx = []; for (let i = 0; i < 12; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 2.4, 3.4), side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); m.frustumCulled = false; m.visible = false; m.life = 0; scene.add(m); return m; }); let bolt = 0;
  function zap(a, b, wide = .05, life = .13) {
    const m = bolts[bolt = (bolt + 1) % bolts.length], p = m.geometry.attributes.position, long = a.distanceTo(b), wob = Math.min(.45, long * .11);
    for (let i = 0; i < 13; i++) { const t = i / 12, k = Math.sin(Math.PI * t) ** .5 * wob, w = wide * (1 - t * .6); vel.lerpVectors(a, b, t).add(V(rnd(k), rnd(k), rnd(k))); p.setXYZ(i * 2, vel.x, vel.y + w, vel.z); p.setXYZ(i * 2 + 1, vel.x, vel.y - w, vel.z); }
    p.needsUpdate = true; m.visible = true; m.life = m.span = life;
  }

  // ---------------------------------------------------------------- a hit lands

  // ---------------------------------------------------------------- every frame, for every rider you can see. x: 0..1, how hard they boost
  function rider(b, q, x, dt, clock) {
    b.flame.set(q.show === undefined ? x : 0); const kind = CAST[b.who].boost, [hot, cool] = HUE[b.who];
    if (b.who === 'spark') { b.gold = THREE.MathUtils.damp(b.gold ?? 0, x > .1 ? 1 : 0, x > .1 ? 14 : 4, dt); b.paint.anime.userData.gold.value = b.gold * (.88 + .12 * Math.sin(clock * 31)); }
    if (b.root.visible && x > .05) {
      ahead(b); const go = q.v;
      if (kind === 'aura') for (let n = owe(b, 'a', 85, dt); n > 0; n--) { const a = Math.random() * 6.3; bone(b, 'hips').add(V(Math.cos(a) * .42, -.75 + Math.random() * 1.1, Math.sin(a) * .42)); dot(at, vel.copy(dir).multiplyScalar(go * .93).add(V(0, 2.6 + Math.random() * 1.6, 0)), { span: .34, from: [1.5, 1.0, .18], to: [1.1, .35, .02], s0: .34, s1: .08, a: .42, drag: .2 }); }
      if (kind === 'stars') for (let n = owe(b, 't', 70, dt); n > 0; n--) { bone(b, Math.random() < .5 ? 'hips' : 'chest').add(V(rnd(.35), rnd(.45), rnd(.35))); dot(at, vel.copy(dir).multiplyScalar(go * .62).add(V(rnd(1), 1 + rnd(1), rnd(1))), { span: .45, from: hot, to: cool, s0: .13, s1: .02, drag: 1.2, rise: -2 }); }
      if (kind === 'wind') for (let n = owe(b, 'w', 95, dt); n > 0; n--) { const a = clock * 15 + (n % 3) * 2.1, h = Math.random(); bone(b, 'hips').add(V(Math.cos(a) * (.35 + h * .3), -.7 + h * 1.4, Math.sin(a) * (.35 + h * .3))); dot(at, vel.copy(dir).multiplyScalar(go * .80).add(V(-Math.sin(a) * 3, .4, Math.cos(a) * 3)), { span: .34, from: [.9, 1.7, 1.6], to: [.05, .55, .5], s0: .11, s1: .03, a: .75, drag: 1 }); }
      if (kind === 'smoke') for (let n = owe(b, 's', 60, dt); n > 0; n--) { bone(b, 'hips').add(V(rnd(.25), rnd(.5) - .1, rnd(.25))); dot(at, vel.copy(dir).multiplyScalar(go * .35).add(V(rnd(.6), .4, rnd(.6))), { span: .75, from: [.30, .07, .50], to: [.05, .03, .10], s0: .35, s1: 1.05, a: .55, add: .15, drag: 2.5 }); }
      if (kind === 'sparks') { for (let n = owe(b, 'e', 60, dt); n > 0; n--) { bone(b, Math.random() < .5 ? 'chest' : 'hips').add(V(rnd(.3), rnd(.5), rnd(.3))); dot(at, vel.copy(dir).multiplyScalar(go * .8).add(V(rnd(3), rnd(3) + 1, rnd(3))), { span: .22, from: hot, to: cool, s0: .10, s1: .02, drag: 1 }); }
        if (owe(b, 'z', 13, dt)) zap(bone(b, ['handL', 'handR', 'head', 'footL'][Math.random() * 4 | 0], V()), bone(b, ['chest', 'hips', 'handR'][Math.random() * 3 | 0], V()).add(V(rnd(.5), rnd(.5), rnd(.5))), .018, .07); }
      if (kind === 'ghost') for (let n = owe(b, 'g', 80, dt); n > 0; n--) { bone(b, Math.random() < .4 ? 'chest' : Math.random() < .5 ? 'head' : 'hips').add(V(rnd(.2), rnd(.25) + .05, rnd(.2))); dot(at, vel.copy(dir).multiplyScalar(go * .72).add(V(rnd(.4), 1.5, rnd(.4))), { span: .42, from: [.35, 1.8, .5], to: [.02, .45, .25], s0: .30, s1: .06, a: .45, drag: .8, rise: 2 }); }
    }
  }

  function update(dt) {
    for (const m of bolts) if (m.visible) { m.life -= dt; m.material.opacity = Math.max(0, m.life / m.span); m.visible = m.life > 0; }
    for (let i = 0; i < N; i++) {
      const d = dots[i]; if (!(d.life > 0)) { size[i * 2] = 0; col[i * 4 + 3] = 0; continue; }
      d.life -= dt; const t = 1 - Math.max(0, d.life) / d.span, k = Math.exp(-d.drag * dt); d.v.multiplyScalar(k); d.v.y += d.rise * dt; d.p.addScaledVector(d.v, dt);
      pos[i * 3] = d.p.x; pos[i * 3 + 1] = d.p.y; pos[i * 3 + 2] = d.p.z; for (let j = 0; j < 3; j++) col[i * 4 + j] = d.from[j] + (d.to[j] - d.from[j]) * t; col[i * 4 + 3] = d.a * Math.min(1, (1 - t) * 2.2); size[i * 2] = d.s0 + (d.s1 - d.s0) * t; size[i * 2 + 1] = d.add;
    }
    for (const k of [paint.gpu ? 'spot' : 'position', 'tint', 'look']) cloud.geometry.attributes[k].needsUpdate = true;
  }
  // by: who hit them, v: how fast both are going. Small sparks fly off where it landed and keep up with the riders; the bat's are pink, the hammer also crackles.
  const hit = (b, by, v = 0, side = 1) => {
    ahead(b); const p = bone(b, 'chest', V()); p.x += dir.z * side * .16; p.z -= dir.x * side * .16; const [hot, cool] = by === 'volt' ? HUE.volt : by === 'riko' ? [[3, 2.2, 2.7], [2.4, .4, 1.1]] : [[3, 2.3, 1.2], [2.2, .7, .1]];
    for (let i = 0; i < (lite ? 7 : 14); i++) dot(p, vel.set(rnd(1), rnd(.8) + .3, rnd(1)).normalize().multiplyScalar(1 + Math.random() * 3.2).addScaledVector(dir, v), { span: .16 + Math.random() * .22, from: hot, to: cool, s0: .055, s1: .015, drag: .4, rise: -7 });
    if (by === 'volt') for (const n of ['head', 'handL', 'handR']) zap(p, bone(b, n, V()), .014, .06 + Math.random() * .05);
  };
  // The moment to block: the weapon that is coming for you flashes.
  const glint = p => { for (let i = 0; i < 3; i++) dot(p, vel.set(0, 0, 0), { span: .26 - i * .05, from: [2.6, 2.4, 1.8], to: [2, 1.2, .3], s0: .55 - i * .18, s1: .05, drag: 0 }); for (let i = 0; i < 8; i++) { const a = i * .785; dot(p, vel.set(Math.cos(a) * 3.2, Math.sin(a) * 3.2, 0), { span: .16, from: [3, 2.8, 2], to: [2, 1, .2], s0: .08, s1: .02, drag: 1 }); } };
  // Two weapons meet: sparks between the riders, going along with them.
  const clash = (a, b, v) => {
    const p = bone(a, 'chest', V()).lerp(bone(b, 'chest', V()), .5); p.y += .15; ahead(a); const go = dir.clone().multiplyScalar(v);
    dot(p, go, { span: .10, from: [1.5, 1.3, .9], to: [1, .6, .2], s0: .42, s1: .10, a: .8, drag: 0 });
    for (let i = 0; i < (lite ? 16 : 34); i++) dot(p, vel.set(rnd(1), rnd(1) + .25, rnd(1)).normalize().multiplyScalar(2 + Math.random() * 4.5).add(go), { span: .2 + Math.random() * .3, from: [3.2, 2.8, 1.8], to: [2.2, .8, .1], s0: .06, s1: .012, drag: .5, rise: -8 });
  };
  // The third hit of a combo: sparks in the rider's own colour fly off whoever it hit.
  const finish = (by, b, v) => {
    const p = bone(b, 'chest', V()), [hot, cool] = HUE[by]; ahead(b); const go = dir.clone().multiplyScalar(v), over = V(dir.z, 0, -dir.x);
    for (let i = 0, n = lite ? 22 : 44; i < n; i++) { const a = Math.random() * 6.283, f = 1.2 + Math.random() * 5; vel.copy(over).multiplyScalar(Math.cos(a) * f).add(go); vel.y += Math.sin(a) * f; dot(p, vel, { span: .30 + Math.random() * .12, from: hot.map(c => c * .6), to: cool.map(c => c * .7), s0: .04 + Math.random() * .06, s1: .012, drag: 1.6, rise: -5 }); }
    if (by === 'volt') for (let i = 0; i < 6; i++) { const a = i * 1.05 + Math.random(); zap(p, p.clone().add(V(Math.cos(a) * 1.1, Math.random() * 1.2 - .4, Math.sin(a) * 1.1)), .014, .10 + Math.random() * .10); }
    if (by === 'kage') for (let i = 0; i < 16; i++) dot(p, vel.set(rnd(1.6), rnd(1.2), rnd(1.6)).add(go), { span: .7, from: [.30, .07, .50], to: [.05, .03, .10], s0: .3, s1: 1.1, a: .55, add: .15, drag: 2.5 });
  };
  // a weapon meets the road: sparks all round, and dust
  const slam = b => {
    const p = b.root.localToWorld(V(-.62, .10, .52)), [hot, cool] = HUE[b.who];
    for (let i = 0; i < 42; i++) { const a = Math.random() * 6.3, f = 1.4 + Math.random() * 3; dot(p, vel.set(Math.cos(a) * f, .5 + Math.random() * 2.4, Math.sin(a) * f), { span: .3 + Math.random() * .3, from: hot, to: cool, s0: .07, s1: .015, drag: 1.4, rise: -6 }); }
    if (b.who === 'volt') for (let i = 0; i < 5; i++) { const a = i * 1.26 + Math.random(); zap(p, p.clone().add(V(Math.cos(a) * .9, .05 + Math.random() * .5, Math.sin(a) * .9)), .022, .12 + Math.random() * .14); }
  };
  const puff = b => { const c = b.root.localToWorld(V(0, .6, 0)); for (let i = 0; i < 46; i++) { const a = Math.random() * 6.3; dot(at.copy(c).add(V(rnd(.3), rnd(.5), rnd(.3))), vel.set(Math.cos(a) * 1.5, rnd(.9) + .3, Math.sin(a) * 1.5), { span: .7 + Math.random() * .5, from: [.20, .06, .34], to: [.04, .03, .08], s0: .4, s1: 1.25, a: .5, add: .12, drag: 2.6 }); } };
  // The super attack: the weapon's sweep drives dust and sparks out over the road all round the rider.
  const blast = (b, v = 0) => {
    ahead(b); const [hot, cool] = HUE[b.who], go = dir.clone().multiplyScalar(v), foot = b.root.position.clone(), n = lite ? 26 : 60;
    for (let i = 0; i < n; i++) { const a = i / n * 6.283 + rnd(.12), c = Math.cos(a), s = Math.sin(a), f = 2.5 + Math.random() ** .6 * 8; dot(at.copy(foot).add(V(c * .7, .10 + Math.random() * .12, s * .7)), vel.set(c * f, .3 + Math.random() * .7, s * f).add(go), { span: .5 + Math.random() * .35, from: [.66, .60, .51], to: [.5, .46, .4], s0: .22, s1: .8 + Math.random() * 1.0, a: .20, add: 0, drag: 2.1 }); }
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, c = Math.cos(a), s = Math.sin(a), f = 6 + Math.random() * 7; dot(at.copy(foot).add(V(c * 1.1, .9 + rnd(.25), s * 1.1)), vel.set(c * f - s * 3, rnd(1) + .6, s * f + c * 3).add(go), { span: .25 + Math.random() * .3, from: hot, to: cool, s0: .07, s1: .015, drag: 1.2, rise: -5 }); }
    if (b.who === 'volt') for (let i = 0; i < 6; i++) { const a = i * 1.05 + Math.random(); zap(foot.clone().add(V(0, .9, 0)), foot.clone().add(V(Math.cos(a) * 3, .1 + Math.random() * .5, Math.sin(a) * 3)), .03, .12 + Math.random() * .1); }
  };
  // wheels coming down hard: a low ring of dust
  const dust = (b, v) => { ahead(b); for (let i = 0, n = lite ? 12 : 26; i < n; i++) { const a = i / n * 6.283 + rnd(.5), far = .15 + Math.random() * .4; at.copy(b.root.position).add(V(Math.cos(a) * far, .06, Math.sin(a) * far)); dot(at, vel.copy(dir).multiplyScalar(v * .55).add(V(Math.cos(a) * 1.7, .35 + Math.random() * .4, Math.sin(a) * 1.7)), { span: .35 + Math.random() * .3, from: [.62, .56, .47], to: [.5, .46, .4], s0: .12, s1: .5 + Math.random() * .4, a: .17, add: 0, drag: 2.8 }); } };
  return { rider, update, dust, blast, hit, glint, clash, finish, slam, puff, tall: h => { cloud.material.uniforms.tall.value = h / 2; } };
}
