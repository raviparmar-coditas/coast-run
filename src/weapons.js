// What each rider fights with, and how they hold and swing it. Only for the eye: who gets hit is decided in fight.js.
//
// Every weapon stands on the origin where the hand holds it: +Y runs along it to the tip, +Z is where the edge looks.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp } from './track.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- shapes
const stuff = {
  steel: () => new THREE.MeshStandardMaterial({ color: 0xdfe5ee, metalness: .85, roughness: .22 }), dark: () => new THREE.MeshStandardMaterial({ color: 0x15161c, metalness: .25, roughness: .5 }),
  gold: () => new THREE.MeshStandardMaterial({ color: 0xe0a83a, metalness: .85, roughness: .3 }), wood: () => new THREE.MeshStandardMaterial({ color: 0x3a1d14, roughness: .55 }), ash: () => new THREE.MeshStandardMaterial({ color: 0xd9a05c, roughness: .42 }), white: () => new THREE.MeshStandardMaterial({ color: 0xe9ecf2, metalness: .3, roughness: .4 }),
  blue: () => new THREE.MeshStandardMaterial({ color: 0x1c3fb8, roughness: .3, metalness: .2 }), kit: () => new THREE.MeshStandardMaterial({ roughness: .5, metalness: .15 }), light: hex => new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1.7, roughness: .4 }),
};
const plain = g => { const o = g.index ? g.toNonIndexed() : g; o.deleteAttribute('uv'); return o; };
const tube = (r0, r1, y0, y1, n = 12) => plain(new THREE.CylinderGeometry(r1, r0, y1 - y0, n).translate(0, (y0 + y1) / 2, 0));
const knob = (r, y, flat = 1) => plain(new THREE.SphereGeometry(r, 12, 8).scale(1, flat, 1).translate(0, y, 0));
const slab = (w, h, d, y, z = 0, cut = .016) => {           // a block with its long edges cut off
  const s = new THREE.Shape(), a = w / 2, b = h / 2; s.moveTo(-a + cut, -b); s.lineTo(a - cut, -b); s.lineTo(a, -b + cut); s.lineTo(a, b - cut); s.lineTo(a - cut, b); s.lineTo(-a + cut, b); s.lineTo(-a, b - cut); s.lineTo(-a, -b + cut); s.closePath();
  return plain(new THREE.ExtrudeGeometry(s, { depth: d - .02, bevelSize: .01, bevelThickness: .01, bevelSegments: 1 }).translate(0, y, z - d / 2 + .01));
};
// A blade along a curve in the YZ plane. spine(t): [y, z] of its back. wide(t): from back to edge. side: which way the edge lies.
function blade(spine, wide, thick, n = 18) {
  const P = [], at = (t, k) => { const a = spine(Math.max(0, t - .01)), b = spine(Math.min(1, t + .01)), dy = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dy, dz), [y, z] = spine(t), w = wide(t); return V([0, thick / 2, 0, -thick / 2][k], y - dz / l * w * [0, .38, 1, .38][k], z + dy / l * w * [0, .38, 1, .38][k]); };
  const quad = (a, b, c, d) => P.push(a, b, c, a, c, d);
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) quad(at(i / n, k), at(i / n, (k + 1) % 4), at((i + 1) / n, (k + 1) % 4), at((i + 1) / n, k));
  const g = new THREE.BufferGeometry().setFromPoints(P); g.computeVertexNormals(); return g;
}
const strip = (line, r, n = 18) => plain(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: n }, (_, i) => V(0, ...line(i / (n - 1))))), n, r, 5));
const taper = (w, from) => t => w * (t < from ? 1 : Math.sqrt(Math.max(.0004, 1 - ((t - from) / (1 - from)) ** 2)));

function sword(long, grip, w, curve, bound) {
  const spine = t => [.035 + t * long, -curve * t * t - w * .45];
  return { steel: [blade(spine, taper(w, .84), .017), tube(.021, .021, .014, .036)], dark: [tube(.0155, .0150, -grip, .015)], kit: Array.from({ length: Math.round(grip / .032) }, (_, i) => tube(.0172, .0172, -.024 - i * .032, -.010 - i * .032, 8)), gold: [plain(new THREE.CylinderGeometry(bound, bound, .010, 20).translate(0, .012, 0)), knob(.019, -grip, .8)] };
}
const SCYTHE = t => [1.12 - .10 * t - .34 * t * t, -.03 + .74 * Math.sin(t * 1.35)], REAP = t => .115 * Math.sqrt(1 - t * .985) * (.55 + .45 * Math.min(1, t * 6));
const MODELS = {
  staff: () => ({ blue: [tube(.022, .022, -.62, 1.02)], kit: [tube(.0245, .0245, -.56, -.44), tube(.0245, .0245, .64, .84)], gold: [tube(.027, .027, -.72, -.60), tube(.027, .027, 1.00, 1.12), knob(.030, -.73, .7), knob(.030, 1.13, .7), tube(.0235, .0235, -.40, -.385), tube(.0235, .0235, .60, .615)], dark: [tube(.0225, .0225, -.16, .16)] }),
  bat: () => ({ ash: [plain(new THREE.LatheGeometry([[0, -.115], [.029, -.112], [.031, -.100], [.020, -.088], [.0165, -.06], [.0165, .10], [.021, .24], [.032, .42], [.041, .56], [.043, .70], [.040, .755], [.026, .785], [0, .792]].map(p => new THREE.Vector2(...p)), 20))], kit: [tube(.0195, .0195, -.080, .115), tube(.0345, .0385, .43, .50), tube(.0455, .0455, .66, .685)], dark: [tube(.0210, .0210, .115, .130), tube(.0402, .0410, .515, .530)] }),
  blade: () => sword(.64, .16, .056, .045, .036),
  katana: () => sword(.94, .26, .052, .10, .046),
  hammer: () => ({ dark: [tube(.021, .021, -.34, .66), tube(.036, .036, .60, .68), slab(.155, .150, .20, .74)], white: [slab(.180, .175, .10, .74, .135), slab(.180, .175, .10, .74, -.135), knob(.030, -.35)], kit: [slab(.192, .187, .032, .74, .135, .02), slab(.192, .187, .032, .74, -.135, .02), tube(.0245, .0245, -.26, -.04)], glow: [slab(.160, .050, .205, .74), slab(.050, .156, .205, .74), slab(.110, .105, .012, .74, .190), slab(.110, .105, .012, .74, -.190), tube(.024, .024, .30, .32), tube(.024, .024, .38, .40), tube(.024, .024, .46, .48)] }),
  scythe: () => ({ wood: [strip(t => [-.42 + 1.56 * t, -.05 * Math.sin(t * 6.28)], .0185, 22)], steel: [blade(SCYTHE, REAP, .020, 22), tube(.030, .026, 1.02, 1.17)], kit: [tube(.0235, .0235, -.10, .08), tube(.0265, .0265, .93, 1.02)], glow: [strip(t => { const [y, z] = SCYTHE(t), a = SCYTHE(Math.max(0, t - .01)), b = SCYTHE(Math.min(1, t + .01)), l = Math.hypot(b[0] - a[0], b[1] - a[1]), w = REAP(t) + .002; return [y - (b[1] - a[1]) / l * w, z + (b[0] - a[0]) / l * w]; }, .0055, 26)], gold: [knob(.028, -.43)] }),
};
const LIGHT = { hammer: 0x35e0ff, scythe: 0x46ff8a }, cache = {};
function model(kind) {                         // the shapes are shared, the materials belong to one rider
  cache[kind] ??= Object.entries(MODELS[kind]()).map(([name, list]) => [name, mergeGeometries(list)]);
  const g = new THREE.Group(); for (const [name, geo] of cache[kind]) { const m = name === 'glow' ? stuff.light(LIGHT[kind]) : stuff[name](); m.name = name === 'kit' ? 'weaponkit' : 'weapon' + name; const o = new THREE.Mesh(geo, m); o.name = 'weapon'; o.castShadow = true; g.add(o); }
  return g;
}

// ---------------------------------------------------------------- how it is used
// long: from the hand to the tip. carry: the way it points while riding, edge: where its edge looks then. hand: where the right hand rides.
// slide: how far it slips through the hand for a swing. gap: how far below the right hand the left one takes hold. chop: from above, not round the side.
const USE = {
  staff: { long: 1.13, carry: [-.42, .58, -.70], edge: [0, 0, 1], hand: [-.34, .98, -.40], slide: .30, back: -.38, gap: .42 },
  hammer: { long: .84, carry: [-.30, .62, -.72], edge: [-.7, .1, .3], hand: [-.32, 1.10, -.26], gap: .24, chop: true },
  scythe: { long: 1.16, carry: [-.30, .86, -.42], edge: [-1, .1, -.2], hand: [-.36, 1.00, -.36], gap: .28 },
  bat: { long: .79, carry: [-.34, .66, -.66], edge: [0, 0, 1], hand: [-.32, 1.08, -.30], gap: .085 },
  katana: { long: .98, carry: [-.52, -.10, -.85], edge: [-.2, -1, 0], hand: [-.34, .98, -.44], gap: .13 },
  blade: { long: .68, carry: [-.50, .10, -.86], edge: [-.2, -1, 0], hand: [-.36, .98, -.40], other: [.62, .10, -.78] },
};
// The swing in four steps, for a rider at your right: [out to them, up, forwards]. 0 drawn back, 1 the hit, 2 swung through.
const ROUND = { hand: [[-.02, 1.40, -.18], [.40, 1.20, .12], [.26, .98, .40]], aim: [[.10, .84, -.54], [.95, .16, .20], [.52, -.50, .70]] };
const ABOVE = { hand: [[.02, 1.52, -.06], [.38, 1.22, .12], [.34, .94, .30]], aim: [[-.35, .72, -.60], [.96, .22, .16], [.76, -.52, .40]] };
// The second hit of a combo comes back the way the first one went; the third is the rider's own finisher.
const BACK = { hand: [[.12, .96, .42], [.42, 1.16, .10], [.14, 1.46, -.16]], aim: [[.35, -.35, .87], [.97, .12, .10], [.30, .80, -.55]] };
const FINISH = {
  bat: { hand: [[.04, .86, -.24], [.42, 1.14, .14], [.18, 1.64, .20]], aim: [[.25, -.45, -.85], [.97, .08, .22], [.30, .92, -.25]] },             // up from the ground
  staff: { hand: [[.02, 1.64, 0], [.36, 1.22, .14], [.36, .88, .26]], aim: [[-.50, .86, -.10], [.95, .28, .12], [.86, -.42, .28]] },               // down from the sky
  blade: { hand: [[-.10, 1.48, -.10], [.42, 1.18, .16], [.10, .92, .46]], aim: [[-.30, .80, -.50], [.95, .14, .28], [-.40, -.30, .86]] },          // both at once
  hammer: { hand: [[-.04, 1.70, -.06], [.38, 1.22, .12], [.40, .80, .26]], aim: [[-.45, .60, -.66], [.96, .20, .18], [.80, -.55, .22]] },
  scythe: { hand: [[-.10, 1.10, -.36], [.40, 1.06, .10], [.12, 1.10, .46]], aim: [[-.15, .25, -.96], [.98, .02, .18], [-.10, .12, .99]] },         // round and round
  katana: { hand: [[-.22, 1.02, -.20], [.44, 1.20, .16], [.28, 1.58, .10]], aim: [[-.55, -.10, -.83], [.97, .18, .15], [.55, .80, -.20]] },        // drawn, and already over
};
// The super attack: held straight out while the rider goes round.
const SWEEP = { hand: [[-.10, 1.10, -.34], [.44, 1.12, .06], [.44, 1.10, .04]], aim: [[-.20, .10, -.97], [.99, .02, .08], [.99, .04, -.06]] };
const along = (list, p, out) => { const i = p < 1 ? 0 : 1, t = clamp(p - i, 0, 1); return out.set(...[0, 1, 2].map(k => lerp(list[i][k], list[i + 1][k], t))); };

// who: the rider's data. lit: how strongly the arc of a swing shines.
export function arm(kind, parent, colour, hue) {
  const use = USE[kind], two = !!use.other, items = [model(kind), ...(two ? [model(kind)] : [])]; for (const o of items) parent.add(o);
  for (const o of items) o.traverse(m => { if (m.material?.name === 'weaponkit') m.material.color.set(colour); });
  const C = 18, pos = new Float32Array(C * 2 * 3), tint = new Float32Array(C * 2 * 3), geo = new THREE.BufferGeometry(), idx = [];   // the arc a swing leaves in the air
  for (let i = 0; i < C - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('color', new THREE.BufferAttribute(tint, 3).setUsage(THREE.DynamicDrawUsage)); geo.setIndex(idx);
  const arc = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); arc.frustumCulled = false; arc.visible = false; arc.name = 'arc'; arc.renderOrder = 3; parent.add(arc);

  const past = [], s = { p: 0, up: 0, hit: false, since: 9, was: 0, form: 0 }, h = V(), a = V(), b = V(), e = V(), off = V(), m4 = new THREE.Matrix4(), x = V(), turn = V(0, 1, 0), first = use.chop ? ABOVE : ROUND; let path = first;
  // where the hand is and where the weapon points at moment p of a swing to side w, turned by yaw towards someone further ahead
  const handAt = (p, w, yaw, out) => { along(path.hand, p, out); out.x *= -w; return out; };
  const aimAt = (p, w, yaw, out) => { along(path.aim, p, out).normalize(); out.x *= -w; return out.applyAxisAngle(turn, w * yaw * (p < 1 ? p : 1)); };
  const yawOf = q => { const k = q.kickAim ?? 0; return Math.abs(k) < .5 ? 0 : Math.atan2(clamp(k, -1.6, 2.4), 1.5) * .8; };
  return {
    use, items, arc, two,
    // call first: moves the swing on. up: how far the rider has left the riding pose for it
    step(q, dt) {
      const load = Math.max(q.load ?? 0, q.kick ?? 0), sw = q.swing ?? 0, anew = sw > 0 && (!s.was || sw < s.was - .1); s.was = sw; s.since += dt; s.up = Math.max(load, s.up - dt * 4.5);
      if (anew || s.up < .02) { s.p = 0; s.hit = false; s.form = q.form ?? 0; path = [first, BACK, FINISH[kind], SWEEP][s.form] ?? first; }       // between the hits of a combo the weapon does not go back to rest
      if ((q.kick ?? 0) > .08 && !s.hit) { s.hit = true; s.since = 0; }
      if (s.hit) s.p = Math.min(2, s.p + dt * (s.p < 1 ? 17 : s.form >= 2 ? 5 : 6.5));
      return s;
    },
    // the wrist of hand i (0 left, 1 right). from: where the riding pose has it
    wrist(i, q, from) {
      const w = q.kickSide > 0 ? 1 : -1, yaw = yawOf(q), up = s.up;
      if (i === 1 || two) {
        const rest = i === 1 ? h.set(...use.hand).lerp(from, Math.max(q.tuck, q.slide, q.push, q.brake)) : h.copy(from);
        const lag = two && i === (w > 0 ? 0 : 1) ? s.form === 2 ? .12 : .45 : 0; handAt(clamp(s.p - lag, 0, 2), w, yaw, a); if (lag) { a.y -= .10; a.z -= .06; a.x *= .55; }
        return from.copy(rest).lerp(a, up);
      }
      handAt(s.p, w, yaw, a); aimAt(s.p, w, yaw, b); return from.lerp(a.addScaledVector(b, -use.gap), up);
    },
    // the way weapon i points, and the way its edge looks
    aim(i, q, hand, out) {
      const w = q.kickSide > 0 ? 1 : -1, yaw = yawOf(q), lag = i === 1 ? .0 : 0, right = !two || i === 0, up = s.up;
      out.set(...(right ? use.carry : use.other)); if (q.tuck > 0) out.lerp(h.set(right ? -.16 : .16, .30, -.94), q.tuck * .8); if (q.slide > 0) out.lerp(h.set(right ? -.45 : .45, .55, -.70), q.slide); out.normalize();
      const late = two && (right ? w < 0 : w > 0) ? s.form === 2 ? .12 : .45 : 0; aimAt(clamp(s.p - late - lag, 0, 2), w, yaw, a); out.lerp(a, up).normalize();
      const low = (.20 - hand.y) / use.long; if (out.y < low) { out.y = low; out.normalize(); }                                 // never through the road
      aimAt(clamp(s.p + .06, 0, 2), w, yaw, b).sub(aimAt(clamp(s.p - .06, 0, 2), w, yaw, h)); e.set(...use.edge); if (!right) e.x *= -1; if (b.lengthSq() > 1e-6) e.normalize().lerp(b.normalize(), up);
      return out;
    },
    put(i, grip, dir, q) {                      // after aim(), which leaves the edge in e
      const o = items[i]; x.crossVectors(dir, e); if (x.lengthSq() < 1e-4) x.set(1, 0, 0); x.normalize(); e.crossVectors(x, dir);
      o.quaternion.setFromRotationMatrix(m4.makeBasis(x, dir, e)); o.position.copy(grip); if (use.slide) o.position.addScaledVector(dir, use.slide * (1 - s.up));
      if (!two || i === (q.kickSide > 0 ? 0 : 1)) off.copy(o.position).sub(handAt(s.p, q.kickSide > 0 ? 1 : -1, 0, h));   // the arc starts from where the weapon really is
    },
    edge(v, k) { e.normalize().lerp(b.copy(v).normalize(), k); },
    // light behind a weapon that is swung freely: remembers where it has been
    ribbon(lit, dt) {
      const o = items[0]; past.unshift({ p: o.position.clone(), d: V(0, 1, 0).applyQuaternion(o.quaternion), age: 0, lit }); for (const x of past) x.age += dt; while (past.length > C || past.at(-1).age > .16) past.pop();
      arc.visible = past.length > 2 && past.some(x => x.lit > .02); if (!arc.visible) return;
      for (let i = 0; i < C; i++) {
        const x = past[Math.min(i, past.length - 1)], f = x.lit * Math.max(0, 1 - x.age / .16) ** 1.5;
        for (let k = 0; k < 2; k++) { const at = i * 2 + k, far = k ? use.long * .99 : use.slide ? use.long * .12 : use.long * .5; pos.set([x.p.x + x.d.x * far, x.p.y + x.d.y * far, x.p.z + x.d.z * far], at * 3); tint.set(hue.map(c => c * f * (k ? .55 : use.slide ? .35 : .04)), at * 3); }
      }
      geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true;
    },
    trail(q) {
      const round = s.form === 3, lit = s.hit ? round ? clamp((.78 - s.since) * 6, 0, 1) * 1.7 : clamp(1.35 - s.since * (s.form === 2 ? 3 : 5.2), 0, 1) * (s.form === 2 ? 2.2 : 1) : 0; arc.visible = lit > .01 && s.p > .05; if (!arc.visible) return;
      const w = q.kickSide > 0 ? 1 : -1, yaw = yawOf(q);
      for (let i = 0; i < C; i++) {
        const t = i / (C - 1), p = Math.max(0, s.p - (1 - t) * 1.15), glow = t * t * lit; handAt(p, w, yaw, h); aimAt(round ? s.p : p, w, round ? 0 : yaw, a); if (round) handAt(s.p, w, 0, h);
        const behind = round ? (1 - t) * w * Math.min(2.6, s.since * 14) : 0;                       // the rider turns, so the arc is what lies behind the weapon
        for (let k = 0; k < 2; k++) { b.copy(h).add(off).addScaledVector(a, use.long * (k ? .99 : .52 + .3 * (1 - t))); if (behind) b.applyAxisAngle(turn, behind); pos.set([b.x, b.y, b.z], (i * 2 + k) * 3); const f = glow * (k ? .62 : .04); tint.set([hue[0] * f, hue[1] * f, hue[2] * f], (i * 2 + k) * 3); }
      }
      geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true;
    },
  };
}
