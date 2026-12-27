// Poses the rider from the state of the ride. No canned animation: feet are
// pinned to the board, hips and chest follow the ride, knees and elbows are solved.
// What gives it weight (springs, the stride of a push, the tumble of a fall) is in motion.js.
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
import { spring, ragdoll, loose, stride } from './motion.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), Y = V(0, 1, 0);
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const FINISHER = { bat: [0, .28], staff: [1, .30], blade: [1, .22], hammer: [0, .34], scythe: [1, .16], katana: [0, .12] };   // after a finisher: turns, and how high off the ground
const WHIRL = [2, .46, .72];                   // the super attack: turns, height, seconds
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
  rise: { p: [.06, .52, -.20], t: [-.26, .84, .62], hip: -.95, chest: -.70, L: [.10, .66, .52], R: [-.44, .12, .16] },          // back on the board after a fall: low, one hand on the road
  air: { p: [.03, .66, -.05], t: [-.16, 1, .26], hip: -1.05, chest: -.62, L: [.60, 1.06, .34], R: [-.52, 1.10, -.36] },          // off the ground: knees up, arms out
  grab: { p: [.10, .47, -.07], t: [-.62, .80, .28], hip: -1.35, chest: -1.10, L: [-.16, .15, .10], R: [-.10, 1.16, -.62] },     // one hand on the edge of the board
  ball: { p: [.03, .54, -.06], t: [-.10, .62, .78], hip: -.90, chest: -.45, L: [.26, .52, .34], R: [-.26, .52, .26] },          // small, to turn over quickly
  castAhead: { p: [.03, .78, -.04], t: [-.06, 1, .42], hip: -.55, chest: -.12, L: [.13, 1.24, .70], R: [-.11, 1.22, .68] },   // both palms at whoever is ahead
  castL: { p: [-.04, .80, -.04], t: [-.16, 1, .10], hip: -.30, chest: .75, L: [.74, 1.26, .16], R: [.62, 1.20, .02] },          // ...or at your side
  castR: { p: [.08, .80, -.04], t: [.16, 1, .10], hip: -1.45, chest: -1.55, L: [-.60, 1.22, .20], R: [-.74, 1.26, .04] },
};
const blend = (a, b, t) => t <= 0 ? a : Object.fromEntries(Object.keys(a).map(k => [k, Array.isArray(a[k]) ? mix(a[k], b[k], t) : lerp(a[k], b[k], t)]));

// models: 'board' and one for every rider (tools/bake_rider.py). look: { who, kit: accent colour,
// colours: { wheel, … } by material, ghost: true }
export function makeRider(models, look = {}) {
  const who = CAST[look.who ?? 'riko'], riderModel = clone(models[look.who ?? 'riko']), boardModel = models.board.clone(true);   // the originals stay in their rest pose
  const root = new THREE.Group(), whole = new THREE.Group(), body = new THREE.Group(), board = boardModel, paint = {};   // paint: this rider's own materials by name
  root.add(whole); whole.add(board, body); body.add(riderModel);       // whole: rider and board, turned over together in a stunt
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
  const s = { show: 0, act: null, down: false, falls: (look.who ?? '').length, limp: 0, rise: 0, h: 0, vh: 0, air: 0, nose: 0, yaw: 0, roll: 0, bob: 0, v: 0, acc: 0, jolt: 0, step: 0, road: 0, next: 9, hop: 0, at: V(0, 0, 0), glide: V(0, 0, 0) };
  const hipS = spring(2.7, .55), torsoS = spring(2.1, .48), yawS = spring(2.4, .72, 2), headS = spring(3.0, .75, 2), handS = [spring(3.1, .52), spring(3.1, .52)];      // heavy parts answer late, light ones quickly
  const home = Object.fromEntries(Object.entries(rest).map(([n, b]) => [n, b.p.toArray()])), doll = ragdoll(home), stray = loose(), limp = {}, CORE = ['hips', 'spine', 'chest', 'neck', 'head', ...['thigh', 'shin', 'foot', 'upperarm', 'forearm', 'hand'].flatMap(n => [n + 'L', n + 'R'])];
  const P3 = n => V(...doll.at[n]), axis = V(0, 0, 0);
  function dollPose() {                        // the tumbling points as turns of the bones
    const frame = (l, rt, low, high) => { const y = P3(high).sub(P3(low)).normalize(), x = P3(l).sub(P3(rt)); x.addScaledVector(y, -x.dot(y)).normalize(); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, axis.crossVectors(x, y))); };
    limp.hips = frame('thighL', 'thighR', 'hips', 'chest'); limp.chest = frame('upperarmL', 'upperarmR', 'chest', 'neck'); limp.spine = limp.hips.clone().slerp(limp.chest, .5); limp.neck = limp.chest;
    limp.head = aim(seg('chest', 'neck'), P3('head').sub(P3('chest')), limp.chest).slerp(limp.chest, .5);
    for (const k of SIDES) for (const [a, b, c, from] of [['thigh', 'shin', 'foot', 'hips'], ['upperarm', 'forearm', 'hand', 'chest']]) {
      limp[a + k] = aim(seg(a + k, b + k), P3(b + k).sub(P3(a + k)), limp[from]); limp[b + k] = aim(seg(b + k, c + k), P3(c + k).sub(P3(b + k)), limp[a + k]); limp[c + k] = limp[b + k];
    }
  }
  function update(q, dt, t) {
    const crash = q.crashed > 0, away = s.at.distanceTo(root.position); dt = Math.min(dt, .1);
    // what the body feels: speeding up, braking, bumps in the road, a blow
    const dv = q.v - s.v; s.v = q.v; s.acc = damp(s.acc, crash || Math.abs(dv) > 2.5 ? 0 : clamp(dv / Math.max(dt, .004), -9, 9), 9, dt);
    const hit = (q.jolt ?? 0) > s.jolt + .25 ? (q.joltSide ?? 1) : 0; s.jolt = q.jolt ?? 0;
    if (hit && !crash) { hipS.kick(-hit * 3.4, -1.9, -.5); torsoS.kick(-hit * 13, -1.0, -2.2); yawS.kick(hit * 5, hit * 11); headS.kick(-hit * 13, -1.5); handS[0].kick(-hit * 4, hit > 0 ? 5 : 7, -1); handS[1].kick(-hit * 4, hit > 0 ? 7 : 5, -1); }
    // off the ground: spring up, knees to the chest, reach for the road, and let the legs take the landing
    const h = q.h ?? 0, vh = dt > 0 ? (h - s.h) / dt : 0, fly = h > .02 && !q.on && !q.ramp && !crash && (h !== s.h || s.vh !== 0), fell = s.vh < -1.5 && vh > s.vh + 1.2 && !fly ? Math.min(8, -s.vh) : 0;
    if (fly && s.air < .05 && vh > 2) { hipS.kick(0, 1.4, 0); torsoS.kick(0, 0, -1.4); for (const k of handS) k.kick(0, 4.5, 0); s.nose = 1; }
    if (fell && !crash) { hipS.kick(0, -.42 * fell, 0); torsoS.kick(0, 0, .34 * fell); for (const k of handS) k.kick(0, -.75 * fell, 0); }
    s.h = h; s.vh = vh; s.air = damp(s.air, fly ? 1 : 0, fly ? 13 : 16, dt); s.nose = damp(s.nose, 0, 7, dt); const tuck = s.air * (.35 + .65 * (1 - clamp(Math.abs(vh) / 7.6, 0, 1)));
    const stunt = crash ? 0 : q.stunt ?? 0, kind = Math.abs(stunt), done = stunt ? clamp(q.spun ?? 0, 0, 1) : 0, turned = done * done * (3 - 2 * done) * .6 + done * .4, busy = stunt ? clamp(Math.min(done * 6, (1 - done) * 5), 0, 1) : 0;
    if (h < .02) s.road += q.v * dt; s.hop = damp(s.hop, 0, 16, dt);
    if (s.road > s.next) { const k = clamp(q.v / 20, 0, 1) * (.5 + .5 * Math.sin(s.next * 7.3) ** 2); s.next = s.road + 7 + 16 * Math.sin(s.next * 3.1) ** 2; if (!crash) { s.hop = .016 * k; hipS.kick(0, -.62 * k, 0); torsoS.kick(0, 0, .5 * k); for (const h of handS) h.kick(0, -.7 * k, 0); } }      // a crack in the tarmac: the knees take it
    if (crash && !s.down) {                    // off the board: from exactly how they stood, with the speed they had
      root.updateMatrixWorld(true); const from = {}; for (const n of Object.keys(doll.at)) from[n] = root.worldToLocal(bones[n].getWorldPosition(V(0, 0, 0))).toArray();
      const side = Math.abs(q.jolt ?? 0) > .1 ? -(q.joltSide ?? 1) : q.lean > 0 ? -1 : 1; doll.start(from, { v: Math.max(q.v, 4), side, n: s.falls++ }); stray.start(side, q.v);
    }
    if (!crash && s.down && away < 8 && away > .05) s.glide.copy(s.at).sub(root.position).applyQuaternion(was.copy(root.quaternion).invert()).setY(0);      // put back in the lane: roll there, do not jump
    s.down = crash; s.at.copy(root.position); s.glide.multiplyScalar(Math.exp(-4.5 * dt)); if (crash) s.glide.set(0, 0, 0);
    if (crash) { doll.step(dt, q.v); stray.step(dt); }
    const upAgain = crash ? 1 - clamp((q.crashed - .12) / .62, 0, 1) : 1; s.limp = crash ? 1 - upAgain * upAgain * (3 - 2 * upAgain) : damp(s.limp, 0, 25, dt); if (s.limp < .003) s.limp = 0;
    s.rise = crash && q.crashed > .34 ? 1 : damp(s.rise, 0, 4.6, dt);
    s.yaw = damp(s.yaw, -q.slideDir * q.slide * 1.22 - q.steer * .10, 14, dt);
    s.roll = damp(s.roll, crash ? 0 : clamp(q.lean, -1, 1) * lerp(.52, .34, q.slide) + clamp(s.glide.x, -2, 2) * .10, crash ? 30 : 10, dt);
    s.bob += dt * (3 + q.v * .9);

    let P = blend(blend(blend(POSES.ride, POSES.push, q.push), POSES.brake, q.brake), POSES.tuck, q.tuck);
    P = blend(P, q.slideDir < 0 ? POSES.heel : POSES.toe, clamp(q.slide * 1.1, 0, 1));
    if (s.air > .01) P = blend(P, POSES.air, tuck); if (busy) P = blend(P, kind === 3 ? POSES.grab : kind === 4 ? POSES.ball : POSES.air, busy);
    if (s.rise > .01) P = blend(P, POSES.rise, s.rise * s.rise * (3 - 2 * s.rise));
    const kicker = q.kickSide > 0 ? 1 : 0, jolt = (q.jolt ?? 0) * (q.joltSide ?? 1);
    const swing = weapon.step(q, dt), up = swing.up, daze = clamp(q.open ?? 0, 0, 1) * (crash ? 0 : 1);
    if (q.show !== undefined) s.act = showAt(look.who ?? 'riko', q.show, q.still); s.show = damp(s.show, q.show !== undefined ? 1 : 0, q.show !== undefined ? 60 : 9, dt); if (s.show < .01) s.act = null;
    const act = s.act, on = act ? s.show : 0, hold = act && ['', '2'].map(n => { was.setFromAxisAngle(near, act.w * Math.PI * 2); return { a: seen(act['a' + n]).normalize(), dir: seen(act['a' + n]).normalize().applyQuaternion(was), edge: seen(act['e' + n]).applyQuaternion(was) }; });
    P = blend(P, blend(kicker ? POSES.castR : POSES.castL, POSES.castAhead, clamp((Math.abs(q.kickAim ?? 0) - 1) / 2, 0, .6)), up);
    if (up > 0) P = { ...P, chest: P.chest - q.kickSide * up * (.45 - .55 * swing.p), t: [P.t[0] - q.kickSide * up * .10 * swing.p, P.t[1], P.t[2]], p: swing.form === 3 && !swing.hit ? [P.p[0], P.p[1] - .20 * up, P.p[2]] : P.p };   // wind up, then turn into it
    if (act) P = blend(P, { p: seen(act.p).toArray(), t: seen(act.b).toArray(), hip: FACING + act.hip, chest: FACING + act.chest, L: seen(act.L).toArray(), R: seen(act.R).toArray() }, on);
    const breath = on * Math.sin(t * 2.1) * .006, buzz = breath + (1 - on) * Math.sin(s.bob) * .004 + (1 - on) * Math.sin(s.bob * 2.3) * .003;
    const crouch = -.09 * Math.abs(q.lean) * (1 - q.slide);
    const pushing = q.push * (1 - s.rise); if (q.push > .02) s.step = (s.step + dt * lerp(.95, 1.45, clamp(q.v / 7, 0, 1))) % 1; else s.step = .02; const leg = stride(s.step), drive = leg.drive * pushing, swingArm = leg.swing * pushing;
    const free = (1 - on) * (1 - s.rise * .6), slow = free * (1 - .7 * q.tuck), shift = Math.sin(t * .83) * .6 + Math.sin(t * .37 + 2) * .4;      // nobody stands perfectly still

    // board: yaws in a slide, tilts into the turn
    const tilt = clamp(q.lean, -1, 1) * .16 * (1 - q.slide) + q.slide * q.slideDir * .05;
    board.rotation.set(0, s.yaw, tilt, 'YXZ'); board.position.set(0, 0, 0); board.rotation.z += Math.sin(t * 17) * .006 * clamp(q.v / 20, 0, 1) * (1 - on) * (1 - s.air);
    board.rotation.x = -.42 * s.nose * s.air + clamp(-vh / 9, -.1, .16) * s.air; if (kind === 3) { board.rotation.z += .38 * busy; board.rotation.y += .30 * busy; }
    const onDeck = v => { v.applyEuler(board.rotation); v.y += s.hop; return v; };

    const pelvis = V(...P.p); pelvis.y += buzz + crouch - .075 * drive; pelvis.x -= q.lean * .16 * (1 - q.slide) - .03 * drive; pelvis.z += .07 * drive - .03 * swingArm; pelvis.x += shift * .014 * slow; pelvis.z += Math.sin(t * .61) * .016 * slow;
    if (on > .5 || dt > .09) hipS.set(pelvis.toArray()); else { const x = hipS.step(pelvis.toArray(), dt, [0, 0, -s.acc * 2.3]); pelvis.set(clamp(x[0], pelvis.x - .16, pelvis.x + .16), clamp(x[1], pelvis.y - .20, Math.min(.90, pelvis.y + .035)), clamp(x[2], pelvis.z - .13, pelvis.z + .13)); }
    const torso = V(...P.t); torso.x -= q.lean * .22 + jolt * .22 - shift * .02 * slow; torso.z += .16 * drive; torso.x += Math.sin(t * 11) * .34 * daze; torso.z -= (.22 + Math.cos(t * 8.3) * .20) * daze; torso.normalize();   // a kick folds you away from it
    if (on > .5 || dt > .09) torsoS.set(torso.toArray()); else torso.fromArray(torsoS.step(torso.toArray(), dt, [0, 0, -s.acc * 1.5])).normalize();
    // turning: the eyes go first, then the shoulders, then the hips
    let hipYaw = P.hip - q.steer * .10 * slow + swingArm * .10, chestYaw = P.chest - q.steer * .26 * slow - swingArm * .30 + Math.sin(t * .5) * .05 * slow;
    if (on > .5 || up > .5 || dt > .09) { yawS.set([hipYaw, chestYaw]); } else [hipYaw, chestYaw] = yawS.step([hipYaw, chestYaw], dt);
    const hipQ = basis(Y.clone().lerp(torso, .45), hipYaw), chestQ = basis(torso, chestYaw);
    const foe = q.foe, close = foe && !foe.crashed && !q.finished ? clamp(1.6 - Math.hypot(foe.s - q.s, foe.d - q.d) / 3.2, 0, 1) * (1 - q.tuck * .6) : 0, glance = close ? clamp(Math.atan2(q.d - foe.d, foe.s - q.s + .4), -1.35, 1.35) : 0;      // keep an eye on whoever you are fighting
    let look1 = lerp(-q.lean * .35 - q.steer * .42 - q.slide * q.slideDir * .12 + Math.sin(t * .41) * .07 * slow, glance, close * free), nod = -s.acc * .010 * free; [look1, nod] = on > .5 || dt > .09 ? (headS.set([look1, nod]), [look1, nod]) : headS.step([look1, nod], dt);
    const headUp = Y.clone().lerp(torso, .22).addScaledVector(facing(look1), clamp(nod, -.3, .3)), headQ = basis(headUp, lerp(look1, FACING + (act?.face ?? 0), on));

    bones.hips.position.copy(pelvis);
    put('hips', hipQ); put('spine', hipQ.clone().slerp(chestQ, .5)); put('chest', chestQ);
    put('neck', chestQ.clone().slerp(headQ, .5)); put('head', headQ);

    const at = (name, from, q0, p0) => p0.clone().add(rest[name].p.clone().sub(rest[from].p).applyQuaternion(q0));
    const spineP = at('spine', 'hips', cur.hips, pelvis), chestP = at('chest', 'spine', cur.spine, spineP);

    const carried = [];
    SIDES.forEach((k, i) => {
      const front = i === 0;
      const foot = onDeck(V(front ? .012 : .02, DECK, front ? .255 : -.27));
      let footYaw = s.yaw + (front ? -.95 : -1.42), lift = 0;
      if (front && pushing > .02) footYaw = lerp(footYaw, -.38, pushing);
      if (!front && pushing > .02) { foot.lerp(V(-.21 - .03 * drive, leg.y, leg.z), Math.min(1, pushing * 1.15)); footYaw = lerp(footYaw, -.10, pushing); lift = leg.toe * .95 * pushing; }      // the back foot kicks the road away
      if (kind === 1) foot.add(axis.set(front ? .04 : -.02, .20, front ? .03 : -.03).multiplyScalar(busy));                       // feet clear of the board while it turns
      if (!front && q.brake > .02) { foot.lerp(V(-.26, .015, .02), q.brake); footYaw = lerp(footYaw, -.05, q.brake); }
      const footQ = Q().setFromEuler(new THREE.Euler(lift, footYaw, 0, 'YXZ'));
      const ankle = foot.clone().add(V(0, rest['foot' + k].p.y, 0).applyQuaternion(footQ));
      const hip = at('thigh' + k, 'hips', cur.hips, pelvis);
      const pole = facing(lerp(P.hip, footYaw, .6)).multiplyScalar(1).add(facing(0).multiplyScalar(front ? .28 : -.05)).add(V(0, .45, 0));
      const knee = joint(hip, ankle, len.thigh, len.shin, pole);
      put('thigh' + k, aim(seg('thigh' + k, 'shin' + k), knee.clone().sub(hip), cur.hips));
      put('shin' + k, aim(seg('shin' + k, 'foot' + k), ankle.clone().sub(knee), cur['thigh' + k]));
      put('foot' + k, footQ);

      const hand = V(...P[k]); hand.y += buzz * 2 + crouch; hand.x -= q.lean * .20 * (1 - q.slide) + jolt * .10; hand.y += Math.abs(jolt) * .10;
      const inside = clamp(front ? -q.lean : q.lean, -1, 1) * (1 - q.slide) * (1 - q.tuck) * free; hand.y -= inside * .13; hand.x += (front ? 1 : -1) * Math.max(0, -inside) * .10;                // one arm down into the turn, the other out for balance
      hand.z += (front ? 1 : -.6) * swingArm * .24; hand.y += Math.abs(swingArm) * .04;
      const low = s.rise * s.rise, ground = low > .02 && axis.copy(hand).clone(), grab = kind === 3 && front && hand.clone(); if (!act) weapon.wrist(i, q, hand); if (ground) hand.lerp(ground, low * (1 - up)); if (grab) hand.lerp(grab, busy);
      if (daze) hand.add(V((i ? -.16 : .16) * daze + Math.sin(t * 13 + i * 2) * .14 * daze, (.30 + Math.cos(t * 12 + i * 3) * .22) * daze, .12 * daze));   // thrown off balance: arms out, rowing
      const tight = Math.max(on, clamp(up * 2.5, 0, 1)), loosely = tight > .98 || dt > .09 ? (handS[i].set(hand.toArray()), null) : handS[i].step(hand.toArray(), dt, [0, 0, -s.acc * 3.2]);
      if (loosely) hand.lerp(axis.set(loosely[0], Math.max(.06, loosely[1]), loosely[2]), 1 - tight);                              // arms swing after the body; a blow is always exact
      const sh = at('upperarm' + k, 'chest', cur.chest, chestP), outward = V(front ? 1 : -1, 0, 0).applyQuaternion(cur.chest);
      const elbow = joint(sh, hand, len.upper, len.fore, outward.multiplyScalar(lerp(.6, 1, q.tuck)).add(V(0, lerp(-.7, .55, q.tuck), 0)).addScaledVector(facing(P.chest), -.35));
      put('upperarm' + k, aim(seg('upperarm' + k, 'forearm' + k), elbow.clone().sub(sh), cur.chest));
      put('forearm' + k, aim(seg('forearm' + k, 'hand' + k), hand.clone().sub(elbow), cur['upperarm' + k]));
      const n = weapon.two ? 1 - i : i === 1 ? 0 : -1, both = i === 0 && !weapon.two;       // n: which weapon is in this hand
      if (n < 0 && !(both && up > .3 && !act)) { put('hand' + k, cur['forearm' + k].clone()); return; }
      const dir = weapon.aim(Math.max(n, 0), q, hand, V(0, 0, 0)); const plain = dir.clone(); if (act) { const h = hold[Math.max(n, 0)]; plain.lerp(h.a, on).normalize(); dir.lerp(h.dir, on).normalize(); weapon.edge(h.edge, on); }
      const held = aim(thumb, plain, cur['forearm' + k]), bend = held.angleTo(cur['forearm' + k]);
      put('hand' + k, cur['forearm' + k].clone().slerp(held, Math.min(1, 1.25 / Math.max(bend, .01))));                    // a wrist only bends so far
      if (n >= 0) carried.push([n, i, k, hand, dir]);
    });

    if (s.limp > 0) {                          // falling and getting up: between what the road did to them and how they want to stand
      dollPose(); const w = s.limp, wish = {}; for (const n of CORE) wish[n] = cur[n].clone(); bones.hips.position.lerp(P3('hips'), w);
      for (const n of CORE) if (bones[n]) put(n, wish[n].slerp(limp[n], w));
    }
    for (const [n, i, k, hand, dir] of carried) {
      if (s.limp > 0) {                        // still in their hand, dragged along
        const chain = ['hips', 'spine', 'chest', 'upperarm' + k, 'forearm' + k, 'hand' + k], p0 = bones.hips.position.clone(); for (let j = 1; j < chain.length; j++) p0.copy(at(chain[j], chain[j - 1], cur[chain[j - 1]], p0));
        hand.copy(p0); axis.copy(seg('forearm' + k, 'hand' + k)).applyQuaternion(cur['forearm' + k]).normalize(); axis.y *= .3; dir.lerp(axis, s.limp * .9).normalize(); const low = (.05 - hand.y) / weapon.use.long; if (dir.y < low) { dir.y = Math.min(.9, low); dir.normalize(); }
      }
      weapon.put(n, hand.clone().add(palm[i].clone().applyQuaternion(cur['hand' + k])).add(V(0, act?.up ?? 0, 0)), dir, q);
    }

    if (act) weapon.ribbon(act.rib * on, dt); else weapon.trail(q);
    const wind = clamp(q.v / 13, 0, 1);        // scarves, ribbons and long hair: hang when slow, stream when fast
    chains.forEach(([c, side], n) => {
      const aimed = V(side * .35 * (1 - wind * .5), lerp(-1, c === 'scarf' ? -.04 : c === 'mane' ? -.75 : -.35, wind), lerp(c === 'mane' ? -.12 : -.32, -1, wind)), loose = c === 'mane' ? .45 : 1; if (s.limp > .3) aimed.set(side * .2, -.55, -.8);
      for (let i = 1; i <= 3; i++) {
        const u = t + n * .37, dir = aimed.clone().add(V((Math.sin(u * 7.5 - i * 1.2) * .09 * wind + Math.sin(u * 1.9 - i * .6) * .05) * i * loose - q.lean * .25, Math.sin(u * 9.7 - i * 1.5) * .08 * i * wind * loose, 0));
        put(c + i, aim(seg(c + '1', c + '3'), dir, Q()));
      }
    });

    // whole rider leans about the wheels; a crash lays them on the road and lets the board go
    body.rotation.set(0, 0, s.roll * .55); board.position.set(0, 0, 0); body.position.set(0, 0, 0);
    if (act) {                                 // rolling in, jumping, turning about; the board can flip on its own
      const roll = act.flip * Math.PI * 2, about = act.spin * Math.PI * 2; body.rotation.y += about; body.position.set(0, act.hop, -act.back); board.position.set(.08 * Math.sin(roll), act.hop * .96 + .08 * (1 - Math.cos(roll)), -act.back); board.rotation.y += about; board.rotation.z += roll;
    }
    if (swing.form >= 2 && swing.hit && !act && !crash) {   // the end of a combo carries you round, or off the ground
      const all = swing.form === 3, [turns, high, secs = .55] = all ? WHIRL : FINISHER[who.weapon], k = clamp(swing.since / secs, 0, 1), about = -q.kickSide * turns * Math.PI * 2 * (all ? 1 - (1 - k) ** 1.4 : 1 - (1 - k) ** 2), hop = Math.sin(k * Math.PI) * high;
      body.rotation.y += about; body.position.y += hop; board.rotation.y += about; board.position.y += hop * .97;
    }
    if (kind === 1) { const roll = turned * Math.PI * 2; board.rotation.z += roll; board.position.x += .08 * Math.sin(roll); board.position.y += .08 * (1 - Math.cos(roll)); }
    whole.rotation.set(0, 0, 0); whole.position.set(0, 0, 0);
    if (kind === 2) whole.rotation.y = -Math.sign(stunt) * turned * Math.PI * 2;
    if (kind === 4) { const a = -turned * Math.PI * 2, high = .62; whole.rotation.x = a; whole.position.set(0, high * (1 - Math.cos(a)), -high * Math.sin(a)); }      // round the middle of the body, not the wheels
    body.position.add(s.glide); board.position.add(s.glide); board.position.y += s.hop;
    if (s.limp > 0) {                          // the board got away; it is back under them as they stand up
      const w = s.limp; body.rotation.z *= 1 - w; board.position.lerp(axis.set(...stray.at), w); const near0 = a => Math.atan2(Math.sin(a), Math.cos(a)); board.rotation.set(near0(stray.turn[0]) * w, lerp(board.rotation.y, near0(stray.turn[1]), w), lerp(board.rotation.z, near0(stray.turn[2]), w));
      board.position.y += .11 * w * Math.max(0, -Math.cos(board.rotation.x) * Math.cos(board.rotation.z));                      // lying on its deck, wheels up
    }
  }
  const fine = []; root.traverse(o => { if (/_(bits|kit)/.test(o.name) || /_(bits|kit)/.test(o.parent?.name)) fine.push(o); });   // what is too small to see from afar
  return { root, body, board, update, tip: out => weapon.items[0].localToWorld(out.set(0, weapon.use.long, 0)), bones, ghost, paint, fine, who: look.who ?? 'riko' };
}
