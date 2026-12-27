// What the newer seaside roads have and Coast has not: shallows and surf, palms, flowers, sheep, gulls, and rocks out in the sea.
import * as THREE from 'three';
import { paint } from './paint.js';
import { mulberry, noise, smooth } from './track.js';

const geometry = (pos, idx, extra = {}) => {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (idx) g.setIndex(idx); g.computeVertexNormals();
  for (const [name, [size, list]] of Object.entries(extra)) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size)); return g;
};

// ---------------------------------------------------------------- shallows and surf
const LOW = -9, HIGH = 5;                              // the heights the map can hold
// A map of the sea bed seen from above, drawn once: how high the land is at every point beside the road.
export function seaBed(renderer, land, size) {
  if (paint.gpu) return paint.gpu.seaBed(renderer, land, size);
  const box = new THREE.Box3(); for (const m of land) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); }
  const area = new THREE.Vector4(box.min.x, box.min.z, box.max.x - box.min.x, box.max.z - box.min.z), target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true });
  const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { area: { value: area } },
    vertexShader: 'uniform vec4 area; varying float h; void main(){ h = position.y; vec2 p = (position.xz - area.xy) / area.zw; gl_Position = vec4(p * 2. - 1., -clamp(position.y / 400., -1., 1.), 1.); }',
    fragmentShader: `varying float h; void main(){ gl_FragColor = vec4(vec3((h - ${LOW.toFixed(1)}) / ${(HIGH - LOW).toFixed(1)}), 1.); }` });
  const scene = new THREE.Scene(), was = renderer.getRenderTarget(), colour = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  for (const m of land) { const o = new THREE.Mesh(m.geometry, mat); o.frustumCulled = false; scene.add(o); }
  renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, new THREE.Camera()); renderer.setRenderTarget(was); renderer.setClearColor(colour, alpha); mat.dispose();
  return { map: target.texture, area, dispose: () => target.dispose() };
}
// Adds them to the sea's shader: paler where it is shallow, lines of foam that roll in, and white tops when the sea is wild.
export function surf(sh, bed, { shallow, foam, caps }) {
  Object.assign(sh.uniforms, { bed: { value: bed.map }, area: { value: bed.area }, shallow: { value: shallow }, foamy: { value: new THREE.Vector2(foam, caps) } });
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D bed; uniform vec4 area; uniform vec3 shallow; uniform vec2 foamy; float white;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec2 at = (vP.xz - area.xy) / area.zw; float known = step(0., at.x) * step(at.x, 1.) * step(0., at.y) * step(at.y, 1.);
      float deep = mix(9., clamp(-(texture2D(bed, at).r * ${(HIGH - LOW).toFixed(1)} + ${LOW.toFixed(1)}), 0., 9.), known), far = length(vP - cameraPosition);
      vec3 lace = texture2D(nz, vP.xz * .045 + time * .006).rgb, fine = texture2D(nz, vP.zx * .19 - time * .011).rgb;
      diffuseColor.rgb = mix(shallow, diffuseColor.rgb, smoothstep(.2, 7.5, deep + (lace.b - .5) * 1.6));
      float roll = pow(.5 + .5 * sin(deep * 2.1 + time * .95 + lace.b * 5.), 6.) * smoothstep(6.5, 1.2, deep) * smoothstep(.36, .58, lace.g);
      float edge = smoothstep(.75, .05, deep - (.5 + .5 * sin(time * .7 + lace.b * 9.)) * .45);
      vec2 along = vec2(vP.x * .8 + vP.z * .6, vP.z * .8 - vP.x * .6);                         // white tops: broken streaks across the wind
      float top = texture2D(nz, along * vec2(.007, .034) + time * vec2(.002, .012)).g * .7 + texture2D(nz, along * vec2(.03, .11) + time * .01).r * .3; top = smoothstep(.605, .70, top) * smoothstep(2600., 300., far);
      white = clamp((max(roll, edge) * foamy.x + top * foamy.y) * (.55 + .75 * fine.r), 0., 1.); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .90, .92), white);`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .95, white);');
}

// ---------------------------------------------------------------- things that grow and live here
function palm(kind) {
  const r = mulberry(kind ? 31 : 17), tall = kind ? 8.6 : 6.8, lean = kind ? 1.9 : -1.2, wood = [], wi = [], wc = [], leaf = [], li = [], luv = [], n = 9, sides = 7;
  const at = t => [lean * t * t, tall * t, .35 * Math.sin(t * 3) * (kind ? 1 : -1)];
  for (let i = 0; i <= n; i++) { const t = i / n, [x, y, z] = at(t), R = .125 + .10 * (1 - t) ** 2 + (i ? 0 : .10), ring = i % 2 ? .80 : 1.05; for (let k = 0; k < sides; k++) { const a = k / sides * 6.283; wood.push(x + Math.cos(a) * R, y - (i ? 0 : .5), z + Math.sin(a) * R); wc.push(ring, ring * .95, ring * .88); } }
  for (let i = 0; i < n; i++) for (let k = 0; k < sides; k++) { const a = i * sides + k, b = i * sides + (k + 1) % sides; wi.push(a, a + sides, b, b, a + sides, b + sides); }
  const [tx, ty, tz] = at(1);
  for (let c = 0; c < 5; c++) { const a = c * 1.4 + r(), base = wood.length / 3, x = tx + Math.cos(a) * .24, y = ty - .22, z = tz + Math.sin(a) * .24, R = .13; for (const [u, v, w] of [[1, 0, 0], [-1, 0, 0], [0, 1.2, 0], [0, -1.2, 0], [0, 0, 1], [0, 0, -1]]) { wood.push(x + u * R, y + v * R, z + w * R); wc.push(.55, .42, .28); } for (const [p, q, s] of [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5]]) wi.push(base + p, base + q, base + s); }
  const FR = 21, SEG = 7;
  for (let f = 0; f < FR; f++) {                       // every frond arches out and hangs, its two halves folded down from the rib
    const a = f * 2.39996 + r() * .3, up = 1.05 - f / FR * 1.25 + (r() - .5) * .15, long = 2.9 + r() * .8, ca = Math.cos(a), sa = Math.sin(a), base = leaf.length / 3; let d = 0, y = 0, e = up;
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG, w = .56 * Math.sin(Math.PI * (.12 + .84 * t)) + .04, X = tx + ca * d, Y = ty + y, Z = tz + sa * d, sag = .55 * w;
      leaf.push(X - sa * w, Y - sag, Z + ca * w, X, Y, Z, X + sa * w, Y - sag, Z - ca * w); luv.push(0, t, .5, t, 1, t); if (i < SEG) { d += Math.cos(e) * long / SEG; y += Math.sin(e) * long / SEG; e -= .30 + .10 * t; }
    }
    for (let i = 0; i < SEG; i++) for (const k of [0, 1]) { const p = base + i * 3 + k, q = p + 3; li.push(p, p + 1, q, q, p + 1, q + 1); }
  }
  const up = []; for (let i = 0; i < leaf.length; i += 3) { const x = leaf[i] - tx, y = leaf[i + 1] - ty + 1.6, z = leaf[i + 2] - tz, l = Math.hypot(x, y, z); up.push(x / l, y / l, z / l); }
  const fronds = geometry(leaf, li, { uv: [2, luv] }); fronds.setAttribute('normal', new THREE.Float32BufferAttribute(up, 3));
  return { trunk: geometry(wood, wi, { color: [3, wc] }), fronds };
}
function frondTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d'), r = mulberry(6);
  for (let i = 0; i < 40; i++) for (const s of [-1, 1]) { const y = 254 - i * 6.3, l = 88 + r() * 78, dry = r() < .10 ? 1.35 : .74; g.strokeStyle = `rgb(${l * dry},${l},${l * .36})`; g.lineWidth = 3.1; g.beginPath(); g.moveTo(64, y); g.quadraticCurveTo(64 + s * 30, y - 16, 64 + s * (56 + r() * 7), y - 44 - r() * 14); g.stroke(); }
  g.strokeStyle = '#a9a45c'; g.lineWidth = 5; g.beginPath(); g.moveTo(64, 256); g.lineTo(64, 0); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function flower() {
  const petals = [], stem = [-.012, -.05, 0, .012, -.05, 0, .02, .34, 0];
  for (const [x, y, z, R] of [[.02, .34, 0, .085], [.11, .25, .07, .065], [-.09, .28, -.06, .07]]) for (let k = 0; k < 5; k++) { const a = k * 1.2566, b = a + .95; petals.push(x, y, z, x + Math.cos(a) * R, y + .035, z + Math.sin(a) * R, x + Math.cos(b) * R, y + .035, z + Math.sin(b) * R); }
  const up = list => { const g = geometry(list); g.setAttribute('normal', new THREE.Float32BufferAttribute(list.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); return g; }; return { petals: up(petals), stem: up(stem) };
}
function sheep() {
  const wool = [], dark = [], ball = (to, x, y, z, a, b, c, detail = 1) => { const g = new THREE.IcosahedronGeometry(1, detail).scale(a, b, c).translate(x, y, z); to.push(...g.attributes.position.array); g.dispose(); };
  ball(wool, 0, .62, 0, .34, .33, .52, 2); ball(wool, 0, .80, .36, .20, .19, .20); ball(dark, 0, .80, .58, .10, .12, .17); for (const x of [-.16, .16]) { ball(dark, x * .8, .86, .50, .09, .03, .04, 0); for (const z of [-.3, .3]) ball(dark, x, .18, z, .045, .24, .045, 0); }
  return { wool: geometry(wool), dark: geometry(dark) };
}

// Rock over the road: an arch, or a tunnel if it is long. Cut like a tube: what you see from inside is a rough half ellipse, outside it is a boulder.
function arch(track, from, to) {
  const HALF = 7.7, TALL = 7.2, AROUND = 18, long = to - from, steps = Math.max(5, Math.round(long / 2.5)), pos = [], idx = [], thick = long > 40 ? 9 : 4.6;
  const ring = (s, outer) => { for (let i = 0; i <= AROUND; i++) {
    const a = Math.PI * i / AROUND, c = Math.cos(a), h = Math.sin(a), end = Math.min(s - from, to - s) / 5, w = outer ? thick * (.62 + .38 * smooth(0, 1, end)) * (1 + .30 * noise(s * .16 + i * .45, i * .37 + (outer ? 7 : 0))) : .55 * noise(s * .31 + 3, i * .7), d = c * (HALF + w), y = h * (TALL + w * (outer ? .9 : 1)) - (h < .02 ? 1.6 : 0);
    const [x, z] = track.plan(s, d); pos.push(x, track.roadY(s) + y, z);
  } };
  for (let k = 0; k <= steps; k++) { const s = from + long * k / steps; ring(s, false); ring(s, true); }
  const N = AROUND + 1, face = (a, b, c, d) => idx.push(a, b, c, b, d, c);
  for (let k = 0; k < steps; k++) for (let i = 0; i < AROUND; i++) { const p = k * 2 * N + i, q = p + 2 * N; face(p, p + 1, q, q + 1); face(p + N + 1, p + N, q + N + 1, q + N); }
  for (const k of [0, steps]) for (let i = 0; i < AROUND; i++) { const p = k * 2 * N + i; if (k) face(p, p + 1, p + N, p + N + 1); else face(p + 1, p, p + N + 1, p + N); }
  return geometry(pos, idx);
}
// Water that comes down the rock beside the road. It follows the land, a hand's breadth above it.
function waterfall(track, ribbon, s, side, time) {
  const cols = [7.2, 7.8, 8.4, 9, 9.8, 10.6, 11.6, 12.8, 14, 16, 19, 23, 28].map(d => d * side); if (side < 0) cols.reverse();
  const g = ribbon(track, cols, s - 6.5, s + 6.5, .65, (q, d) => track.landY(q, d) + .35), m = new THREE.MeshStandardMaterial({ color: 0xe6f4f8, transparent: true, roughness: .25, side: THREE.DoubleSide, depthWrite: false, emissive: 0x274048 });
  g.setAttribute('across', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, (_, i) => Math.floor(i / cols.length) / (g.attributes.position.count / cols.length - 1) * 2 - 1), 1));
  m.onBeforeCompile = sh => { sh.uniforms.time = time; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float across; varying vec3 vW; varying float vA;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position; vA = across;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform float time; varying vec3 vW; varying float vA; float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float nn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', 'float run = nn(vec2(vA * 16., vW.y * .5 + time * 5.5)) * .6 + nn(vec2(vA * 47., vW.y * 1.3 + time * 8.)) * .4; diffuseColor.a = smoothstep(1., .55, abs(vA) + (nn(vec2(vW.y * .5, 3.)) - .5) * .5) * (.42 + .75 * run); diffuseColor.rgb *= .72 + .5 * run;'); };
  if (paint.gpu) paint.gpu.falls(m); m.customProgramCacheKey = () => 'waterfall'; const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 2; return mesh;
}

// Places them all. Returns what must happen every frame.
export function shore({ scene, track, props, extra, scatter, look, leafy, rock, ribbon, courses, dim }) {
  const time = { value: 0 }, sway = m => { const was = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { was.call(m, sh, r); sh.uniforms.time = time; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float time;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat gust = position.y * position.y * .0011 * (1. + .6 * sin(time * .7 + instanceMatrix[3].x * .02)); transformed.x += gust * sin(time * 1.7 + instanceMatrix[3].z * .11 + position.z * .4); transformed.z += gust * .7 * sin(time * 1.3 + instanceMatrix[3].x * .13);'); }; m.customProgramCacheKey = () => 'sway'; if (paint.gpu) paint.gpu.sway(paint.gpu.leaf(m)); return m; };
  if (props.palms) {
    const bark = new THREE.MeshStandardMaterial({ color: 0x8d7a62, vertexColors: true, roughness: 1 }), frond = new THREE.MeshStandardMaterial({ map: frondTexture(), alphaTest: .33, side: THREE.DoubleSide, roughness: .55, envMapIntensity: .7, emissive: 0x0c1c04 }); frond.onBeforeCompile = leafy; sway(frond);
    for (const k of [0, 1]) { const { trunk, fronds } = palm(k); scatter(props.palms.filter(p => p.kind === k), [[trunk, bark], [fronds, frond]], { vary: .25, sink: .15, size: 160 }); }
  }
  if (props.pines) for (const k of [0, 1]) { const parts = []; extra.getObjectByName('pine' + k).traverse(o => { if (o.isMesh) parts.push([o.geometry, o.material]); }); scatter(props.pines.filter(p => p.kind === k), parts, { vary: .35, sink: .2, size: 160 }); }
  if (props.sheep) { const { wool, dark } = sheep(); scatter(props.sheep, [[wool, new THREE.MeshStandardMaterial({ color: 0xe9e4d6, roughness: 1, flatShading: true })], [dark, new THREE.MeshStandardMaterial({ color: 0x231f1c, roughness: 1 })]], { sink: .04, size: 160 }); }
  const { petals, stem } = flower(), green = new THREE.MeshStandardMaterial({ color: 0x55712c, side: THREE.DoubleSide, roughness: 1 });
  for (const k of [0, 1]) scatter(props.flowers.filter(p => p.kind === k), [[petals, new THREE.MeshStandardMaterial({ color: look.flowers[k], emissive: look.flowers[k], emissiveIntensity: .12, side: THREE.DoubleSide, roughness: .9 })], [stem, green]], { cast: false, vary: .2, size: 90 });

  const holes = courses.arches ?? [], stone = rock(); stone.side = THREE.DoubleSide;
  for (const [a, b] of holes) { const m = new THREE.Mesh(arch(track, a, b), stone); m.castShadow = m.receiveShadow = true; scene.add(m); }
  for (const [s, side] of courses.falls ?? []) scene.add(waterfall(track, ribbon, s, side, time));
  // lanterns along a long tunnel
  const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3, 1.3) }), bulbs = holes.filter(([a, b]) => b - a > 40).flatMap(([a, b]) => { const out = []; for (let s = a + 6; s < b - 3; s += 14) out.push([s, -4.4], [s, 4.4]); return out; });
  if (bulbs.length) { const m = new THREE.InstancedMesh(new THREE.SphereGeometry(.16, 10, 8), lamp, bulbs.length), M = new THREE.Matrix4(); bulbs.forEach(([s, d], i) => { const [x, z] = track.plan(s, d); m.setMatrixAt(i, M.makeTranslation(x, track.roadY(s) + 5.3, z)); }); m.computeBoundingSphere(); scene.add(m); }
  // how deep inside a tunnel a stretch of road is, 0..1: the light from the sky fades there
  const inside = s => holes.reduce((m, [a, b]) => b - a > 40 ? Math.max(m, Math.min(smooth(a - 2, a + 16, s), 1 - smooth(b - 16, b + 2, s))) : m, 0);

  // gulls: a few circle over the water beside every stretch of road
  const wing = [0, 0, .20, 0, 0, -.16, .55, .10, -.02, .55, .10, -.02, 0, 0, -.16, .52, .10, -.16, .55, .10, -.02, .52, .10, -.16, 1.15, .04, -.20], other = []; for (let i = 0; i < wing.length; i += 9) for (const j of [0, 6, 3]) other.push(-wing[i + j], wing[i + j + 1], wing[i + j + 2]);
  const body = [0, .05, .42, -.08, 0, 0, .08, 0, 0, .08, 0, 0, -.08, 0, 0, 0, .03, -.46], shade = []; for (let i = 0; i < 18; i++) shade.push(...(i % 9 === 8 ? [.12, .12, .14] : [1, 1, 1])); for (let i = 0; i < 6; i++) shade.push(1, 1, 1);
  const bird = geometry([...wing, ...other, ...body], null, { color: [3, shade] }), feather = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, vertexColors: true, side: THREE.DoubleSide, roughness: 1, emissive: 0x3a3d42 });
  feather.onBeforeCompile = sh => { sh.uniforms.time = time; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float time;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat own = instanceMatrix[3].y * 3.1, beat = smoothstep(-.2, .5, sin(time * .8 + float(gl_InstanceID) * 1.7)); transformed.y += abs(position.x) * (.16 + .55 * beat * sin(time * 8.5 + float(gl_InstanceID) * 2.3));'); }; feather.customProgramCacheKey = () => 'gull'; if (paint.gpu) paint.gpu.gull(feather);
  const r = mulberry(9), flock = []; for (let s = 90; s < track.length - 60; s += 150) { const side = track.edge(s, -1) === 'rail' ? -1 : 1; if (track.edge(s, side) !== 'rail') continue; const [x, , z] = track.point(s, side * (26 + r() * 30)), y = track.roadY(s) + 6 + r() * 7; for (let i = 0; i < 5; i++) flock.push({ x, y: y + r() * 7, z, R: 11 + r() * 22, a: r() * 6.3, w: (.20 + r() * .14) * (s % 300 ? 1 : -1) }); }
  const gulls = new THREE.InstancedMesh(bird, feather, flock.length), M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), one = new THREE.Vector3(1, 1, 1); gulls.frustumCulled = false; scene.add(gulls); gulls.userData.moves = true;
  return (t, focus, s = 0) => {
    time.value = t; dim(1 - .60 * inside(s));
    flock.forEach((b, i) => { const a = b.a + t * b.w; P.set(b.x + Math.cos(a) * b.R, b.y + Math.sin(t * .5 + b.a) * 1.2, b.z + Math.sin(a) * b.R); E.set(0, -a + (b.w < 0 ? Math.PI : 0), b.w < 0 ? -.35 : .35); gulls.setMatrixAt(i, M.compose(P, Q.setFromEuler(E), one)); });
    gulls.instanceMatrix.needsUpdate = true;
  };
}
