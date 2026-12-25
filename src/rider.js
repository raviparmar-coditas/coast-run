// Poses the Blender rider from the state of the ride. No canned animation: feet are
// pinned to the board, hips and chest follow the ride, knees and elbows are solved.
//
// Local space: +Z the way you travel, +Y up, +X left. The rider stands left foot
// forward, so their chest faces right (-X) and turning right is their toe side.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { clamp, damp, lerp } from './track.js';
import { CAST } from './cast.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), Y = V(0, 1, 0);
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const DECK = .115, SIDES = ['L', 'R'];

function basis(up, a) {                        // turns the rest pose (up +Y, facing +Z) to face angle a
  // built from the left-hand side, not the front, so it still works bent double in a tuck
  const y = up.clone().normalize(), x = facing(a + Math.PI / 2); x.addScaledVector(y, -x.dot(y)).normalize();
  const z = new THREE.Vector3().crossVectors(x, y);
  return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
const GLOWS = { glow: 1.5, ghost: 1.6, eyeglow: 1.4 };   // materials that shine by themselves, and how much
const facing = a => V(Math.sin(a), 0, Math.cos(a));
function joint(a, b, l1, l2, pole) {           // knee or elbow position; b is pulled in if out of reach
  const d = b.clone().sub(a), len = Math.min(d.length(), (l1 + l2) * .998); d.normalize();
  b.copy(a).addScaledVector(d, len);
  const along = (l1 * l1 - l2 * l2 + len * len) / (2 * len), h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return a.clone().addScaledVector(d, along).addScaledVector(side, h);
}

// pelvis [x,y,z], torso direction [x,y,z], hip/chest facing (radians, 0 = forwards, - = right), hands [x,y,z]
const POSES = {
  ride: { p: [.05, .85, -.03], t: [-.10, 1, .20], hip: -1.15, chest: -.80, L: [.16, .98, .46], R: [-.10, .93, -.50] },
  push: { p: [.02, .90, .02], t: [-.02, 1, .36], hip: -.35, chest: -.20, L: [.34, .98, .34], R: [-.34, .92, -.26] },
  tuck: { p: [.05, .64, -.17], t: [-.04, .30, 1], hip: -.62, chest: -.10, L: [.10, .93, -.06], R: [-.08, .93, -.08] },
  heel: { p: [.30, .56, -.12], t: [-.26, 1, .50], hip: -.15, chest: -.10, L: [.62, .98, .42], R: [-.55, 1.02, .34] },
  toe: { p: [-.13, .68, -.02], t: [-.34, 1, .30], hip: -1.95, chest: -1.25, L: [.10, 1.28, .66], R: [-.72, .34, -.16] },
  brake: { p: [.05, .90, -.10], t: [-.05, 1, -.02], hip: -.8, chest: -.5, L: [.46, 1.08, .20], R: [-.44, 1.06, -.10] },
  kickR: { p: [.13, .86, .02], t: [.42, 1, .06], hip: -.75, chest: -.55, L: [.62, 1.12, .22], R: [-.22, 1.12, .30] },   // weight goes over the other foot
  kickL: { p: [-.11, .86, -.06], t: [-.42, 1, .06], hip: -.30, chest: -.15, L: [.22, 1.12, .32], R: [-.62, 1.12, .08] },
  castAhead: { p: [.03, .78, -.04], t: [-.06, 1, .42], hip: -.55, chest: -.12, L: [.13, 1.24, .70], R: [-.11, 1.22, .68] },   // both palms at whoever is ahead
  castL: { p: [-.04, .80, -.04], t: [-.16, 1, .10], hip: -.30, chest: .75, L: [.74, 1.26, .16], R: [.62, 1.20, .02] },          // ...or at your side
  castR: { p: [.08, .80, -.04], t: [.16, 1, .10], hip: -1.45, chest: -1.55, L: [-.60, 1.22, .20], R: [-.74, 1.26, .04] },
  roar: { p: [.03, .74, -.10], t: [-.05, .74, .80], hip: -.60, chest: -.10, L: [.46, .86, -.14], R: [-.44, .86, -.18] },
};
const blend = (a, b, t) => t <= 0 ? a : Object.fromEntries(Object.keys(a).map(k => [k, Array.isArray(a[k]) ? mix(a[k], b[k], t) : lerp(a[k], b[k], t)]));

// castSource: every part of every rider on one skeleton. look: { who, kit: accent colour, shirt: texture,
// colours: { helmet, stripe, jeans, wheel, skin }, ghost: true }
export function makeRider(castSource, boardSource, look = {}) {
  const who = CAST[look.who ?? 'classic'], riderModel = clone(castSource), boardModel = boardSource.clone(true);   // the originals stay in their rest pose
  const every = new Set(Object.values(CAST).flatMap(c => c.parts)), spare = [];
  riderModel.traverse(o => { if (every.has(o.name) && !who.parts.includes(o.name)) spare.push(o); }); for (const o of spare) o.removeFromParent();
  const root = new THREE.Group(), body = new THREE.Group(), board = boardModel, paint = {};   // paint: this rider's own materials by name
  root.add(board, body); body.add(riderModel);
  const ghost = look.ghost && new THREE.MeshStandardMaterial({ color: 0x4fc3f0, emissive: 0x1f8fc8, emissiveIntensity: .6, transparent: true, opacity: .55, roughness: .4 });
  root.traverse(o => {
    if (!o.isMesh) return;
    o.frustumCulled = false; o.castShadow = o.receiveShadow = !ghost;
    if (ghost) { o.material = ghost; o.renderOrder = 2; return; }
    const name = o.material.name, col = look.colours?.[name] ?? who.colours?.[name], fresh = !paint[name]; o.material = paint[name] ??= o.material.clone(); if (!fresh) return;
    if (name === 'shirt') { o.material.map = look.shirt; o.material.color.set(0xffffff); } else if (name === 'kit') o.material.color.set(look.kit ?? who.own); else if (col !== undefined) o.material.color.set(col);
    if (GLOWS[name]) { o.material.emissive.set(o.material.color); o.material.emissiveIntensity = GLOWS[name]; }
    if (who.parts.includes('drako_wings') && name === 'kit') o.material.side = THREE.DoubleSide; if (who.parts.includes('kage_scarf') && name === 'kit') o.material.side = THREE.DoubleSide;
  });

  const bones = {}, rest = {}; body.updateMatrixWorld(true);
  riderModel.traverse(o => { if (o.isBone) bones[o.name] = o; });
  for (const [n, b] of Object.entries(bones)) rest[n] = { q: b.getWorldQuaternion(Q()), p: b.getWorldPosition(V()) };
  const base = bones.hips.parent.getWorldQuaternion(Q());
  const seg = (a, b) => rest[b].p.clone().sub(rest[a].p);
  const len = { thigh: seg('thighL', 'shinL').length(), shin: seg('shinL', 'footL').length(), upper: seg('upperarmL', 'forearmL').length(), fore: seg('forearmL', 'handL').length() };

  bones.neck.position.y -= .022; bones.head.position.y -= .018;
  const cur = {};                              // current orientation of each bone, relative to rest
  function put(name, q) {
    const b = bones[name], parent = b.parent.isBone ? cur[b.parent.name].clone().multiply(rest[b.parent.name].q) : base;
    cur[name] = q; b.quaternion.copy(parent.clone().invert().multiply(q.clone().multiply(rest[name].q)));
  }
  const aim = (from, dir, q0) => Q().setFromUnitVectors(from.clone().normalize().applyQuaternion(q0), dir.clone().normalize()).multiply(q0);

  const turn = (x, y, z) => Q().setFromEuler(new THREE.Euler(x, y, z)), has = n => who.parts.includes(n), s = { yaw: 0, roll: 0, fall: 0, bob: 0, wing: 0 };
  function update(q, dt, t) {
    const crash = q.crashed > 0;
    s.fall = damp(s.fall, crash ? 1 : 0, crash ? 9 : 30, dt);
    s.yaw = damp(s.yaw, -q.slideDir * q.slide * 1.22 - q.steer * .10, 14, dt);
    s.roll = damp(s.roll, clamp(q.lean, -1, 1) * lerp(.52, .34, q.slide), 10, dt);
    s.bob += dt * (3 + q.v * .9);

    let P = blend(blend(blend(POSES.ride, POSES.push, q.push), POSES.brake, q.brake), POSES.tuck, q.tuck);
    P = blend(P, q.slideDir < 0 ? POSES.heel : POSES.toe, clamp(q.slide * 1.1, 0, 1));
    const out = q.kick ?? 0, up = Math.max(q.load ?? 0, out), kicker = q.kickSide > 0 ? 1 : 0, jolt = (q.jolt ?? 0) * (q.joltSide ?? 1);
    const byFoot = look.who === undefined || look.who === 'classic';                                             // the others use their hands, or their mouth
    P = blend(P, byFoot ? kicker ? POSES.kickR : POSES.kickL : look.who === 'drako' ? POSES.roar : blend(kicker ? POSES.castR : POSES.castL, POSES.castAhead, clamp((Math.abs(q.kickAim ?? 0) - 1) / 2, 0, 1)), byFoot ? up : up * (.55 + .45 * out));
    const buzz = Math.sin(s.bob) * .004 + Math.sin(s.bob * 2.3) * .003;
    const crouch = -.09 * Math.abs(q.lean) * (1 - q.slide);

    // board: yaws in a slide, tilts into the turn
    const tilt = clamp(q.lean, -1, 1) * .16 * (1 - q.slide) + q.slide * q.slideDir * .05;
    board.rotation.set(0, s.yaw, tilt, 'YXZ'); board.position.set(0, 0, 0);
    const onDeck = v => v.applyEuler(board.rotation);

    const pelvis = V(...P.p); pelvis.y += buzz + crouch; pelvis.x -= q.lean * .16 * (1 - q.slide);
    const torso = V(...P.t); torso.x -= q.lean * .22 + jolt * .55; torso.normalize();   // a kick folds you away from it
    const hipQ = basis(Y.clone().lerp(torso, .45), P.hip), chestQ = basis(torso, P.chest);
    const headUp = Y.clone().lerp(torso, .22), headQ = basis(headUp, -q.lean * .35 - q.slide * q.slideDir * .12);

    bones.hips.position.copy(pelvis);
    put('hips', hipQ); put('spine', hipQ.clone().slerp(chestQ, .5)); put('chest', chestQ);
    put('neck', chestQ.clone().slerp(headQ, .5)); put('head', headQ);

    const at = (name, from, q0, p0) => p0.clone().add(rest[name].p.clone().sub(rest[from].p).applyQuaternion(q0));
    const spineP = at('spine', 'hips', cur.hips, pelvis), chestP = at('chest', 'spine', cur.spine, spineP);

    SIDES.forEach((k, i) => {
      const front = i === 0;
      const foot = onDeck(V(front ? .012 : .02, DECK, front ? .255 : -.27));
      let footYaw = s.yaw + (front ? -.95 : -1.42), lift = 0;
      if (!front && q.push > .02) {            // back foot kicks the ground
        const c = t * 5.2, w = q.push; foot.lerp(V(-.24, .02 + Math.max(0, Math.sin(c)) * .16, -.10 + Math.cos(c) * .42), w); footYaw = lerp(footYaw, -.1, w); lift = Math.max(0, -Math.cos(c)) * .5 * w;
      }
      if (!front && q.brake > .02) { foot.lerp(V(-.26, .015, .02), q.brake); footYaw = lerp(footYaw, -.05, q.brake); }
      if (byFoot && i === kicker && up > .01) {          // knee up beside you, then straight out at them
        const w = q.kickSide, knee = V(-w * .30, .46, .02), hit = V(-w * 1.0, .80, .10 + clamp(q.kickAim ?? 0, -.6, .6));
        foot.lerp(knee.lerp(hit, out), up); footYaw = lerp(footYaw, -w * 1.2, up); lift = lerp(lift, -.9 * out, up);
      }
      const footQ = Q().setFromEuler(new THREE.Euler(lift, footYaw, 0, 'YXZ'));
      const ankle = foot.clone().add(V(0, rest['foot' + k].p.y, 0).applyQuaternion(footQ));
      const hip = at('thigh' + k, 'hips', cur.hips, pelvis);
      const pole = facing(lerp(P.hip, footYaw, .6)).multiplyScalar(1).add(facing(0).multiplyScalar(front ? .28 : -.05)).add(V(0, .45, 0));
      const knee = joint(hip, ankle, len.thigh, len.shin, pole);
      put('thigh' + k, aim(seg('thigh' + k, 'shin' + k), knee.clone().sub(hip), cur.hips));
      put('shin' + k, aim(seg('shin' + k, 'foot' + k), ankle.clone().sub(knee), cur['thigh' + k]));
      put('foot' + k, footQ);

      const hand = V(...P[k]); hand.y += buzz * 2 + crouch; hand.x -= q.lean * .20 * (1 - q.slide) + jolt * .25; hand.y += Math.abs(jolt) * .22;
      const sh = at('upperarm' + k, 'chest', cur.chest, chestP), outward = V(front ? 1 : -1, 0, 0).applyQuaternion(cur.chest);
      const elbow = joint(sh, hand, len.upper, len.fore, outward.multiplyScalar(lerp(.6, 1, q.tuck)).add(V(0, lerp(-.7, .55, q.tuck), 0)).addScaledVector(facing(P.chest), -.35));
      put('upperarm' + k, aim(seg('upperarm' + k, 'forearm' + k), elbow.clone().sub(sh), cur.chest));
      put('forearm' + k, aim(seg('forearm' + k, 'hand' + k), hand.clone().sub(elbow), cur['upperarm' + k]));
      put('hand' + k, cur['forearm' + k].clone());
    });

    if (has('drako_tail')) {                   // counterweight: swings out of a turn, and is never quite still
      let q0 = cur.hips.clone().multiply(turn(0, -P.hip * .62, 0));
      for (let i = 1; i <= 4; i++) { q0 = q0.multiply(turn(-.05 - .10 * (i > 2) - q.tuck * .05, Math.sin(t * 2.3 - i * .9) * .13 + q.lean * .16, 0)); put('tail' + i, q0.clone()); }
    }
    if (has('drako_wings')) {                  // folded back, half open to brake or slide, wide on a boost
      const open = crash ? .9 : q.nitro > 0 ? 1 : Math.max(q.brake * .7, q.slide * .55, .06 + q.push * .1); s.wing = damp(s.wing, open, open > s.wing ? 10 : 5, dt);
      const beat = Math.sin(t * (q.nitro > 0 ? 13 : 2.1)) * (q.nitro > 0 ? .20 : .03), f = 1 - s.wing;
      for (const [k, w] of [['L', 1], ['R', -1]]) { const a = cur.chest.clone().multiply(turn(0, w * (1.12 * f + .10), w * (beat - .18 * f - 1.75 * q.tuck * f))); put('wing' + k, a); put('tip' + k, a.clone().multiply(turn(0, w * .30 * f, w * (beat * .6 - (1.75 - 1.1 * q.tuck) * f)))); }
    }
    if (has('kage_scarf')) {                   // hangs when slow, streams when fast
      const wind = clamp(q.v / 13, 0, 1), aimed = V(0, lerp(-1, .02, wind), lerp(-.22, -1, wind)); if (crash) aimed.set(.3, .2, -1);
      for (let i = 1; i <= 3; i++) {
        const dir = aimed.clone().add(V(Math.sin(t * 7.5 - i * 1.2) * .09 * i * wind - q.lean * .25, Math.sin(t * 9.7 - i * 1.5) * .08 * i * wind, 0));
        put('scarf' + i, aim(seg('scarf1', 'scarf3'), dir, Q()));
      }
    }

    // whole rider leans about the wheels; a crash lays them on the road and lets the board go
    body.rotation.set(0, 0, s.roll * .55); board.position.x = 0; body.position.set(0, 0, 0);
    if (s.fall > .01) {
      body.rotation.set(-1.35 * s.fall, s.fall * .8, .3 * s.fall); body.position.y = .16 * s.fall;
      board.position.set(-.9 * s.fall, Math.sin(Math.min(1, s.fall) * 3.1) * .5, 1.3 * s.fall); board.rotation.set(s.fall * 2.9, s.fall * 1.4, 0);
    }
  }
  return { root, body, board, update, bones, ghost, paint, who: look.who ?? 'classic' };
}

export function shirtTexture(cloth = '#e9e5da', sky = '#e8a33a', sun = '#c9472b', sea = '#1f5d78') {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  g.fillStyle = cloth; g.fillRect(0, 0, 1024, 512);
  const stamp = (x, y, r) => {                 // sun over waves
    g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.clip();
    g.fillStyle = sky; g.fillRect(x - r, y - r, 2 * r, 2 * r); g.fillStyle = sun; g.beginPath(); g.arc(x, y - r * .05, r * .52, 0, 7); g.fill();
    [sea, '#e9e5da', sea].forEach((col, i) => { g.fillStyle = col; g.beginPath(); g.moveTo(x - r, y + r); for (let k = 0; k <= 30; k++) g.lineTo(x - r + k / 15 * r, y + r * (.12 + i * .24) + Math.sin(k * .9 + i * 2) * r * .07); g.lineTo(x + r, y + r); g.fill(); });
    g.restore(); g.lineWidth = r * .08; g.strokeStyle = '#1b2c3a'; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
  };
  stamp(768, 190, 92); stamp(310, 160, 24);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 8;
  return t;
}
