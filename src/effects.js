// Flames, smoke, sparks and flying powers. Only for the eye: who gets hit is decided in fight.js.
import * as THREE from 'three';
import { CAST } from './cast.js';
import { makeFlame } from './world.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = x => (Math.random() - .5) * 2 * x;
// The colours of each rider's boost flame, and of their power: hot, then cooler.
const FLAME = { stars: [[2.4, .35, 1.1], [3, 1.6, 2.4]], aura: [[2.2, 1.3, .12], [3, 2.7, 1.4]], smoke: [[.75, .10, 1.5], [1.6, .7, 2.6]], sparks: [[.1, 1.1, 2.3], [2, 2.8, 3]], ghost: [[.10, 1.8, .35], [1.3, 2.8, 1.4]], wind: [[.15, 1.7, 1.5], [1.9, 2.9, 2.8]] };
const HUE = { riko: [[3, 1.8, 2.4], [2.2, .30, .95]], spark: [[1.6, 1.9, 2.8], [.25, .75, 2.8]], kage: [[2, 2.1, 2.4], [.55, .12, 1.1]], volt: [[2.2, 2.8, 3], [.1, 1.0, 2.6]], bones: [[1.5, 2.8, 1.6], [.08, 1.5, .3]], ren: [[2.2, 3, 2.9], [.12, 1.5, 1.35]] };
export const flameFor = who => makeFlame(...FLAME[CAST[who].boost]);

export function makeEffects(scene, lite = false) {
  // One cloud of soft dots for everything. add: 1 glows, 0 covers.
  const N = lite ? 420 : 900, dots = Array.from({ length: N }, () => ({ life: 0 })), pos = new Float32Array(N * 3), col = new Float32Array(N * 4), size = new Float32Array(N * 2), geo = new THREE.BufferGeometry(); let next = 0;
  for (const [k, a, n] of [['position', pos, 3], ['tint', col, 4], ['look', size, 2]]) geo.setAttribute(k, new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage));
  const cloud = new THREE.Points(geo, new THREE.ShaderMaterial({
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

  // ---------------------------------------------------------------- powers in the air
  const shots = [], star = (() => { const s = new THREE.Shape(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? .055 : .20; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } return new THREE.ExtrudeGeometry(s, { depth: .015, bevelEnabled: false }).rotateX(Math.PI / 2); })();
  const steel = new THREE.MeshStandardMaterial({ color: 0xd5dbe6, metalness: .9, roughness: .25, emissive: 0x8a5cff, emissiveIntensity: .35, side: THREE.DoubleSide }), orbGeo = new THREE.SphereGeometry(.17, 16, 12), orbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 2.3, 3.4) });
  const skull = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#d8ffe0'; g.beginPath(); g.arc(64, 54, 40, 0, 7); g.fill(); g.fillRect(42, 78, 44, 30); g.fillStyle = '#062a10'; for (const x of [47, 81]) { g.beginPath(); g.ellipse(x, 56, 12, 14, 0, 0, 7); g.fill(); } g.beginPath(); g.moveTo(64, 68); g.lineTo(58, 80); g.lineTo(70, 80); g.fill(); for (const x of [50, 60, 70]) g.fillRect(x, 92, 3, 16);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }); m.color.setRGB(.8, 2.2, 1); return m; })();
  const crescent = new THREE.RingGeometry(.40, .62, 28, 1, .35, Math.PI - .7).rotateX(Math.PI / 2), windMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 2.8, 2.6), side: THREE.DoubleSide, transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false });
  const from = V(), to = V();
  // b throws their power. victim: the body it flies at, or null for straight ahead (side: which way they turned if nobody is ahead).
  function power(b, q, victim) {
    const who = b.who; if (who === 'riko') return; ahead(b);
    bone(b, 'handL', from).add(bone(b, 'handR', to)).multiplyScalar(.5);
    if (victim) { bone(victim, 'chest', to); to.addScaledVector(ahead(victim), .06 * q.v); } else to.copy(from).addScaledVector(ahead(b), 12);
    const long = Math.max(.5, from.distanceTo(to)), aim = V().subVectors(to, from).normalize(), base = ahead(b, V()).multiplyScalar(q.v);
    if (who === 'volt') { const hand = from.clone(); for (let i = 0; i < 3; i++) zap(hand, V().copy(to).add(V(rnd(.15), rnd(.2), rnd(.15))), .05 - i * .012, .12 + i * .05); burst(to, who, 10); return; }
    const speed = 30, one = (mesh, spread = 0) => { mesh.position.copy(from); if (who === 'ren') { mesh.rotation.set(0, Math.atan2(aim.x, aim.z), (Math.random() - .5) * 1.1, 'YXZ'); } scene.add(mesh); shots.push({ who, mesh, p: from.clone(), v: aim.clone().applyAxisAngle(V(0, 1, 0), spread).multiplyScalar(speed).add(base), life: Math.min(.5, long / speed + .04), owed: 0, base }); };
    if (who === 'spark') one(new THREE.Mesh(orbGeo, orbMat)); if (who === 'kage') for (const a of [-.05, 0, .05]) one(new THREE.Mesh(star, steel), a); if (who === 'bones') { const s = new THREE.Sprite(skull); s.scale.setScalar(.75); one(s); } if (who === 'ren') one(new THREE.Mesh(crescent, windMat));
  }
  function burst(p, who, n = 16) { const [hot, cool] = HUE[who] ?? HUE.riko; for (let i = 0; i < (lite ? n / 2 : n); i++) dot(p, vel.set(rnd(1), rnd(1), rnd(1)).normalize().multiplyScalar(1.5 + Math.random() * 4.5), { span: .28 + Math.random() * .25, from: hot, to: cool, s0: .22, s1: .04, drag: 4 }); dot(p, vel.set(0, 0, 0), { span: .16, from: hot, to: cool, s0: .6, s1: 1.5, a: .7 }); }

  // ---------------------------------------------------------------- every frame, for every rider you can see. x: 0..1, how hard they boost
  const gold = new THREE.Color(1, .66, .06), blue = new THREE.Color();
  function rider(b, q, x, dt, clock) {
    b.flame.set(x); const kind = CAST[b.who].boost, [hot, cool] = HUE[b.who];
    if (b.who === 'spark') { const h = b.paint.hair; b.blue ??= h.color.clone(); b.gold = THREE.MathUtils.damp(b.gold ?? 0, x > .1 ? 1 : 0, x > .1 ? 14 : 4, dt); h.color.copy(b.blue).lerp(gold, b.gold); h.emissive.copy(gold); h.emissiveIntensity = b.gold * (.9 + .35 * Math.sin(clock * 31)); }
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
    // gathering strength before a power: the warning
    if (b.root.visible && b.who !== 'riko' && q.load > .02 && q.kick < .3) for (let n = owe(b, 'c', 90, dt); n > 0; n--) { ahead(b); bone(b, 'handL').add(bone(b, 'handR', to)).multiplyScalar(.5); const o = V(rnd(1), rnd(1), rnd(1)).normalize().multiplyScalar(.5); at.add(o); dot(at, vel.copy(dir).multiplyScalar(q.v).addScaledVector(o, -5), { span: .17, from: cool, to: hot, s0: .07, s1: .20, drag: 0 }); }
  }

  function update(dt) {
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i]; s.life -= dt; s.p.addScaledVector(s.v, dt); s.owed += dt * 75 * (lite ? .5 : 1);
      const [hot, cool] = HUE[s.who];
      for (; s.owed > 1; s.owed--) dot(at.copy(s.p).add(V(rnd(.06), rnd(.06), rnd(.06))), vel.copy(s.base).multiplyScalar(.9).add(V(rnd(.5), rnd(.5), rnd(.5))), { span: .26, from: hot, to: cool, s0: s.who === 'kage' ? .10 : .34, s1: .03, a: .6 });
      s.mesh.position.copy(s.p); if (s.who === 'kage') s.mesh.rotation.y += dt * 34; if (s.who === 'spark') s.mesh.scale.setScalar(1 + .25 * Math.sin(s.life * 70));
      if (s.life <= 0) { scene.remove(s.mesh); shots.splice(i, 1); }
    }
    for (const m of bolts) if (m.visible) { m.life -= dt; m.material.opacity = Math.max(0, m.life / m.span); m.visible = m.life > 0; }
    for (let i = 0; i < N; i++) {
      const d = dots[i]; if (!(d.life > 0)) { size[i * 2] = 0; col[i * 4 + 3] = 0; continue; }
      d.life -= dt; const t = 1 - Math.max(0, d.life) / d.span, k = Math.exp(-d.drag * dt); d.v.multiplyScalar(k); d.v.y += d.rise * dt; d.p.addScaledVector(d.v, dt);
      pos[i * 3] = d.p.x; pos[i * 3 + 1] = d.p.y; pos[i * 3 + 2] = d.p.z; for (let j = 0; j < 3; j++) col[i * 4 + j] = d.from[j] + (d.to[j] - d.from[j]) * t; col[i * 4 + 3] = d.a * Math.min(1, (1 - t) * 2.2); size[i * 2] = d.s0 + (d.s1 - d.s0) * t; size[i * 2 + 1] = d.add;
    }
    for (const k of ['position', 'tint', 'look']) geo.attributes[k].needsUpdate = true;
  }
  return { rider, power, update, hit: (b, who) => burst(bone(b, 'chest', V()), who, 22), tall: h => { cloud.material.uniforms.tall.value = h / 2; } };
}
