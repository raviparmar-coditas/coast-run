// What stands beside Neon City and Dragon Pass. world.js builds everything the roads have in common and calls these.
import * as THREE from 'three';
import { ASPHALT, BANK, LAMP_GAP, RAIL, mulberry } from './track.js';

const LAMP = [1, .70, .40], NEON = [[1, .10, .45], [.05, .65, 1], [1, .45, .06], [.45, .14, 1], [.05, .95, .55]];
const glsl = c => `vec3(${c.map(x => x.toFixed(3)).join(',')})`;

// Light on the ground, painted by the ground itself: a warm pool under every lamp, and the colours of the shop signs.
const GROUND_LIGHT = `
  float cell(float x){ return fract(sin(x * 91.17) * 43758.55); }
  vec3 signs(float x){ float i = floor(x), f = fract(x); vec3 c[5]; ${NEON.map((c, i) => `c[${i}] = ${glsl(c)};`).join(' ')}
    int a = int(cell(i) * 4.99), b = int(cell(i + 1.) * 4.99); return mix(c[a], c[b], smoothstep(.3, .7, f)); }
  vec3 pools(float s, float d){ float k = floor((s - 14.) / ${LAMP_GAP}. + .5), p = 0.;
    for (int j = -1; j < 2; j++) { float q = k + float(j), side = mod(q, 2.) > .5 ? 4.9 : -4.3, ds = s - 14. - q * ${LAMP_GAP}.; p += exp(-(ds * ds) / 46. - (d - side) * (d - side) / 24.); }
    return ${glsl(LAMP)} * p; }`;
export function wetRoad(sh) {                  // call after the road's own changes to its shader
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${GROUND_LIGHT}`).replace('#include <emissivemap_fragment>', `
      float rs = vMapUv.y * ${(ASPHALT * 4).toFixed(2)}, rd = vMapUv.x * ${(ASPHALT * 2).toFixed(2)} - ${ASPHALT.toFixed(2)};
      float wet = smoothstep(.42, .66, texture2D(nz, vMapUv * vec2(.55, .9)).b * .6 + texture2D(nz, vMapUv * vec2(1.7, 1.3)).g * .45);
      vec3 eye = normalize(vViewPosition); float low = pow(1. - clamp(dot(eye, normalize(vNormal)), 0., 1.), 3.);
      totalEmissiveRadiance += diffuseColor.rgb * pools(rs, rd) * 1.15;
      totalEmissiveRadiance += (signs(rs / 19.) * smoothstep(-1.5, ${ASPHALT.toFixed(1)}, rd) + signs(rs / 23. + 40.) * smoothstep(1.5, -${ASPHALT.toFixed(1)}, rd)) * (.012 + (.10 + .62 * low) * wet) * (.55 + .7 * texture2D(nz, vMapUv * vec2(6., .5)).g);
      diffuseColor.rgb *= .62 - .30 * wet;`);
}
export function pavement(nz) {                 // slabs
  const m = new THREE.MeshStandardMaterial({ color: 0x3c3a44, roughness: .8, envMapIntensity: .5 }); m.defines.USE_UV = '';
  m.onBeforeCompile = sh => {
    sh.uniforms.nz = { value: nz };
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D nz;\n${GROUND_LIGHT}`).replace('#include <color_fragment>', `
      float ps = vUv.y * ${(ASPHALT * 4).toFixed(2)}, pd = vUv.x * ${(ASPHALT * 2).toFixed(2)} - ${ASPHALT.toFixed(2)};
      vec2 slab = fract(vec2(pd, ps) / 1.2); float joint = smoothstep(.0, .03, min(min(slab.x, slab.y), min(1. - slab.x, 1. - slab.y)));
      diffuseColor.rgb *= (.55 + .6 * texture2D(nz, vec2(pd, ps) * .11).g) * mix(.5, 1., joint) * (.85 + .3 * cell(floor(pd / 1.2) + floor(ps / 1.2) * 17.));`)
      .replace('#include <emissivemap_fragment>', `
      float side = step(0., pd), shop = smoothstep(16., 9., abs(pd));
      totalEmissiveRadiance += diffuseColor.rgb * (pools(ps, pd) * 1.0 + signs(ps / 19. + (1. - side) * (ps / 23. + 40. - ps / 19.)) * shop * 1.5);`);
  };
  return m;
}

// Gives the glowing parts of a model their light, and lists its pieces for scatter().
const SHINE = { lampglow: 5, lantern: 3, menuglow: 2.2, window: 2.4 };
function pieces(model, name) {
  const out = []; model.getObjectByName(name).traverse(o => {
    if (!o.isMesh) return; const m = o.material; if (SHINE[m.name] && !m.userData.lit) { m.userData.lit = true; m.emissive.copy(m.color); m.emissiveIntensity = SHINE[m.name]; } out.push([o.geometry, m]);
  }); return out;
}
const facing = track => p => track.heading(p.s) + (p.d > 0 ? 1 : -1) * Math.PI / 2;      // turned to look at the road

// A long bar that follows the road at a fixed distance. prof: [across, up] points of its outline.
function bar(track, d, prof, material) {
  const pos = [], idx = [], rows = Math.floor(track.length / 2), n = prof.length;
  for (let i = 0; i <= rows; i++) for (const [o, h] of prof) { const s = i * 2, [x, z] = track.plan(s, d + o); pos.push(x, track.roadY(s) - .06 + h, z); }
  for (let i = 0; i < rows; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + n; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, material); m.receiveShadow = true; m.frustumCulled = false; return m;
}
const glowing = (rgb, power) => new THREE.MeshBasicMaterial({ color: new THREE.Color(...rgb).multiplyScalar(power), side: THREE.DoubleSide });

function towerMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x2a2833, roughness: .7, metalness: .1 });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 about; attribute vec3 size; varying vec3 vL; varying vec3 vF; varying vec4 vA; varying vec3 vZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position * size; vF = normal; vA = about; vZ = size;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vL; varying vec3 vF; varying vec4 vA; varying vec3 vZ;
      float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      vec3 hue(float x){ vec3 c[5]; ${NEON.map((c, i) => `c[${i}] = ${glsl(c)};`).join(' ')} return c[int(clamp(x, 0., .999) * 5.)]; }`)
      .replace('#include <emissivemap_fragment>', `
      if (abs(vF.y) < .5) {
        float u = abs(vF.x) > .5 ? vL.z : vL.x, high = vL.y, far = smoothstep(260., 60., length(vViewPosition)), kind = floor(vA.y * 4.99);
        vec2 grid = kind < 1. ? vec2(1.5, 3.2) : kind < 2. ? vec2(3.4, 3.2) : kind < 3. ? vec2(2.2, 3.6) : vec2(1.1, 3.2), w = vec2(u, high) / grid, id = floor(w), f = fract(w);
        float pane = smoothstep(.10, .16, f.x) * smoothstep(.10, .16, 1. - f.x) * smoothstep(.22, .28, f.y) * smoothstep(.12, .18, 1. - f.y);
        if (kind == 2.) pane = smoothstep(.30, .36, f.y) * smoothstep(.14, .20, 1. - f.y);                                                     // ribbon windows
        float r = hh(id + vA.x * 91.), on = kind == 2. ? step(.42, hh(vec2(id.y, vA.x * 37.))) * (.5 + .5 * step(.3, r)) : step(.60, r);
        vec3 tint = mix(vec3(1.,.50,.17), vec3(.35,.66,1.), step(.72, hh(id.yx + vA.x * 7.))); tint = mix(tint, hue(hh(id + 3.)), step(.94, r));
        diffuseColor.rgb *= mix(1., .35, pane) * (.7 + .5 * vA.z);
        totalEmissiveRadiance += tint * pane * on * (.35 + .9 * hh(id * 1.7 + vA.x)) * .85;
        if (high < 3.7 && vA.w > .5) {                                                                                                         // shops at street level
          float sx = u / 4.2, shop = floor(sx), g = fract(sx); vec3 c = hue(hh(vec2(shop, vA.x * 53.)));
          float glass = step(.05, g) * step(g, .95) * step(.35, high) * step(high, 2.7), shelf = .55 + .45 * step(.5, fract(high * 1.6)) * step(.3, hh(floor(vec2(u * 2.5, high * 1.6))));
          totalEmissiveRadiance = mix(vec3(1.,.80,.55), c, .35) * glass * shelf * 1.1 + c * step(2.95, high) * step(high, 3.45) * step(.05, g) * step(g, .95) * 2.4; diffuseColor.rgb *= .5;
        }
        float edge = vZ.y - 3.5 - high; if (vA.z > .55 && edge < .55 && edge > .30) totalEmissiveRadiance += hue(vA.x) * 3.;                    // a lit line under the roof
        float bw = (abs(vF.x) > .5 ? vZ.z : vZ.x) * .5 - abs(u); if (vA.z > .82 && bw < .30 && bw > .12) totalEmissiveRadiance += hue(vA.x) * 2.6;
      }`);
  };
  return m;
}

const WORDS = [['ラーメン', '#ff3b5c'], ['HOTEL', '#36d2ff'], ['カラオケ', '#ff8a1f'], ['ARCADE', '#c46bff'], ['寿司', '#ffd23f'], ['24 H', '#3dff9e'], ['ゲーム', '#ff4fd0'], ['NOODLE', '#ff5a36']];
function signGeometry(i, w, h) { const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, (uv.getX(k) + i) / WORDS.length); return g; }

export function city({ scene, track, props, extra, scatter, canvas, lite }) {
  // towers
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), mat = towerMaterial(), groups = new Map(), M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3();
  for (const b of props.towers) { const k = Math.floor(b.s / 240) + (b.back ? '-' : ''); (groups.get(k) ?? groups.set(k, []).get(k)).push(b); }
  for (const list of groups.values()) {
    const g = box.clone(), about = new Float32Array(list.length * 4), size = new Float32Array(list.length * 3), m = new THREE.InstancedMesh(g, mat, list.length);
    list.forEach((b, i) => {
      const [x, z] = track.plan(b.s, b.d), y = track.landY(b.s, b.d), tall = b.high + 3.5;                       // the foot goes 3.5 m into the ground, because the street slopes
      M.compose(P.set(x, y - 3.5, z), q.setFromAxisAngle(up, track.heading(b.s)), S.set(b.wide, tall, b.deep)); m.setMatrixAt(i, M);
      about.set([b.seed, b.look / 5 + .1, (b.seed * 7.31) % 1, b.back ? 0 : 1], i * 4); size.set([b.wide, tall, b.deep], i * 3);
    });
    g.translate(0, 0, 0); g.setAttribute('about', new THREE.InstancedBufferAttribute(about, 4)); g.setAttribute('size', new THREE.InstancedBufferAttribute(size, 3));
    m.receiveShadow = !lite; m.computeBoundingSphere(); scene.add(m);
  }
  // blade signs, sticking out over the pavement
  const N = WORDS.length, atlas = canvas(128 * N, 512, (g, w, h) => {
    g.fillStyle = '#07060c'; g.fillRect(0, 0, w, h);
    WORDS.forEach(([word, col], i) => {
      const x = i * 128; g.save(); g.shadowColor = col; g.shadowBlur = 18; g.strokeStyle = col; g.lineWidth = 7; g.strokeRect(x + 11, 11, 106, 490); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const letters = [...word].filter(c => c !== ' '), step = 460 / letters.length; g.font = `900 ${Math.min(84, step * .86)}px "Hiragino Sans", "Noto Sans CJK JP", "Yu Gothic", Arial, sans-serif`;
      letters.forEach((c, k) => { for (let n = 0; n < 2; n++) { g.fillStyle = col; g.fillText(c, x + 64, 26 + step * (k + .5)); } }); g.restore();
    });
  }, { repeat: false });
  const signMat = new THREE.MeshBasicMaterial({ map: atlas, side: THREE.DoubleSide }); signMat.color.setScalar(1.35);
  const signed = props.towers.filter(b => b.sign), of = WORDS.map(() => []); signed.forEach((b, i) => of[i % N].push(b));
  of.forEach((list, i) => {
    if (!list.length) return; const m = new THREE.InstancedMesh(signGeometry(i, 1.25, 5), signMat, list.length);
    list.forEach((b, k) => { const side = Math.sign(b.d), d = b.d - side * (b.wide / 2 + .72), s = b.s + (b.seed - .5) * b.deep * .6, [x, z] = track.plan(s, d); M.compose(P.set(x, track.roadY(s) + 5.6 + (b.seed * 13 % 1) * Math.max(0, Math.min(8, b.high - 9)), z), q.setFromAxisAngle(up, track.heading(s)), S.setScalar(1)); m.setMatrixAt(k, M); });
    m.frustumCulled = false; scene.add(m);
  });

  // street furniture
  const look = facing(track);
  scatter(props.lamps, pieces(extra, 'lamp'), { turn: look }); scatter(props.stalls, pieces(extra, 'stall'), { turn: look });
  for (const k of [0, 1, 2]) scatter(props.vending.filter(v => v.kind === k), pieces(extra, 'vending' + k), { turn: look, cast: false });
  scatter(props.gates.map(g => ({ s: g.s, d: 0, scale: 1 })), pieces(extra, 'frame'), { align: true });
  const boards = [['NEON CITY', '#ff3fa0', '#39d5ff'], ['夜 NIGHT RUN 夜', '#39d5ff', '#ff8a1f'], ['KEEP PUSHING', '#ffd23f', '#ff3fa0'], ['ドラゴン DRAGON', '#ff5a36', '#3dff9e']].map(([word, a, b]) => {
    const map = canvas(1024, 128, (g, w, h) => { g.fillStyle = '#08060f'; g.fillRect(0, 0, w, h); g.shadowColor = b; g.shadowBlur = 14; g.strokeStyle = b; g.lineWidth = 7; g.strokeRect(9, 9, w - 18, h - 18); g.shadowColor = a; g.font = '900 78px "Avenir Next", "Hiragino Sans", "Noto Sans CJK JP", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (const c of [a, '#fff']) { g.fillStyle = c; g.fillText(word, w / 2, h / 2 + 5, w - 60); } }, { repeat: false });
    const m = new THREE.MeshBasicMaterial({ map }); m.color.setScalar(1.4); return m; });
  props.gates.forEach((p, i) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(12.5, 1.56), boards[i % boards.length]), [x, z] = track.plan(p.s, 0), h = track.heading(p.s); o.position.set(x - Math.sin(h) * .34, track.roadY(p.s) + 7.0, z - Math.cos(h) * .34); o.rotation.y = h + Math.PI; scene.add(o); });

  // a wall on the right where the bank is elsewhere, and a line of light along each side: the road is easy to read at night
  const wall = new THREE.MeshStandardMaterial({ color: 0x3a3844, roughness: .85, side: THREE.DoubleSide });
  scene.add(bar(track, BANK, [[0, -.3], [.06, .5], [.10, .86], [.34, .86], [.40, -.3]], wall), bar(track, BANK, [[.03, .66], [.075, .74]], glowing(NEON[0], 2.6)), bar(track, -RAIL, [[.012, .60], [.012, .67]], glowing(NEON[1], 2.6)));

  // real light from the lamps nearest to you
  const bulbs = Array.from({ length: lite ? 1 : 2 }, () => { const l = new THREE.PointLight(new THREE.Color(...LAMP), 0, 26, 1.6); scene.add(l); return l; });
  return (t, focus, s = 0) => {
    const at = (s - 14) / LAMP_GAP, first = Math.floor(at + (bulbs.length > 1 ? 0 : .5));
    bulbs.forEach((l, i) => { const p = props.lamps[first + i]; if (!p) { l.intensity = 0; return; } const [x, z] = track.plan(p.s, p.d - Math.sign(p.d) * 2.5); l.position.set(x, track.roadY(p.s) + 6.4, z); l.intensity = 150 * Math.max(0, 1 - Math.abs(first + i - at)); });
  };
}

export function mountain({ scene, track, props, extra, scatter, lite }) {
  for (const k of [0, 1]) scatter(props.pines.filter(p => p.kind === k), pieces(extra, 'pine' + k), { vary: .35, sink: .2, size: 160 });
  scatter(props.lanterns, pieces(extra, 'lantern'), { turn: facing(track) });
  scatter(props.gates.map(g => ({ s: g.s, d: 0, scale: 1 })), pieces(extra, 'gate'), { align: true });
  // cherry petals on the wind, always around you
  const n = lite ? 90 : 220, r = mulberry(4), box = 26, geo = new THREE.PlaneGeometry(.085, .06), mat = new THREE.MeshStandardMaterial({ color: 0xffb3c8, emissive: 0x5a2433, side: THREE.DoubleSide, roughness: 1 });
  const petals = new THREE.InstancedMesh(geo, mat, n), home = Array.from({ length: n }, () => [r() * box, r() * 12, r() * box, r() * 6.3, .5 + r()]), M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  petals.frustumCulled = false; scene.add(petals); const wrap = (x, m) => ((x % m) + m) % m;
  return (t, focus) => {
    home.forEach(([x, y, z, a, w], i) => {
      P.set(focus.x + wrap(x + t * 1.1 * w - focus.x, box) - box / 2, focus.y + wrap(y - t * .55 * w - focus.y, 12) - 2, focus.z + wrap(z + Math.sin(t * .7 + a) * 1.2 - focus.z, box) - box / 2);
      petals.setMatrixAt(i, M.compose(P, Q.setFromEuler(E.set(t * 1.9 * w + a, a, t * 1.3 * w)), one));
    });
    petals.instanceMatrix.needsUpdate = true;
  };
}
