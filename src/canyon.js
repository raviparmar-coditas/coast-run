// A road that really exists, drawn: the surveyed hills with their own air photo over them, scanned rock and soil up close,
// and the bush that covers them. land.js knows the shape, world.js puts the rest together.
import * as THREE from 'three';
import { paint } from './paint.js';
import { mulberry, smooth } from './track.js';
import { COURSES } from './courses.js';
import { makeLand, unpack, plants } from './land.js';

const picture = (file, srgb, repeat) => new THREE.TextureLoader().loadAsync(`assets/land/${file}.webp`).then(t => {
  t.flipY = !!repeat; if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = repeat ? 8 : 4; return t;
});
// Everything this road needs from the server. Kept, so choosing the road again is quick.
export async function loadCanyon(id) {
  const heights = async () => { const r = await fetch(`assets/land/${id}.bin`); if (!r.ok) throw Error(r.status); return new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); };
  const names = { near: `${id}-near`, far: `${id}-far`, light: `${id}-light`, lightFar: `${id}-light-far`, road: 'road', roadN: 'road-n', rock: 'rock', rockN: 'rock-n', soil: 'soil', soilN: 'soil-n' }, colour = new Set(['near', 'far', 'road', 'rock', 'soil']);
  const [bytes, ...maps] = await Promise.all([heights(), ...Object.entries(names).map(([k, f]) => picture(f, colour.has(k), !(k in { near: 1, far: 1, light: 1, lightFar: 1 })))]);
  return { grids: unpack(bytes, COURSES[id].line), maps: Object.fromEntries(Object.keys(names).map((k, i) => [k, maps[i]])) };
}

// ---------------------------------------------------------------- haze: far things take the colour of the air in front of them, warmer towards the sun
export const AIR = `
  vec3 air(vec3 dir, vec3 sun, vec3 haze){ float c = max(dot(normalize(vec3(dir.x, max(dir.y, 0.), dir.z)), sun), 0.); return haze + vec3(.95,.74,.50) * (pow(c, 4.) * .16 + pow(c, 24.) * .22); }`;
const hazed = (sh, look) => {
  Object.assign(sh.uniforms, { sunDir: { value: look.sun }, hazeCol: { value: look.haze } });
  sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', `{ float q = fogDensity * vFogDepth, thin = 1. - .45 * smoothstep(60., 700., vP.y); gl_FragColor.rgb = mix(gl_FragColor.rgb, air(vP - cameraPosition, sunDir, hazeCol), 1. - exp(-q * q * thin - q * .35 * thin)); }`);
};
// How much sun and sky reaches a spot, worked out beforehand from the real hills
const lit = (sh, where = 'vP.xz') => { sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  { vec2 q = shadeAt(${where}); reflectedLight.directDiffuse *= q.x; reflectedLight.directSpecular *= q.x; reflectedLight.indirectDiffuse *= .35 + .65 * q.y; }`); };
const onGrid = (name, { x0, z0, w, h, step }) => `(p - vec2(${(x0 - step / 2).toFixed(1)}, ${(z0 - step / 2).toFixed(1)})) / vec2(${(w * step).toFixed(1)}, ${(h * step).toFixed(1)})`;
const LIGHT = land => `uniform sampler2D lightNear; vec2 onNear(vec2 p){ return ${onGrid('near', land.near)}; } vec2 shadeAt(vec2 p){ return texture2D(lightNear, onNear(p)).rg; }`;
const WHERE = ['#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vN;'], PLACE = ['#include <project_vertex>', `#include <project_vertex>
  { vec4 lp = vec4(transformed, 1.); vec3 ln = objectNormal;
  #ifdef USE_INSTANCING
    lp = instanceMatrix * lp; ln = mat3(instanceMatrix) * ln;
  #endif
  vP = (modelMatrix * lp).xyz; vN = normalize(mat3(modelMatrix) * ln); }`];

// kind: 'near' the hills round the road, 'far' everything else, 'stone' loose rocks
function groundMaterial(kind, land, maps, look, nz) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: .8 }), far = kind === 'far';
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { nz: { value: nz }, lightNear: { value: far ? maps.lightFar : maps.light }, photo: { value: far ? maps.far : maps.near }, rockC: { value: maps.rock }, rockN: { value: maps.rockN }, soilC: { value: maps.soil }, soilN: { value: maps.soilN } });
    sh.vertexShader = sh.vertexShader.replace(...WHERE).replace(...PLACE);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vP; varying vec3 vN; uniform sampler2D nz, photo, rockC, rockN, soilC, soilN; uniform vec3 sunDir, hazeCol; ${LIGHT(far ? { near: land.far } : land)} ${AIR}
      vec3 blend(vec3 n){ vec3 w = pow(abs(n), vec3(6.)); return w / (w.x + w.y + w.z); }
      vec3 tri(sampler2D t, float s, vec3 w){ return texture2D(t, vP.zy*s).rgb*w.x + texture2D(t, vP.xz*s).rgb*w.y + texture2D(t, vP.xy*s).rgb*w.z; }
      vec3 dent(sampler2D t, float s, vec3 w, vec3 n){                    // the scan's bumps, laid on from three sides
        vec2 a = texture2D(t, vP.zy*s).xy*2.-1., b = texture2D(t, vP.xz*s).xy*2.-1., c = texture2D(t, vP.xy*s).xy*2.-1.;
        return vec3(0., a.y, a.x)*w.x + vec3(b.x, 0., b.y)*w.y + vec3(c.x, c.y, 0.)*w.z; }
      vec3 wN, tilt; float closeUp;
      float lumps(vec2 p){ return texture2D(nz, p * .017).g * .42 + texture2D(nz, p.yx * .0061 + .3).r * .38 + texture2D(nz, p * .0052 + .6).g * .20; }
      vec3 bushes(vec2 p){ float h = lumps(p), e = .7; return vec3(h, (h - lumps(p + vec2(e, 0.))) / e, (h - lumps(p + vec2(0., e))) / e); }`)
      .replace('#include <map_fragment>', `
        vec3 n0 = normalize(vN), w = blend(n0); float away = length(vP - cameraPosition); closeUp = 1. - smoothstep(25., 190., away);
        vec3 broad = texture2D(nz, vP.xz * .0045).rgb, mid = tri(nz, .031, w);
        vec3 real = ${kind === 'stone' ? 'vec3(.17,.135,.095)' : `texture2D(photo, onNear(vP.xz)).rgb * ${far ? '1.75' : '2.05'}`};
        real = mix(vec3(dot(real, vec3(.3,.59,.11))), real, 1.32) * vec3(1.07, 1., .86);
        float cliff = ${kind === 'stone' ? '1.' : 'smoothstep(.80, .66, n0.y + (mid.g - .5) * .22)'};
        vec3 col = real * (.62 + .5 * mid.r + .28 * mid.b);
        // seen from afar, bush is dark round lumps with light between them. It fades where the lumps get smaller than a pixel
        float px = away * .0012, thick = smoothstep(.30, .12, max(col.r - col.g * .92, 0.) * 6.) * (1. - cliff) * smoothstep(20., 80., away) * (1. - smoothstep(1.5, 5., px));
        vec3 lump = bushes(vP.xz); tilt = vec3(lump.y, 0., lump.z) * thick; col *= mix(vec3(1.), mix(vec3(.44,.50,.40), vec3(1.26,1.30,1.06), smoothstep(.36, .74, lump.x)), thick);
        ${far ? '' : `
        vec3 soil = texture2D(soilC, vP.xz * .27).rgb * .62 + texture2D(soilC, vP.zx * .061).rgb * .38; soil = mix(vec3(dot(soil, vec3(.33))), soil, .72); vec3 rock = tri(rockC, .19, w) * .55 + tri(rockC, .043, w) * .55;
        soil = mix(soil, soil * vec3(.80,.86,.72), broad.g) * 1.05; rock = mix(vec3(dot(rock, vec3(.33))), rock, .82) * mix(vec3(1.12,1.0,.86), vec3(.94,.96,.98), broad.r) * (.80 + .45 * mid.g); rock *= .55 + 1.7 * smoothstep(.05, .30, rock.g);
        float beds = sin(vP.y * 1.9 + (mid.b + broad.g) * 9.) * .5 + .5; rock *= .84 + .28 * beds;
        vec3 scanned = mix(soil, rock, cliff);
        float k = ${kind === 'stone' ? '1.' : 'max(closeUp * .92, cliff * .72 * (1. - smoothstep(300., 1200., away)))'}; col = mix(col, scanned, k);
        wN = normalize(n0 + (dent(soilN, .27, vec3(0.,1.,0.), n0) * (1. - cliff) * .8 + (dent(rockN, .19, w, n0) * 1.3 + dent(rockN, .043, w, n0) * 1.5) * cliff) * closeUp);`}
        diffuseColor.rgb = col;`)
      .replace('#include <normal_fragment_maps>', `normal = normalize((viewMatrix * vec4(${far ? 'n0' : 'wN'} + tilt * 2.4, 0.)).xyz);`);
    lit(sh); hazed(sh, look);
  };
  m.customProgramCacheKey = () => 'canyon' + kind + land.near.x0; if (paint.gpu) paint.gpu.ground(m, kind, land.near, land.far, maps, nz); return m;
}

// Anything else that stands by this road: in the shade of a hill it must be dark too
export function inShade(mat, land, maps) {
  if (paint.gpu) return paint.gpu.shade(mat, land.near, maps.light);
  const before = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    before?.call(mat, sh, r); sh.uniforms.lightNear = { value: maps.light };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vXZ;').replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 lp = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        lp = instanceMatrix * lp;
      #endif
      vXZ = (modelMatrix * lp).xz; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vXZ; ${LIGHT(land)}`); lit(sh, 'vXZ');
  };
  const key = mat.customProgramCacheKey; mat.customProgramCacheKey = () => 'shade' + land.near.x0 + key.call(mat); return mat;
}

export function wetRoad(sh, land, maps, look) {                            // the scanned tarmac under the painted lines
  Object.assign(sh.uniforms, { lightNear: { value: maps.light }, scanC: { value: maps.road }, scanN: { value: maps.roadN } });
  sh.vertexShader = sh.vertexShader.replace(...WHERE).replace(...PLACE);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 vP; varying vec3 vN; uniform sampler2D scanC, scanN; uniform vec3 sunDir, hazeCol; ${LIGHT(land)} ${AIR}`)
    .replace('#include <map_fragment>', `#include <map_fragment>
      vec2 at = vMapUv * vec2(9.2, 18.4); float patchy = texture2D(nz, at * .013).b; vec3 a = texture2D(scanC, at * .37).rgb, b = texture2D(scanC, at.yx * .21 + .37).rgb;
      vec3 scan = mix(a, b, smoothstep(.42, .58, patchy)); float paint = smoothstep(.36, .52, max(diffuseColor.r, diffuseColor.g));
      diffuseColor.rgb = mix(diffuseColor.rgb * .35 + scan * 1.25 * (.72 + .62 * dot(diffuseColor.rgb, vec3(2.2))), diffuseColor.rgb * (.55 + scan.r * 2.6), paint);`);
  lit(sh); hazed(sh, look);
}

// ---------------------------------------------------------------- the hills
function tile(height, x0, z0, step, n, drop) {                                // n x n squares, with a skirt hanging from the edge so no gap shows
  const N = n + 3, pos = new Float32Array(N * N * 3), nor = new Float32Array(N * N * 3), y = new Float32Array(N * N), idx = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) y[j * N + i] = height(x0 + (i - 1) * step, z0 + (j - 1) * step);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = Math.min(n + 1, Math.max(1, i)), b = Math.min(n + 1, Math.max(1, j)), o = j * N + i, c = b * N + a, x = x0 + (a - 1) * step, z = z0 + (b - 1) * step;
    const dx = (y[c + 1] - y[c - 1]) / (2 * step), dz = (y[c + N] - y[c - N]) / (2 * step), l = Math.hypot(dx, 1, dz);
    pos.set([x, y[c] - (o === c ? 0 : step * 1.5) - drop(x, z), z], o * 3); nor.set([-dx / l, 1 / l, -dz / l], o * 3);
    if (i < N - 1 && j < N - 1) (i + j) % 2 ? idx.push(o, o + N, o + 1, o + 1, o + N, o + N + 1) : idx.push(o, o + N, o + N + 1, o, o + N + 1, o + 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}

function hills(scene, track, land, mat, farMat, lite) {
  const pts = []; for (let s = 0; s <= track.length; s += 12) pts.push(track.plan(s, 0));
  const { near, far } = land, W = 5 * 512, H = 6 * 512, sunk = (x, z) => { const p = track.nearest(x, z); return p ? .3 * (1 - smooth(8, 9.6, p.a)) : 0; };      // lower under the verge, which is drawn on its own
  (function split(x, z, size) {                                             // small squares by the road, big ones away from it
    const d = pts.reduce((m, [px, pz]) => Math.min(m, Math.hypot(Math.max(x - px, 0, px - x - size), Math.max(z - pz, 0, pz - z - size))), 1e9);
    if (size > 512 || (size > 64 && d < size * (lite ? .16 : .34))) { const h = size / 2; for (const [a, b] of [[0, 0], [h, 0], [0, h], [h, h]]) if (x + a < near.x0 + W && z + b < near.z0 + H) split(x + a, z + b, h); return; }
    const m = new THREE.Mesh(tile(land.ground, x, z, size / 32, 32, sunk), mat); m.receiveShadow = m.castShadow = size <= 128; scene.add(m);
  })(near.x0, near.z0, 4096);
  const under = (x, z) => { const m = Math.min(x - near.x0, z - near.z0, near.x0 + W - x, near.z0 + H - z); return m > 100 ? 160 : m > 10 ? 12 : 0; }, step = far.step * 2, n = 50;                    // the far hills duck under the near ones
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const m = new THREE.Mesh(tile(land.real, far.x0 + i * n * step, far.z0 + j * n * step, step, n, under), farMat); m.receiveShadow = !!paint.gpu; scene.add(m); }
}

// ---------------------------------------------------------------- the bush
const SPRIGS = [   // leaves: [length, width] in pixels, colour (dark to light), how many
  { len: 26, wide: 7, n: 170, dark: [78, 88, 66], light: [168, 176, 140] },
  { len: 34, wide: 15, n: 120, dark: [46, 66, 26], light: [128, 150, 66] },
  { len: 20, wide: 6, n: 150, dark: [92, 66, 38], light: [190, 142, 92] },
];
function sprig({ len, wide, n, dark, light }, seed) {
  const c = document.createElement('canvas'), S = 256, g = c.getContext('2d'), r = mulberry(seed); c.width = c.height = S; const twigs = [];
  g.lineCap = 'round';
  for (let k = 0; k < 9; k++) {                                             // twigs fan out from the bottom middle, leaves grow along them
    let x = S / 2 + (r() - .5) * 30, y = S - 4, a = -Math.PI / 2 + (k / 8 - .5) * 2.3 + (r() - .5) * .3; g.strokeStyle = 'rgb(70,52,36)'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(x, y); const go = 105 + r() * 105;
    for (let q = 0; q < 10; q++) { a += (r() - .5) * .32; x += Math.cos(a) * go / 10; y += Math.sin(a) * go / 10; g.lineTo(x, y); if (q > 0) twigs.push([x, y, a, q / 9]); } g.stroke();
  }
  for (let i = 0; i < n * 1.6; i++) {
    const [x, y, a, up] = twigs[Math.floor(r() * twigs.length)], t = Math.min(1, i / n / 1.6 * .75 + r() * .3) * (.55 + .45 * up), l = len * (.7 + r() * .6);
    g.save(); g.translate(x, y); g.rotate(a + (r() < .5 ? 1 : -1) * (.35 + r() * .9)); g.fillStyle = `rgb(${dark.map((d, q) => d + (light[q] - d) * t).join()})`; g.beginPath(); g.ellipse(l / 2, 0, l / 2, wide / 2 * (.8 + r() * .4), 0, 0, 6.3); g.fill(); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// One bush, 1 m in radius: sprigs standing out from its middle in every direction, darker inside and underneath.
function bush(cards, size, tall, seed) {
  const r = mulberry(seed), pos = [], nor = [], uv = [], col = [], idx = [], out = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), at = new THREE.Vector3();
  for (let i = 0; i < cards; i++) {
    const h = Math.pow((i + .5) / cards, .8), a = i * 2.39996 + r() * .5, lean = Math.sqrt(Math.max(0, 1 - h * h * .92)); out.set(Math.cos(a) * lean, h * 1.05, Math.sin(a) * lean).normalize();
    const lump = .82 + .36 * r(), root = .22 + .34 * r(); at.copy(out).multiplyScalar(root * lump); at.y *= tall;
    up.copy(out).add(side.set((r() - .5) * .7, .35 + r() * .3, (r() - .5) * .7)).normalize(); side.set(r() - .5, r() - .5, r() - .5).cross(up).normalize(); const l = size * lump, w = l * .56, b = i * 4;
    for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      const x = at.x + side.x * w * u + up.x * l * v, y = Math.max(-.1, (at.y + side.y * w * u + up.y * l * v * tall)), z = at.z + side.z * w * u + up.z * l * v, k = Math.min(1, .30 + .42 * v + .40 * Math.max(0, y) / tall);
      pos.push(x, y, z); nor.push(out.x * .8, out.y * .6 + .55, out.z * .8); uv.push((u + 1) / 2, v); col.push(k, k, k);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
}

function scrub(scene, land, maps, look, list, lite) {
  const tall = [.85, 1.15, .6], groups = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();
  for (const kind of [0, 1, 2]) {
    const full = bush(lite ? 30 : 52, .74, tall[kind], 5 + kind), plain = bush(lite ? 10 : 14, 1.12, tall[kind], 5 + kind);
    const mat = new THREE.MeshStandardMaterial({ map: sprig(SPRIGS[kind], 30 + kind), alphaTest: .42, side: THREE.DoubleSide, vertexColors: true, roughness: .9, envMapIntensity: .75 });
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { lightNear: { value: maps.light }, photo: { value: maps.near } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vP; varying vec3 ground; uniform sampler2D photo; vec2 onNear(vec2 p){ return ${onGrid('near', land.near)}; }`)
        .replace('#include <project_vertex>', '#include <project_vertex>\nvP = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz; ground = textureLod(photo, onNear(instanceMatrix[3].xz), 2.).rgb;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vP; varying vec3 ground; uniform vec3 sunDir, hazeCol; ${LIGHT(land)} ${AIR}`)
        .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/float faceDirection = [^;]+;/, 'float faceDirection = 1.0;'))
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * ground * 9., .42);');
      lit(sh); hazed(sh, look);
    };
    mat.customProgramCacheKey = () => 'scrub' + land.near.x0; if (paint.gpu) paint.gpu.scrub(mat, land.near, maps);
    const cells = new Map(); for (const p of list) if (p.kind === kind) { const k = `${Math.floor(p.x / 80)},${Math.floor(p.z / 80)}`; (cells.get(k) ?? cells.set(k, []).get(k)).push(p); }
    for (const g of cells.values()) {
      const near = new THREE.InstancedMesh(full, mat, g.length), far = new THREE.InstancedMesh(plain, mat, g.length);
      g.forEach((p, i) => {
        M.compose(P.set(p.x, p.y - .12 * p.r, p.z), Q.setFromAxisAngle(Y, p.yaw), S.set(p.r, p.r * (.85 + .35 * p.tone), p.r)); near.setMatrixAt(i, M);
        near.setColorAt(i, C.setRGB(.80 + .42 * p.tone, .86 + .26 * p.tone, .80 + .2 * ((p.tone * 7) % 1)));
      });
      far.instanceMatrix = near.instanceMatrix; far.instanceColor = near.instanceColor; near.computeBoundingSphere(); far.boundingSphere = near.boundingSphere;
      near.castShadow = near.receiveShadow = far.receiveShadow = true; scene.add(near, far); groups.push({ near, far, at: near.boundingSphere });
    }
  }
  const close = lite ? 34 : 70, end = lite ? 420 : 900;
  return focus => { for (const { near, far, at } of groups) { const d = at.center.distanceTo(focus) - at.radius; near.visible = d < close; far.visible = d >= close && d < end; } };
}

// Builds the hills and what grows on them. Returns the materials the rest of the road shares, and what to do every frame.
export function canyon({ scene, track, maps, look, nz, scatter, oak, lite }) {
  const land = track.land, near = groundMaterial('near', land, maps, look, nz), stone = groundMaterial('stone', land, maps, look, nz);
  hills(scene, track, land, near, groundMaterial('far', land, maps, look, nz), lite);
  const all = plants(track, land, lite ? .45 : 1); all.filter(p => p.kind === 3).forEach((p, i) => { p.kind = 3 + i % 2; });
  for (const k of [0, 1]) scatter(all.filter(p => p.kind === 3 + k).map(p => ({ ...p, scale: p.r })), oak(k), { vary: .3, sink: .15 });
  return { near, stone, update: scrub(scene, land, maps, look, all, lite) };
}
export const giveLand = (track, { grids }) => { track.land ??= makeLand(track, grids); };
