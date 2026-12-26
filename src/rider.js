// Poses the rider from the state of the ride. No canned animation: feet are
// pinned to the board, hips and chest follow the ride, knees and elbows are solved.
//
// Local space: +Z the way you travel, +Y up, +X left. The rider stands left foot
// forward, so their chest faces right (-X) and turning right is their toe side.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { clamp, damp, lerp } from './track.js';
import { CAST } from './cast.js';
import { anime } from './anime.js';
import { arm } from './weapons.js';
import { showAt, FACING } from './show.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), Y = V(0, 1, 0);
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const FINISHER = { bat: [0, .28], staff: [1, .30], blade: [1, .22], hammer: [0, .34], scythe: [1, .16], katana: [0, .12] };   // after a finisher: turns, and how high off the ground
const DECK = .115, SIDES = ['L', 'R'];

function basis(up, a) {                        // turns the rest pose (up +Y, facing +Z) to face angle a
  // built from the left-hand side, not the front, so it still works bent double in a tuck
  const y = up.clone().normalize(), x = facing(a + Math.PI / 2); x.addScaledVector(y, -x.dot(y)).normalize();
  const z = new THREE.Vector3().crossVectors(x, y);
  return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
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
  castAhead: { p: [.03, .78, -.04], t: [-.06, 1, .42], hip: -.55, chest: -.12, L: [.13, 1.24, .70], R: [-.11, 1.22, .68] },   // both palms at whoever is ahead
  castL: { p: [-.04, .80, -.04], t: [-.16, 1, .10], hip: -.30, chest: .75, L: [.74, 1.26, .16], R: [.62, 1.20, .02] },          // ...or at your side
  castR: { p: [.08, .80, -.04], t: [.16, 1, .10], hip: -1.45, chest: -1.55, L: [-.60, 1.22, .20], R: [-.74, 1.26, .04] },
};
const blend = (a, b, t) => t <= 0 ? a : Object.fromEntries(Object.keys(a).map(k => [k, Array.isArray(a[k]) ? mix(a[k], b[k], t) : lerp(a[k], b[k], t)]));

// models: 'board' and one for every rider (tools/bake_rider.py). look: { who, kit: accent colour,
// colours: { wheel, … } by material, ghost: true }
export function makeRider(models, look = {}) {
  const who = CAST[look.who ?? 'riko'], riderModel = clone(models[look.who ?? 'riko']), boardModel = models.board.clone(true);   // the originals stay in their rest pose
  const root = new THREE.Group(), body = new THREE.Group(), board = boardModel, paint = {};   // paint: this rider's own materials by name
  root.add(board, body); body.add(riderModel);
  const weapon = arm(who.weapon, body, look.kit ?? who.own, who.arc);
  const ghost = look.ghost && new THREE.MeshStandardMaterial({ color: 0x4fc3f0, emissive: 0x1f8fc8, emissiveIntensity: .6, transparent: true, opacity: .55, roughness: .4 });
  root.traverse(o => {
    if (!o.isMesh || o.name === 'arc') return;
    o.frustumCulled = false; o.castShadow = o.receiveShadow = !ghost;
    if (ghost) { o.material = ghost; o.renderOrder = 2; return; }
    const name = o.material.name, col = look.colours?.[name], fresh = !paint[name]; o.material = paint[name] ??= o.material.clone(); if (!fresh) return;
    if (col !== undefined) o.material.color.set(col);
    if (name.startsWith('anime')) anime(o.material, look.kit ?? who.own);
  });

  const palm = SIDES.map((k, i) => riderModel.getObjectByName('grip' + k)?.position.clone() ?? V(i ? -.058 : .058, -.098, 0)), thumb = V(0, 0, 1);   // where a weapon lies in each hand, in the rest pose
  const bones = {}, rest = {}; body.updateMatrixWorld(true);
  riderModel.traverse(o => { if (o.isBone) bones[o.name] = o; });
  for (const [n, b] of Object.entries(bones)) rest[n] = { q: b.getWorldQuaternion(Q()), p: b.getWorldPosition(V()) };
  const base = bones.hips.parent.getWorldQuaternion(Q());
  const seg = (a, b) => rest[b].p.clone().sub(rest[a].p);
  const len = { thigh: seg('thighL', 'shinL').length(), shin: seg('shinL', 'footL').length(), upper: seg('upperarmL', 'forearmL').length(), fore: seg('forearmL', 'handL').length() };

  const chains = Object.keys(bones).filter(n => bones[n.replace(/1$/, '3')] && n.endsWith('1')).map(n => [n.slice(0, -1), Math.sign(Math.round(rest[n].p.x * 20))]);   // [name, side it hangs on]
  bones.neck.position.y -= .022; bones.head.position.y -= .018;
  const cur = {};                              // current orientation of each bone, relative to rest
  function put(name, q) {
    const b = bones[name], parent = b.parent.isBone ? cur[b.parent.name].clone().multiply(rest[b.parent.name].q) : base;
    cur[name] = q; b.quaternion.copy(parent.clone().invert().multiply(q.clone().multiply(rest[name].q)));
  }
  const aim = (from, dir, q0) => Q().setFromUnitVectors(from.clone().normalize().applyQuaternion(q0), dir.clone().normalize()).multiply(q0);

  // the opening (show.js) is told from where the camera stands: right, up, towards it
  const near = facing(FACING), right = V(near.z, 0, -near.x), seen = (a, k = 1) => V(0, a[1] * k, 0).addScaledVector(right, a[0] * k).addScaledVector(near, a[2] * k), was = Q();
  const s = { show: 0, act: null, down: false, way: 0, falls: (look.who ?? '').length, spun: 1, over: 1, yaw: 0, roll: 0, fall: 0, bob: 0 };
  function update(q, dt, t) {
    const crash = q.crashed > 0;
    s.fall = damp(s.fall, crash ? 1 : 0, crash ? 9 : 30, dt);
    s.yaw = damp(s.yaw, -q.slideDir * q.slide * 1.22 - q.steer * .10, 14, dt);
    s.roll = damp(s.roll, clamp(q.lean, -1, 1) * lerp(.52, .34, q.slide), 10, dt);
    s.bob += dt * (3 + q.v * .9);

    let P = blend(blend(blend(POSES.ride, POSES.push, q.push), POSES.brake, q.brake), POSES.tuck, q.tuck);
    P = blend(P, q.slideDir < 0 ? POSES.heel : POSES.toe, clamp(q.slide * 1.1, 0, 1));
    const kicker = q.kickSide > 0 ? 1 : 0, jolt = (q.jolt ?? 0) * (q.joltSide ?? 1);
    const swing = weapon.step(q, dt), up = swing.up, daze = clamp(q.open ?? 0, 0, 1) * (crash ? 0 : 1);
    if (q.show !== undefined) s.act = showAt(look.who ?? 'riko', q.show, q.still); s.show = damp(s.show, q.show !== undefined ? 1 : 0, q.show !== undefined ? 60 : 9, dt); if (s.show < .01) s.act = null;
    const act = s.act, on = act ? s.show : 0, hold = act && ['', '2'].map(n => { was.setFromAxisAngle(near, act.w * Math.PI * 2); return { a: seen(act['a' + n]).normalize(), dir: seen(act['a' + n]).normalize().applyQuaternion(was), edge: seen(act['e' + n]).applyQuaternion(was) }; });
    P = blend(P, blend(kicker ? POSES.castR : POSES.castL, POSES.castAhead, clamp((Math.abs(q.kickAim ?? 0) - 1) / 2, 0, .6)), up);
    if (up > 0) P = { ...P, chest: P.chest - q.kickSide * up * (.45 - .55 * swing.p), t: [P.t[0] - q.kickSide * up * .10 * swing.p, P.t[1], P.t[2]] };   // wind up, then turn into it
    if (act) P = blend(P, { p: seen(act.p).toArray(), t: seen(act.b).toArray(), hip: FACING + act.hip, chest: FACING + act.chest, L: seen(act.L).toArray(), R: seen(act.R).toArray() }, on);
    const breath = on * Math.sin(t * 2.1) * .006, buzz = breath + (1 - on) * Math.sin(s.bob) * .004 + (1 - on) * Math.sin(s.bob * 2.3) * .003;
    const crouch = -.09 * Math.abs(q.lean) * (1 - q.slide);

    // board: yaws in a slide, tilts into the turn
    const tilt = clamp(q.lean, -1, 1) * .16 * (1 - q.slide) + q.slide * q.slideDir * .05;
    board.rotation.set(0, s.yaw, tilt, 'YXZ'); board.position.set(0, 0, 0);
    const onDeck = v => v.applyEuler(board.rotation);

    const pelvis = V(...P.p); pelvis.y += buzz + crouch; pelvis.x -= q.lean * .16 * (1 - q.slide);
    const torso = V(...P.t); torso.x -= q.lean * .22 + jolt * .55; torso.x += Math.sin(t * 11) * .34 * daze; torso.z -= (.22 + Math.cos(t * 8.3) * .20) * daze; torso.normalize();   // a kick folds you away from it
    const hipQ = basis(Y.clone().lerp(torso, .45), P.hip), chestQ = basis(torso, P.chest);
    const headUp = Y.clone().lerp(torso, .22), headQ = basis(headUp, lerp(-q.lean * .35 - q.slide * q.slideDir * .12, FACING + (act?.face ?? 0), on));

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
      const footQ = Q().setFromEuler(new THREE.Euler(lift, footYaw, 0, 'YXZ'));
      const ankle = foot.clone().add(V(0, rest['foot' + k].p.y, 0).applyQuaternion(footQ));
      const hip = at('thigh' + k, 'hips', cur.hips, pelvis);
      const pole = facing(lerp(P.hip, footYaw, .6)).multiplyScalar(1).add(facing(0).multiplyScalar(front ? .28 : -.05)).add(V(0, .45, 0));
      const knee = joint(hip, ankle, len.thigh, len.shin, pole);
      put('thigh' + k, aim(seg('thigh' + k, 'shin' + k), knee.clone().sub(hip), cur.hips));
      put('shin' + k, aim(seg('shin' + k, 'foot' + k), ankle.clone().sub(knee), cur['thigh' + k]));
      put('foot' + k, footQ);

      const hand = V(...P[k]); hand.y += buzz * 2 + crouch; hand.x -= q.lean * .20 * (1 - q.slide) + jolt * .25; hand.y += Math.abs(jolt) * .22;
      if (!act) weapon.wrist(i, q, hand);
      if (daze) hand.add(V((i ? -.16 : .16) * daze + Math.sin(t * 13 + i * 2) * .14 * daze, (.30 + Math.cos(t * 12 + i * 3) * .22) * daze, .12 * daze));   // thrown off balance: arms out, rowing
      const sh = at('upperarm' + k, 'chest', cur.chest, chestP), outward = V(front ? 1 : -1, 0, 0).applyQuaternion(cur.chest);
      const elbow = joint(sh, hand, len.upper, len.fore, outward.multiplyScalar(lerp(.6, 1, q.tuck)).add(V(0, lerp(-.7, .55, q.tuck), 0)).addScaledVector(facing(P.chest), -.35));
      put('upperarm' + k, aim(seg('upperarm' + k, 'forearm' + k), elbow.clone().sub(sh), cur.chest));
      put('forearm' + k, aim(seg('forearm' + k, 'hand' + k), hand.clone().sub(elbow), cur['upperarm' + k]));
      const n = weapon.two ? 1 - i : i === 1 ? 0 : -1, both = i === 0 && !weapon.two;       // n: which weapon is in this hand
      if (n < 0 && !(both && up > .3 && !act)) { put('hand' + k, cur['forearm' + k].clone()); return; }
      const dir = weapon.aim(Math.max(n, 0), q, hand, V(0, 0, 0)); const free = dir.clone(); if (act) { const h = hold[Math.max(n, 0)]; free.lerp(h.a, on).normalize(); dir.lerp(h.dir, on).normalize(); weapon.edge(h.edge, on); }
      const held = aim(thumb, free, cur['forearm' + k]), bend = held.angleTo(cur['forearm' + k]);
      put('hand' + k, cur['forearm' + k].clone().slerp(held, Math.min(1, 1.25 / Math.max(bend, .01))));                    // a wrist only bends so far
      if (n >= 0) weapon.put(n, hand.clone().add(palm[i].clone().applyQuaternion(cur['hand' + k])).add(V(0, act?.up ?? 0, 0)), dir, q);
    });

    if (act) weapon.ribbon(act.rib * on, dt); else weapon.trail(q);
    const wind = clamp(q.v / 13, 0, 1);        // scarves, ribbons and long hair: hang when slow, stream when fast
    chains.forEach(([c, side], n) => {
      const aimed = V(side * .35 * (1 - wind * .5), lerp(-1, c === 'scarf' ? -.04 : c === 'mane' ? -.75 : -.35, wind), lerp(c === 'mane' ? -.12 : -.32, -1, wind)), loose = c === 'mane' ? .45 : 1; if (crash) aimed.set(.3, .2, -1);
      for (let i = 1; i <= 3; i++) {
        const u = t + n * .37, dir = aimed.clone().add(V((Math.sin(u * 7.5 - i * 1.2) * .09 * wind + Math.sin(u * 1.9 - i * .6) * .05) * i * loose - q.lean * .25, Math.sin(u * 9.7 - i * 1.5) * .08 * i * wind * loose, 0));
        put(c + i, aim(seg(c + '1', c + '3'), dir, Q()));
      }
    });

    // whole rider leans about the wheels; a crash lays them on the road and lets the board go
    body.rotation.set(0, 0, s.roll * .55); board.position.x = 0; body.position.set(0, 0, 0);
    if (act) {                                 // rolling in, jumping, turning about; the board can flip on its own
      const roll = act.flip * Math.PI * 2, about = act.spin * Math.PI * 2; body.rotation.y += about; body.position.set(0, act.hop, -act.back); board.position.set(.08 * Math.sin(roll), act.hop * .96 + .08 * (1 - Math.cos(roll)), -act.back); board.rotation.y += about; board.rotation.z += roll;
    }
    if (swing.form === 2 && swing.hit && !act) {   // the end of a combo carries you round, or off the ground
      const [turns, high] = FINISHER[who.weapon], k = clamp(swing.since / .55, 0, 1), about = -q.kickSide * turns * Math.PI * 2 * (1 - (1 - k) ** 2), hop = Math.sin(k * Math.PI) * high;
      body.rotation.y += about; body.position.y += hop; board.rotation.y += about; board.position.y += hop * .97;
    }
    if (crash && !s.down) { s.way = s.falls++ % 3; s.spun = 0; s.over = jolt < -.1 ? 1 : -1; } s.down = crash; s.spun = Math.min(1, s.spun + dt / .7);
    if (s.fall > .01) {                        // three ways to go down: flat, rolling over, head over heels
      const far = (s.way === 2 ? s.spun : 1 - (1 - s.spun) ** 2) * Math.PI * 2 * (s.spun < 1 ? 1 : 0), up = Math.sin(s.spun * Math.PI), lie = -1.35 * s.fall;
      body.rotation.set(lie - (s.way === 2 ? far : 0), s.over * (s.fall * -.8 + (s.way === 1 ? far : 0)), .3 * s.fall); body.position.y = .16 * s.fall + up * [.10, .35, .60][s.way]; body.position.z = 0;
      if (s.way === 2) { body.position.y += .85 * (Math.cos(lie) - Math.cos(lie - far)); body.position.z = .85 * (Math.sin(lie) - Math.sin(lie - far)); }   // turning about the hips, not the feet
      board.position.set(-.9 * s.fall, Math.sin(Math.min(1, s.fall) * 3.1) * .5, 1.3 * s.fall); board.rotation.set(s.fall * 2.9, s.fall * 1.4, 0);
    }
  }
  const fine = []; root.traverse(o => { if (/_(bits|kit)/.test(o.name) || /_(bits|kit)/.test(o.parent?.name)) fine.push(o); });   // what is too small to see from afar
  return { root, body, board, update, tip: out => weapon.items[0].localToWorld(out.set(0, weapon.use.long, 0)), bones, ghost, paint, fine, who: look.who ?? 'riko' };
}
