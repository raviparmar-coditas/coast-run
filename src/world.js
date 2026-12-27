// Everything you see except the rider: sky, sea, land, road, plants, signs, cars.
import * as THREE from 'three';
import { paint } from './paint.js';
import { ASPHALT, LANE, RAIL, BANK, mulberry, noise, smooth } from './track.js';
import { COURSES } from './courses.js';
import { mountain } from './scenery.js';
import { shore, seaBed, surf } from './shore.js';
import { canyon, wetRoad, inShade, AIR } from './canyon.js';

// How each road looks. sun: where the light comes from. sky: which sky is painted. ambient: light from everywhere.
// sky 3 is painted from top, mid (above the horizon), glow (round the sun), cloud [dark, light], cover [from, to] and disc (the sun itself).
// water: the newer seaside roads' shallows, foam and white tops. extra: a second model file with what stands beside this road.
const vec = (x, y, z) => new THREE.Vector3(x, y, z).normalize(), rgb = (r, g, b) => new THREE.Color(r, g, b);
const from = (compass, height) => { const a = compass * Math.PI / 180, e = height * Math.PI / 180; return vec(-Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)); };
export const LOOKS = {
  coast: { sun: vec(.50, .30, .81), light: 0xffd9a6, power: 4.4, haze: rgb(.46, .49, .51), fog: .00075, ambient: .62, exposure: .82, bloom: .22, sky: 0, ground: 0x6b5638, sea: 0x0c2f40 },
  mountain: { sun: vec(-.62, .24, .60), light: 0xffb98a, power: 3.3, haze: rgb(.56, .47, .50), fog: .0062, ambient: .80, exposure: .86, bloom: .24, sky: 1, ground: 0x4c4a45, sea: 0x8f8088, extra: 'pines' },
  sunset: { sun: vec(.52, .125, .85), light: 0xffa45c, power: 4.0, haze: rgb(.78, .38, .22), fog: .0007, ambient: .80, exposure: .84, bloom: .30, sky: 3, top: rgb(.09, .14, .38), mid: rgb(.58, .27, .34), glow: rgb(1.15, .50, .16), cloud: [rgb(.27, .16, .28), rgb(1.15, .52, .34)], cover: [.45, .74], disc: rgb(38, 19, 7),
    ground: 0x5b4230, sea: 0x14283f, water: { shallow: rgb(.10, .24, .27), foam: .85, caps: .15 }, extra: 'pines', leaf: [0x9fa05c, 0x161404], grass: rgb(1, .92, .74), flowers: [0xff7a1c, 0x8d5be0] },
  island: { sun: vec(.42, .60, .68), light: 0xfff3de, power: 4.5, haze: rgb(.52, .70, .80), fog: .00055, ambient: .80, exposure: .74, bloom: .18, sky: 3, top: rgb(.045, .20, .56), mid: rgb(.20, .50, .78), glow: rgb(.55, .46, .32), cloud: [rgb(.50, .58, .68), rgb(1.12, 1.08, 1.02)], cover: [.52, .74], disc: rgb(40, 37, 30),
    ground: 0x33502a, sea: 0x04506e, water: { shallow: rgb(.10, .62, .56), foam: 1, caps: .12 }, leaf: [0xa4c860, 0x16260a], grass: rgb(.36, .66, .34), flowers: [0xff3f7f, 0xffd21f] },
  cliffs: { sun: vec(-.46, .34, .82), light: 0xffe6c2, power: 4.3, haze: rgb(.27, .35, .42), fog: .0006, ambient: .95, exposure: .90, bloom: .22, sky: 3, top: rgb(.10, .19, .33), mid: rgb(.33, .43, .53), glow: rgb(.85, .66, .42), cloud: [rgb(.085, .105, .145), rgb(.86, .82, .76)], cover: [.34, .60], disc: rgb(14, 12, 9),
    ground: 0x3b4a2c, sea: 0x0c2a36, water: { shallow: rgb(.11, .36, .36), foam: 1.15, caps: .8 }, leaf: [0x7d9a4a, 0x0c1405], grass: rgb(.42, .66, .38), flowers: [0xe86aa8, 0xf4f0da] },
  tuna: { sun: from(...COURSES.tuna.line.sun), light: 0xfff0d8, power: 4.6, haze: rgb(.50, .58, .66), fog: .00016, ambient: .72, exposure: .78, bloom: .18, sky: 2, ground: 0x4a4634, sea: 0x0a3346, far: 16000 },
};

// ---------------------------------------------------------------- textures drawn on canvas

function canvas(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export function noiseTexture(size = 256) {            // tiles seamlessly; r = fine, g = medium, b = broad
  const r = mulberry(3), data = new Uint8Array(size * size * 4);
  const layer = cells => {
    const grid = Float32Array.from({ length: cells * cells }, r);
    const at = (x, y) => grid[((y % cells) + cells) % cells * cells + ((x % cells) + cells) % cells];
    return (u, v) => {
      const x = u * cells, y = v * cells, i = Math.floor(x), j = Math.floor(y);
      let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
      return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g;
    };
  };
  const n = [4, 8, 16, 32, 64, 128].map(layer);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, o = (y * size + x) * 4, s = n.map(f => f(u, v));
    data[o] = 255 * (s[5] * .5 + s[4] * .3 + s[3] * .2);
    data[o + 1] = 255 * (s[3] * .3 + s[2] * .4 + s[4] * .3);
    data[o + 2] = 255 * (s[0] * .5 + s[1] * .3 + s[2] * .2);
    data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

const ROAD_TILE = ASPHALT * 4;                 // metres of road per texture repeat
function roadTexture() {
  return canvas(1024, 2048, (g, w, h) => {
    const r = mulberry(5), px = w / (ASPHALT * 2), X = d => (d + ASPHALT) * px;
    g.fillStyle = '#5b5855'; g.fillRect(0, 0, w, h);
    for (const d of [-2.7, -1.0, 1.0, 2.7]) {  // worn wheel tracks
      const q = g.createLinearGradient(X(d - .5), 0, X(d + .5), 0);
      q.addColorStop(0, 'rgba(38,36,35,0)'); q.addColorStop(.5, 'rgba(38,36,35,.32)'); q.addColorStop(1, 'rgba(38,36,35,0)');
      g.fillStyle = q; g.fillRect(X(d - .5), 0, px, h);
    }
    for (let i = 0; i < 60000; i++) {
      const v = 60 + r() * 95; g.fillStyle = `rgba(${v},${v - 3},${v - 7},.42)`;
      g.fillRect(r() * w, r() * h, 1 + r() * 2.4, 1 + r() * 2.4);
    }
    const line = (d, wd, col) => { g.fillStyle = col; g.fillRect(X(d - wd / 2), 0, wd * px, h); };
    line(-.14, .11, '#c68a1c'); line(.14, .11, '#c68a1c');
    line(-LANE, .12, '#cfcbc2'); line(LANE, .12, '#cfcbc2');
    for (let i = 0; i < 9000; i++) {           // wear on the paint
      const d = [-.14, .14, -LANE, LANE][i % 4] + (r() - .5) * .14;
      g.fillStyle = 'rgba(84,80,76,.75)'; g.fillRect(X(d), r() * h, 1 + r() * 3, 1 + r() * 4);
    }
    g.lineCap = 'round';
    for (let i = 0; i < 9; i++) {              // tar-filled cracks
      let x = r() * w, y = r() * h, a = Math.PI / 2 + (r() - .5) * (i % 3 ? 1 : 2.8);
      g.strokeStyle = 'rgba(26,25,25,.85)'; g.lineWidth = 2.5 + r() * 4; g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 26; k++) { a += (r() - .5) * .8; x += Math.cos(a) * 15; y += Math.sin(a) * 15; g.lineTo(x, y); }
      g.stroke();
    }
    for (const x of [0, w]) {      // crumbling edge
      for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(${120 + r() * 40},${98 + r() * 30},70,.6)`; g.beginPath(); g.arc(x + (r() - .5) * 34 * r(), r() * h, 1 + r() * 5, 0, 7); g.fill(); }
    }
  });
}

const leafTexture = blossom => canvas(256, 256, (g, w) => {
  const r = mulberry(8); g.clearRect(0, 0, w, w);
  for (let i = 0; i < 95; i++) {
    const a = r() * 6.28, q = Math.sqrt(r()) * 104, l = 92 + r() * 90;
    g.save(); g.translate(128 + Math.cos(a) * q, 128 + Math.sin(a) * q); g.rotate(r() * 6.28);
    g.fillStyle = blossom ? `rgb(${Math.min(255, l * 1.45)},${l * 1.08},${l * 1.18})` : `rgb(${l * .92},${l},${l * .42})`;
    g.beginPath(); g.ellipse(0, 0, 14 + r() * 7, 6 + r() * 3, 0, 0, 6.3); g.fill(); g.restore();
  }
}, { repeat: false });

const signTexture = type => canvas(256, 256, (g, w) => {
  g.fillStyle = '#e2a312'; g.fillRect(0, 0, w, w); g.fillStyle = g.strokeStyle = '#15130f';
  if (type === 'speed') {
    g.lineWidth = 7; g.strokeRect(12, 12, w - 24, w - 24); g.textAlign = 'center';
    g.font = '900 122px Arial, sans-serif'; g.fillText('25', 128, 142); g.font = '900 52px Arial, sans-serif'; g.fillText('M.P.H.', 128, 210);
    return;
  }
  const flip = type === 'left' || type === 'chevL';
  if (flip) { g.translate(w, 0); g.scale(-1, 1); }
  if (type.startsWith('chev')) {
    g.beginPath(); for (const [x, y] of [[50, 12], [130, 12], [212, 128], [130, 244], [50, 244], [130, 128]]) g.lineTo(x, y); g.fill();
  } else {                                     // drawn upright; the plate itself is a diamond
    g.translate(128, 128); g.rotate(-Math.PI / 4); g.lineWidth = 7; g.strokeRect(-150, -150, 300, 300);
    g.lineWidth = 24; g.beginPath(); g.moveTo(-26, 84); g.lineTo(-26, 6); g.quadraticCurveTo(-26, -34, 22, -34); g.stroke();
    g.beginPath(); g.moveTo(18, -76); g.lineTo(82, -34); g.lineTo(18, 8); g.fill();
  }
}, { repeat: false });

// ---------------------------------------------------------------- sky

function makeSky(look) {
  const m = paint.gpu ? paint.gpu.sky(look) : new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, defines: { SKY: look.sky },
    uniforms: { sun: { value: look.sun }, haze: { value: look.haze }, time: { value: 0 }, ...look.sky === 3 && { top: { value: look.top }, mid: { value: look.mid }, glow: { value: look.glow }, dark: { value: look.cloud[0] }, lit: { value: look.cloud[1] }, cover: { value: new THREE.Vector2(...look.cover) }, disc: { value: look.disc } } },
    vertexShader: `varying vec3 v; void main(){ v = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p.xyww; }`,
    fragmentShader: `
      varying vec3 v; uniform vec3 sun, haze; uniform float time;
      #if SKY == 3
      uniform vec3 top, mid, glow, dark, lit, disc; uniform vec2 cover;
      #endif
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      ${AIR}
      float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.03+17.; a*=.5; } return s; }
      void main(){
        vec3 d = normalize(v); float y = max(d.y, 0.), c = max(dot(d, sun), 0.);
        #if SKY == 0
        vec3 col = mix(haze * 1.12, vec3(.13,.27,.52), 1. - exp(-y * 4.2));
        col += vec3(1.,.72,.40) * (pow(c, 7.) * .30 + pow(c, 60.) * .7);
        float disc = smoothstep(.99925, .9996, c);
        if (d.y > .015) {
          vec2 p = d.xz / (d.y + .14) * 1.25 + time * .004;
          float f = fbm(p * vec2(1.,1.5)), cover = smoothstep(.44, .70, f) * smoothstep(.015, .13, d.y);
          float lit = clamp((f - fbm((p + sun.xz * .22) * vec2(1.,1.5))) * 3.2 + .42, 0., 1.);
          vec3 cl = mix(vec3(.17,.20,.27), vec3(.92,.80,.67), lit) + vec3(1.2,.85,.5) * pow(c, 9.) * (1. - cover * .6);
          col = mix(col, cl, cover * .88); disc *= 1. - cover * .75;
        }
        gl_FragColor = vec4(col + vec3(26.,20.,12.) * disc, 1.);
        #elif SKY == 2                                                     // a clear morning, haze over the sea, thin high cloud
        vec3 col = mix(air(d, sun, haze), vec3(.085,.215,.50), 1. - exp(-y * 3.4)); col += vec3(1.,.86,.66) * (pow(c, 14.) * .14 + pow(c, 220.) * .9);
        float cover = 0.;
        if (d.y > .02) { vec2 p = d.xz / (d.y + .10) * .8 + time * .003; float f = fbm(p * vec2(.6, 2.1) + fbm(p * 2.) * .7); cover = smoothstep(.46, .92, f) * smoothstep(.02, .22, d.y); }
        col = mix(col, vec3(.86,.89,.93) + vec3(.5,.4,.25) * pow(c, 6.), cover * .62);
        gl_FragColor = vec4(col + vec3(40.,35.,27.) * smoothstep(.99930, .9996, c), 1.);
        #elif SKY == 3                                                     // by the sea, painted from this road's own colours
        vec3 col = mix(haze * 1.12, mid, 1. - exp(-y * 9.)); col = mix(col, top, 1. - exp(-y * 2.9)); col += glow * (pow(c, 5.) * .30 + pow(c, 40.) * .55);
        float clouds = 0.;
        if (d.y > .012) {
          vec2 p = d.xz / (d.y + .13) * 1.15 + time * .005; float f = fbm(p * vec2(1., 1.5)); clouds = smoothstep(cover.x, cover.y, f) * smoothstep(.012, .12, d.y);
          float l = clamp((f - fbm((p + sun.xz * .22) * vec2(1., 1.5))) * 3.2 + .45, 0., 1.); col = mix(col, mix(dark, lit, l) + glow * pow(c, 8.) * (1. - clouds * .6), clouds * .9);
        }
        gl_FragColor = vec4(col + disc * smoothstep(.99915, .99955, c) * (1. - clouds * .85), 1.);
        #else                                                              // dawn over ridge after ridge of mountains
        vec3 col = mix(vec3(.93,.62,.50), vec3(.26,.34,.56), 1. - exp(-y * 3.2)); col = mix(haze * 1.12, col, smoothstep(0., .20, d.y));
        col += vec3(1.,.55,.30) * (pow(c, 5.) * .30 + pow(c, 50.) * .8);
        vec2 p = d.xz / (d.y + .16) * vec2(.7, 1.5) + time * .003; float cover = smoothstep(.46, .78, fbm(p)) * smoothstep(.05, .25, d.y);
        col = mix(col, vec3(1.02,.74,.66) + vec3(.6,.3,.1) * pow(c, 6.), cover * .6); col += vec3(22.,14.,8.) * smoothstep(.9990, .9995, c) * (1. - cover);
        float a = atan(d.x, d.z);
        for (int k = 0; k < 4; k++) {
          float f = float(k), top = .205 - f * .052 + .11 * (fbm(vec2(a * (3.2 + f * 1.7) + f * 11., f * 3.)) - .5) + .012 * n(vec2(a * 60., f));
          vec3 ridge = mix(vec3(.60,.52,.60), vec3(.17,.22,.27), f / 3.); ridge = mix(ridge, haze * 1.12, smoothstep(.06, -.06, d.y - top + .10));
          col = mix(col, ridge, smoothstep(.0025, -.0025, d.y - top));
        }
        gl_FragColor = vec4(col, 1.);
        #endif
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), m);
  mesh.scale.setScalar(3000); mesh.frustumCulled = false; mesh.renderOrder = -1;
  return mesh;
}

// ---------------------------------------------------------------- land

const NEAR = [4.45, 5.1, 5.8, 6.5, 7.2, 8, 8.9, 9.9, 11, 12.3, 14, 16, 18.5, 21.5, 25, 29.5, 35, 41, 49, 59, 71, 86, 104, 126, 152, 184, 222];
const LEFT = [...NEAR, 270, 330, 420];

// Height of the land as drawn. The mesh is coarse far from the road, so props must sit
// on it rather than on the exact formula, or they float.
function drawnPoint(track, s, d) {
  const cols = d < 0 || track.wide ? LEFT : NEAR, a = Math.abs(d), sg = Math.sign(d);
  let i = 0; while (i < cols.length - 2 && cols[i + 1] < a) i++;
  const t = (a - cols[i]) / (cols[i + 1] - cols[i]), p = track.point(s, sg * cols[i]), q = track.point(s, sg * cols[i + 1]);
  return p.map((v, k) => v + (q[k] - v) * t);
}

// Where a guardrail stands: wherever the land falls away. [from, to, side]
function railsOf(track) {
  const out = []; for (const sd of [-1, 1]) { let from = null; for (let s = 0; s <= track.length; s += 2) { const on = s < track.length && track.edge(s, sd) === 'rail'; if (on && from === null) from = s; if (!on && from !== null) { out.push([from, s, sd]); from = null; } } } return out;
}

function ribbon(track, cols, s0, s1, ds, y, extra) {
  const rows = Math.round((s1 - s0) / ds) + 1, pos = [], uv = [], aux = [], idx = [];
  for (let i = 0; i < rows; i++) for (const d of cols) {
    const s = Math.min(s1, s0 + i * ds), [x, z] = track.plan(s, d);
    pos.push(x, y(s, d, x, z), z); uv.push((d + ASPHALT) / (2 * ASPHALT), s / ROAD_TILE); aux.push(extra ? extra(s, d) : 0);
  }
  const n = cols.length;
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < n - 1; j++) {   // cols run left to right
    const a = i * n + j, b = a + n; idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('verge', new THREE.Float32BufferAttribute(aux, 1));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

const BUMP = `
  vec3 bumped(vec3 n, vec3 p, float height){
    vec3 dx = dFdx(p), dy = dFdy(p); float hx = dFdx(height), hy = dFdy(height);
    vec3 r1 = cross(dy, n), r2 = cross(n, dx); float det = dot(dx, r1);
    return normalize(abs(det) * n - sign(det) * (hx * r1 + hy * r2));
  }`;

// rock (dark, light), grass (dark, light), scrub, gravel, and what lies near the water
const SOIL = {
  coast: ['vec3(.25,.155,.085)', 'vec3(.50,.365,.235)', 'vec3(.30,.195,.070)', 'vec3(.56,.415,.175)', 'vec3(.115,.120,.045)', 'vec3(.40,.315,.225)'],
  sunset: ['vec3(.20,.115,.075)', 'vec3(.46,.30,.20)', 'vec3(.21,.155,.055)', 'vec3(.47,.36,.15)', 'vec3(.085,.105,.040)', 'vec3(.38,.29,.21)', 'vec3(.56,.43,.30)'],
  island: ['vec3(.10,.085,.070)', 'vec3(.31,.27,.21)', 'vec3(.045,.105,.022)', 'vec3(.16,.27,.06)', 'vec3(.022,.070,.018)', 'vec3(.42,.36,.27)', 'vec3(.80,.70,.52)'],
  cliffs: ['vec3(.075,.076,.075)', 'vec3(.31,.295,.27)', 'vec3(.050,.105,.025)', 'vec3(.17,.27,.07)', 'vec3(.125,.085,.060)', 'vec3(.25,.235,.21)', 'vec3(.055,.056,.050)'],
  mountain: ['vec3(.105,.110,.105)', 'vec3(.31,.31,.29)', 'vec3(.055,.085,.030)', 'vec3(.17,.215,.075)', 'vec3(.030,.060,.028)', 'vec3(.23,.215,.195)'],
};
function landMaterial(noiseTex, id, rockOnly = false) {
  const [rockA, rockB, grassA, grassB, scrub, gravel, low] = SOIL[id];
  const m = new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: .55 });
  m.onBeforeCompile = sh => {
    sh.uniforms.nz = { value: noiseTex };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute float verge; varying float vVerge; varying vec3 vP; varying vec3 vN;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
      vec4 lp = vec4(transformed, 1.); vec3 ln = objectNormal;
      #ifdef USE_INSTANCING
        lp = instanceMatrix * lp; ln = mat3(instanceMatrix) * ln;
      #endif
      vP = (modelMatrix * lp).xyz; vN = normalize(mat3(modelMatrix) * ln); vVerge = ${rockOnly ? '0.' : 'verge'};`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D nz; varying float vVerge; varying vec3 vP; varying vec3 vN; float gH; ${BUMP}
      vec3 tri(float s, vec3 w){ return texture2D(nz, vP.zy*s).rgb*w.x + texture2D(nz, vP.xz*s).rgb*w.y + texture2D(nz, vP.xy*s).rgb*w.z; }`)
      .replace('#include <map_fragment>', `
        vec3 w = pow(abs(normalize(vN)), vec3(4.)); w /= w.x + w.y + w.z;
        vec3 a = tri(.021, w), b = tri(.13, w), c = tri(.55, w);
        float steep = ${rockOnly ? '1.' : 'smoothstep(.80, .60, normalize(vN).y + (b.g - .5) * .35)'};
        float strata = sin(vP.y * 2.6 + a.b * 14. + b.g * 5.) * .5 + .5;
        ${low ? `// high cliffs: broad beds of rock, and dark cracks and stains running down them. Thin layers only show close by
        float thin = 1. - smoothstep(18., 60., length(vViewPosition)); float bed = sin(vP.y * .38 + a.b * 7. + a.r * 3.) * .5 + .5; strata = mix(smoothstep(.25, .75, bed), strata, thin * .5);
        vec3 q = vec3(vP.x, vP.y * .13, vP.z); float crack = texture2D(nz, q.zy * .06).g * w.x + texture2D(nz, q.xy * .06).g * w.z + b.r * w.y; c.r = mix(c.r, smoothstep(.2, .7, crack), .55 * (1. - w.y));` : ''}
        vec3 rock = mix(${rockA}, ${rockB}, b.g * .55 + strata * .32 + a.b * .2) * (.62 + .75 * c.r);
        vec3 grass = mix(${grassA}, ${grassB}, b.g * .7 + a.b * .45) * (.6 + .8 * c.g);
        vec3 scrub = ${scrub} * (.6 + .9 * c.g);
        grass = mix(grass, scrub, smoothstep(.55, .68, a.g * .55 + b.b * .5) * (1. - vVerge));
        vec3 gravel = ${gravel} * (.55 + .9 * c.r);
        vec3 col = mix(mix(grass, rock, steep), gravel, vVerge);
        ${low && !rockOnly ? `col = mix(col, ${low} * (.75 + .4 * c.r) * mix(.55, 1., smoothstep(.1, 1.1, vP.y)), smoothstep(4.6, 3.1, vP.y + (b.g - .5) * 2.2));` : ''}
        gH = c.r * .02 + c.g * .055 + b.g * .30 * (steep + .2);
        diffuseColor.rgb = col;`)
      .replace('#include <normal_fragment_maps>', `
        float fade = 1. - smoothstep(9., 75., length(vViewPosition));
        normal = bumped(normal, -vViewPosition, gH * fade * (1. - .6 * vVerge));`);
  };
  m.customProgramCacheKey = () => 'land' + id + rockOnly; if (paint.gpu) paint.gpu.land(m, noiseTex, SOIL[id], rockOnly);
  return m;
}

// ---------------------------------------------------------------- assembly

// Builds the road's surroundings into scene. dispose() takes them all away again. extra: this road's own models.
export function buildWorld(outer, renderer, track, props, models, extra, lite = false) {
  const look = LOOKS[track.id], scene = new THREE.Group(); outer.add(scene);
  if (lite) props = { ...props, grass: props.grass.filter((g, i) => i % 5 < 3), ...props.palms && { oaks: props.oaks.filter((o, i) => i % 2) } };
  const nz = noiseTexture(), world = { update: null }, L = track.length;
  const sky = makeSky(look); scene.add(sky);
  const envScene = new THREE.Scene(); const envSky = makeSky(look); envSky.scale.setScalar(50); envScene.add(envSky);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 24).rotateX(-Math.PI / 2).translate(0, -4, 0), new THREE.MeshBasicMaterial({ color: look.ground })); envScene.add(ground);
  const pm = new (paint.gpu ?? THREE).PMREMGenerator(renderer), env = pm.fromScene(envScene, .02); pm.dispose(); envScene.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  outer.environment = env.texture; outer.environmentIntensity = look.ambient; outer.fog = new THREE.FogExp2(look.haze, look.fog); renderer.toneMappingExposure = look.exposure; outer.fogNode = paint.gpu && track.real ? paint.gpu.haze(look) : null;

  const sun = new THREE.DirectionalLight(look.light, look.power);
  sun.castShadow = true; sun.shadow.mapSize.setScalar(lite ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 46, bottom: -46, near: 1, far: 420 });
  sun.shadow.bias = -.0004; sun.shadow.normalBias = .05;
  scene.add(sun, sun.target); const fit = paint.gpu?.shadows(sun);

  // land, cut into chunks so what is behind you is skipped
  const land = track.real ? null : landMaterial(nz, track.id), CH = 160;
  const seaside = [];                        // the land on the sea side, for the map of the sea bed
  const verge = (s, d) => 1 - smooth(6.0, 7.6, Math.abs(d) + noise(s * .4, d) * .6);
  if (land) for (let s = 0; s < L; s += CH) {
    const e = Math.min(L, s + CH);
    if (track.wide) land.side = THREE.DoubleSide;
    for (const cols of [LEFT.map(d => -d).reverse(), track.wide ? LEFT : NEAR]) {
      const m = new THREE.Mesh(ribbon(track, cols, s, e, 2.5, track.landY, verge), land);
      m.receiveShadow = true; m.castShadow = cols === NEAR || track.wide; scene.add(m); if (cols !== NEAR) seaside.push(m);
    }
  }

  // road
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTexture(), roughness: .74, envMapIntensity: .8 });
  roadMat.customProgramCacheKey = () => 'road' + (track.real && track.id);
  roadMat.onBeforeCompile = sh => {
    sh.uniforms.nz = { value: nz }; if (track.real) wetRoad(sh, track.land, extra.maps, look);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D nz; ${BUMP}`)
      .replace('#include <roughnessmap_fragment>', `float grit = texture2D(nz, vMapUv * vec2(4., 8.)).r;
        float roughnessFactor = roughness * (.72 + .5 * grit);
        diffuseColor.rgb *= .8 + .4 * texture2D(nz, vMapUv * vec2(.35, .23)).b;`)
      .replace('#include <normal_fragment_maps>', `normal = bumped(normal, -vViewPosition, grit * .012 * (1. - smoothstep(6., 40., length(vViewPosition))));`);
  };
  if (paint.gpu) paint.gpu.road(roadMat, nz, track.real && { near: track.land.near, maps: extra.maps });
  const roadCols = Array.from({ length: 13 }, (_, i) => -ASPHALT + i * ASPHALT / 6);
  for (let s = 0; s < L; s += CH) {
    const m = new THREE.Mesh(ribbon(track, roadCols, s, Math.min(L, s + CH), 2, (q, d) => track.roadY(q) - .0022 * d * d), roadMat);
    m.receiveShadow = true; scene.add(m);
  }

  // sea
  const seaN = nz.clone(); seaN.needsUpdate = true;
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(track.real ? 60000 : 9000, track.real ? 60000 : 9000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: look.sea, roughness: .24, metalness: 0, envMapIntensity: 1.1 }));
  const seaTime = { value: 0 }, bed = look.water ? seaBed(renderer, seaside, lite ? 1024 : 2048) : null;
  sea.material.onBeforeCompile = sh => {
    sh.uniforms.nz = { value: seaN }; sh.uniforms.time = seaTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <project_vertex>', '#include <project_vertex>\nvP = (modelMatrix * vec4(transformed,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D nz; uniform float time; varying vec3 vP;
      float wave(vec2 p){ return texture2D(nz, p*.006 + time*.004).g + texture2D(nz, p.yx*.017 - time*.007).g*.55 + texture2D(nz, p*.05 + time*.012).r*.22; }`)
      .replace('#include <normal_fragment_maps>', `
        float e = 1.5, w0 = wave(vP.xz), amp = 3.2 / (1. + length(vViewPosition) * .0022);
        vec3 wn = normalize(vec3((w0 - wave(vP.xz + vec2(e,0.))) * amp, 1., (w0 - wave(vP.xz + vec2(0.,e))) * amp));
        normal = normalize((viewMatrix * vec4(wn, 0.)).xyz);`);
    if (bed) surf(sh, bed, look.water);
    if (track.real) {                          // open water to the horizon, where it takes the colour of the sky
      Object.assign(sh.uniforms, { sunDir: { value: look.sun }, hazeCol: { value: look.haze } }); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec3 sunDir, hazeCol; ${AIR}`)
        .replace('#include <fog_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, air(vP - cameraPosition, sunDir, hazeCol), smoothstep(200., 12000., vFogDepth) * .97);');
    }
  };
  sea.material.customProgramCacheKey = () => 'sea' + track.real + !!bed; if (paint.gpu) paint.gpu.sea(sea.material, seaN, look, bed, track.real);
  scene.add(sea);

  // helpers for scattered things, grouped by stretch of road for culling
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4(), V = new THREE.Vector3(), Sc = new THREE.Vector3();
  function scatter(list, parts, { size = 240, sink = 0, cast = true, align = false, vary = 0 } = {}) {
    const groups = new Map(), made = [];
    for (const p of list) { const k = Math.floor(p.s / size); (groups.get(k) ?? groups.set(k, []).get(k)).push(p); }
    const col = new THREE.Color(), r = mulberry(12);
    for (const g of groups.values()) {
      const meshes = parts.map(([geo, mat]) => new THREE.InstancedMesh(geo, mat, g.length));
      g.forEach((p, i) => {
        q.setFromAxisAngle(up, align ? track.heading(p.s) : p.yaw);
        const [x, y, z] = p.x !== undefined ? [p.x, p.y, p.z] : track.real ? track.point(p.s, p.d) : drawnPoint(track, p.s, p.d);
        M.compose(V.set(x, y - sink * p.scale, z), q, Sc.set(p.scale, p.scale * (p.tall ?? 1), p.scale));
        const v = 1 - vary * r(); col.setRGB(v, v, v * (1 - vary * .3 * r()));
        for (const m of meshes) { m.setMatrixAt(i, M); if (vary) m.setColorAt(i, col); }
      });
      for (const m of meshes) { m.castShadow = cast; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); made.push(m); }
    }
    return made;
  }

  // oaks (from Blender)
  const leafMat = new THREE.MeshStandardMaterial({ map: leafTexture(track.id === 'mountain'), color: look.leaf?.[0] ?? (track.id === 'mountain' ? 0xf3b7c6 : 0xb9bd78), alphaTest: .45, side: THREE.DoubleSide, roughness: .85, emissive: look.leaf?.[1] ?? (track.id === 'mountain' ? 0x2c1119 : 0x141a04), envMapIntensity: .7 });
  leafMat.onBeforeCompile = sh => {            // light leaf cards by the canopy's shape, not by which side faces you
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/float faceDirection = [^;]+;/, 'float faceDirection = 1.0;'));
  };
  if (paint.gpu) paint.gpu.leaf(leafMat);
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x6d5a48, roughness: 1 });
  const shaded = m => track.real ? inShade(m, track.land, extra.maps) : m; shaded(leafMat); shaded(barkMat);
  const oak = kind => { const parts = []; models.oaks.getObjectByName('oak' + kind).traverse(o => { if (o.isMesh) parts.push([o.geometry, o.material.name === 'leaf' ? leafMat : barkMat]); }); return parts; };
  const wild = track.real ? canyon({ scene, track, maps: extra.maps, look, nz, scatter, oak, lite }) : null;
  if (wild) {                                  // the verge, finer than the hills and laid over them
    world.rockMat = wild.stone; const cols = [4.45, 5.1, 5.8, 6.5, 7, 7.5, 8, 8.6, 9.3, 10], y = (s, d, x, z) => track.land.ground(x, z) - (Math.abs(d) > 9.9 ? .5 : 0);
    for (let s = 0; s < L; s += CH) for (const c of [cols.map(d => -d).reverse(), cols]) { const m = new THREE.Mesh(ribbon(track, c, s, Math.min(L, s + CH), 1, y), wild.near); m.receiveShadow = true; scene.add(m); }
  }
  for (const kind of [0, 1]) {
    const parts = []; models.oaks.getObjectByName('oak' + kind).traverse(o => { if (o.isMesh) parts.push([o.geometry, o.material.name === 'leaf' ? leafMat : barkMat]); });
    scatter(props.oaks.filter(o => o.kind === kind), parts, { vary: .35, sink: .1 });
    const rocks = []; models.rocks.getObjectByName('rock' + kind).traverse(o => { if (o.isMesh) rocks.push([o.geometry, world.rockMat ??= landMaterial(nz, track.id, true)]); });
    scatter(props.rocks.filter(o => o.kind === kind), rocks, { sink: .12 }); if (props.stacks) scatter(props.stacks.filter(o => o.kind === kind), rocks, { sink: .1, size: 500 });
  }

  // dry grass
  const gp = [], gc = [], gn = [], rr = mulberry(21);
  for (let i = 0; i < 13; i++) {
    const a = rr() * 6.28, R = rr() * .30, x = Math.cos(a) * R, z = Math.sin(a) * R, h = .32 + rr() * .55, w = .018 + rr() * .016, t = rr() * 3.14, lx = (rr() - .5) * .5, lz = (rr() - .5) * .5;
    const cx = Math.cos(t) * w, cz = Math.sin(t) * w;
    gp.push(x - cx, -.05, z - cz, x + cx, -.05, z + cz, x + lx * h, h, z + lz * h);
    const k = .8 + rr() * .5; gc.push(.26 * k, .16 * k, .05 * k, .26 * k, .16 * k, .05 * k, .86 * k, .62 * k, .27 * k);
    for (let j = 0; j < 3; j++) gn.push(.1, 1, .1);
  }
  const grassGeo = new THREE.BufferGeometry();
  grassGeo.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); grassGeo.setAttribute('color', new THREE.Float32BufferAttribute(gc, 3)); grassGeo.setAttribute('normal', new THREE.Float32BufferAttribute(gn, 3));
  const grassMat = new THREE.MeshStandardMaterial({ color: look.grass ?? (track.id === 'mountain' ? 0x7d9a5c : 0xffffff), vertexColors: true, side: THREE.DoubleSide, roughness: 1, envMapIntensity: .6 });
  grassMat.onBeforeCompile = leafMat.onBeforeCompile; grassMat.customProgramCacheKey = leafMat.customProgramCacheKey; if (paint.gpu) paint.gpu.leaf(grassMat);
  scatter(props.grass, [[grassGeo, grassMat]], { size: 90, cast: false, vary: .3 });
  let thick = null;
  if (paint.gpu) {                             // room for much more of it: every tuft gets a patch of finer grass, drawn only near you
    const more = [], g = mulberry(77), mat = paint.gpu.breeze(grassMat.clone(), 95);
    for (const p of props.grass) for (let i = 0; i < 7; i++) {
      const s = p.s + (g() - .5) * 2.6, a = Math.abs(p.d), d = Math.max(5.3, a < 7.4 ? Math.min(7.4, a + (g() - .5) * 2.4) : a + (g() - .5) * 3); if (s > 0 && s < L - 1) more.push({ s, d: Math.sign(p.d) * d, yaw: g() * 6.28, scale: .35 + g() * .5 });
    }
    thick = scatter(more, [[grassGeo, mat]], { size: 45, cast: false, vary: .4 }); for (const m of thick) m.layers.set(1);
  }

  // guardrail
  const steel = new THREE.MeshStandardMaterial({ color: 0x9a9890, metalness: .75, roughness: .42, side: THREE.DoubleSide }); shaded(steel);
  const prof = [[0, .42], [-.05, .49], [0, .575], [-.05, .66], [0, .73]];
  for (const [from, to, side] of track.real ? ['left', 'right'].flatMap(k => COURSES[track.id].line.rails[k].map(([a, b]) => [a, Math.min(b, L), k === 'left' ? -1 : 1])) : track.wide ? railsOf(track) : [[0, L, -1]]) {
    const rows = Math.floor((to - from) / 2), rp = [], ri = [];
    for (let i = 0; i <= rows; i++) for (const [o, h] of prof) { const s = from + i * 2, [x, z] = track.plan(s, side < 0 ? -RAIL + o : BANK + .2 - o); rp.push(x, track.roadY(s) - .1 + h, z); }
    for (let i = 0; i < rows; i++) for (let j = 0; j < 4; j++) { const a = i * 5 + j, b = a + 5; ri.push(a, a + 1, b, b, a + 1, b + 1); }
    const rail = new THREE.BufferGeometry(); rail.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rail.setIndex(ri); rail.computeVertexNormals();
    const railMesh = new THREE.Mesh(rail, steel); railMesh.castShadow = railMesh.receiveShadow = true; railMesh.frustumCulled = false; scene.add(railMesh);
  }
  const timber = shaded(new THREE.MeshStandardMaterial({ color: 0x5b4331, roughness: 1 }));
  scatter(props.posts, [[new THREE.BoxGeometry(.15, 1, .17).translate(0, .22, 0), timber]], { align: true });

  // power line
  const pole = new THREE.CylinderGeometry(.11, .16, 10, 8).translate(0, 4.6, 0), arm = new THREE.BoxGeometry(2.3, .13, .11).translate(0, 8.9, 0);
  scatter(props.poles, [[pole, timber], [arm, timber]], { align: true });
  const wp = [], tips = props.poles.map(p => { const [x, y, z] = track.point(p.s, p.d), h = track.heading(p.s); return [-1, 0, 1].map(o => [x + Math.cos(h) * o, y + 9.05, z - Math.sin(h) * o]); });
  for (let i = 0; i < tips.length - 1; i++) for (let k = 0; k < 3; k++) for (let j = 0; j < 10; j++) for (const t of [j / 10, (j + 1) / 10]) {
    const a = tips[i][k], b = tips[i + 1][k]; wp.push(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 3.2 * t * (1 - t), a[2] + (b[2] - a[2]) * t);
  }
  if (wp.length) scene.add(paint.gpu ? paint.gpu.wires(wp, 0x1c1a18) : new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)), new THREE.LineBasicMaterial({ color: 0x1c1a18 })));

  // road signs
  const mats = {}, postGeo = new THREE.BoxGeometry(.09, 2.3, .09).translate(0, 1.0, 0);
  for (const g of props.signs) {
    const mat = mats[g.type] ??= new THREE.MeshStandardMaterial({ map: signTexture(g.type), roughness: .5, side: THREE.DoubleSide });
    const o = new THREE.Group(), [x, y, z] = track.point(g.s, g.d);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(.78, g.type.startsWith('chev') ? .92 : .78), mat); plate.position.set(0, 1.95, .06);
    if (g.type === 'right' || g.type === 'left') { plate.rotation.z = Math.PI / 4; plate.position.y = 2.1; }
    const post = new THREE.Mesh(postGeo, timber); plate.castShadow = post.castShadow = true;
    o.add(plate, post); o.position.set(x, y, z); o.rotation.y = track.heading(g.s) + Math.PI; scene.add(o);
  }

  // finish banner
  {
    const s = track.finish, g = new THREE.Group(), [x, z] = track.plan(s, 0);
    const cloth = canvas(1024, 128, (c, w, h) => {
      c.fillStyle = '#efe9dc'; c.fillRect(0, 0, w, h); c.fillStyle = '#16130f';
      for (let i = 0; i < 64; i++) for (let j = 0; j < 8; j++) if ((i + j) % 2 && (i < 14 || i > 49)) c.fillRect(i * 16, j * 16, 16, 16);
      c.font = '900 104px Arial, sans-serif'; c.textAlign = 'center'; c.fillText('FINISH', w / 2, 101);
    }, { repeat: false });
    const b = new THREE.Mesh(new THREE.PlaneGeometry(10.6, 1.3), new THREE.MeshStandardMaterial({ map: cloth, side: THREE.DoubleSide, roughness: .9 })); b.position.y = 4.7;
    for (const e of [-5.35, 5.35]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, 6.4, 8), steel); p.position.set(e, 2.4, 0); p.castShadow = true; g.add(p); }
    b.castShadow = true; g.add(b); g.position.set(x, track.roadY(s), z); g.rotation.y = track.heading(s) + Math.PI; scene.add(g);
  }

  const more = track.id === 'mountain' ? mountain({ scene, track, props, extra, scatter, lite }) : look.water ? shore({ scene, track, props, extra, scatter, look, leafy: leafMat.onBeforeCompile, rock: () => landMaterial(nz, track.id, true), ribbon, courses: COURSES[track.id], dim: x => { outer.environmentIntensity = look.ambient * x; } }) : null;

  sky.userData.moves = sea.userData.moves = true; const rest = paint.gpu?.still(scene);
  world.update = (t, focus, s, camera) => {
    if (paint.gpu) { paint.gpu.now.value = t; rest(focus, outer.environmentIntensity); fit(camera); camera.layers.enable(1); for (const m of thick) m.visible = m.boundingSphere.center.distanceTo(focus) < 95 + m.boundingSphere.radius; }
    more?.(t, focus, s); wild?.update(focus);
    sky.position.copy(focus); if (!paint.gpu) sky.material.uniforms.time.value = t; seaTime.value = t; sea.position.set(focus.x, track.id === 'mountain' ? focus.y - 70 : 0, focus.z);      // on the mountain it is the top of the mist, far below
    const step = 92 / sun.shadow.mapSize.x * 8;                // move the shadow box in whole steps so edges do not crawl
    sun.target.position.set(Math.round(focus.x / step) * step, Math.round(focus.y / step) * step, Math.round(focus.z / step) * step);
    sun.position.copy(sun.target.position).addScaledVector(look.sun, 200);
  };
  world.look = look;
  world.dispose = () => {
    outer.remove(scene); env.dispose(); bed?.dispose(); fit?.off(); sun.dispose();
    scene.traverse(o => { if (o.isInstancedMesh) o.dispose(); o.geometry?.dispose(); for (const m of [o.material ?? []].flat()) { m.map?.dispose(); m.dispose(); } }); nz.dispose(); seaN.dispose();
  };
  return world;
}

// Bright paint and lamps you can see from far off: a car has to be noticed two or three seconds before you meet it.
const PAINT = [0xffc21f, 0xe02a1c, 0x2a8df0, 0xf6f3ea], dot = (() => { let t; return () => t ??= canvas(64, 64, (g, w) => { const r = g.createRadialGradient(32, 32, 1, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.18, 'rgba(255,255,255,.75)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); }, { repeat: false }); })();
export function makeCar(model, tint) {
  const car = model.clone(true), own = []; const mine = (o, f) => { o.material = o.material.clone(); own.push(o.material); f(o.material); };
  car.traverse(o => {
    if (!o.isMesh) return; const n = o.material.name;
    o.castShadow = o.receiveShadow = true;
    if (n === 'paint') mine(o, m => { m.color.set(PAINT[tint]); m.emissive.set(PAINT[tint]); m.emissiveIntensity = .16; m.metalness = 0; });
    if (n === 'wood') mine(o, m => { m.color.set(PAINT[tint]).multiplyScalar(.62); });
    if (n === 'headlight') mine(o, m => { m.emissive.set(0xfff0cc); m.emissiveIntensity = 3; });
    if (n === 'taillight') mine(o, m => { m.emissive.set(0xff1808); m.emissiveIntensity = 2.2; });
  });
  const lamps = [[-.72, 2.6, 1], [.72, 2.6, 1], [-.76, -2.6, 0], [.76, -2.6, 0]].map(([x, z, front]) => {
    const m = new THREE.SpriteMaterial({ map: dot(), color: front ? new THREE.Color(3, 2.7, 2.1) : new THREE.Color(2.6, .12, .05), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }); own.push(m);
    const s = new THREE.Sprite(m); s.position.set(x, .75, z); s.userData.front = front; car.add(s); return s;
  });
  // back: are we looking at its tail? Lamps keep a size you can see, however far the car is
  car.userData.seen = (away, back) => { for (const s of lamps) { s.visible = !!s.userData.front !== back; s.scale.setScalar((s.userData.front ? 1 : .7) * Math.max(.55, away * .017)); } };
  car.userData.dispose = () => { for (const m of own) m.dispose(); };
  return car;
}

// A red arrow that floats over the car you are about to hit, and shows through whatever is in the way.
export function makeWarning() {
  const map = canvas(128, 128, g => { g.lineJoin = 'round'; g.beginPath(); g.moveTo(16, 18); g.lineTo(112, 18); g.lineTo(64, 106); g.closePath(); g.lineWidth = 16; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#e8201a'; g.fill(); g.fillStyle = '#fff'; g.fillRect(58, 28, 12, 34); g.beginPath(); g.arc(64, 76, 7, 0, 7); g.fill(); }, { repeat: false });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false, toneMapped: false, fog: false })); s.material.color.setScalar(1.6); s.center.set(.5, -.75); s.renderOrder = 9; s.visible = false; return s;
}

// A glowing blue canister floating over the road, with a ring of light under it.
export function makeCan() {
  const g = new THREE.Group(), glow = new THREE.MeshStandardMaterial({ color: 0x1a8cff, emissive: 0x1fa8ff, emissiveIntensity: 2.2, roughness: .3 }), metal = new THREE.MeshStandardMaterial({ color: 0xe8edf2, roughness: .35, metalness: .6 });
  const spin = new THREE.Group(); spin.name = 'spin'; spin.position.y = .62; spin.rotation.z = .3;
  const part = (r, h, y, m) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 20), m); o.position.y = y; o.castShadow = true; spin.add(o); };
  part(.17, .46, 0, glow); part(.18, .05, .15, metal); part(.18, .05, -.15, metal); part(.07, .12, .28, metal);
  const ring = new THREE.Mesh(new THREE.RingGeometry(.42, .55, 36), new THREE.MeshBasicMaterial({ color: 0x4fc3ff, transparent: true, opacity: .7, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = .03;
  g.add(spin, ring); return g;
}

// A wooden ramp, its foot at the origin: planks across a frame, with a painted lip you can see from far away.
export function makeRamp({ long, tall, wide }) {
  const g = new THREE.Group(), grain = canvas(256, 256, (c, w) => { c.fillStyle = '#b98d5c'; c.fillRect(0, 0, w, w); for (let i = 0; i < 420; i++) { const y = Math.random() * w; c.strokeStyle = `rgba(${Math.random() < .5 ? '82,52,26' : '224,188,140'},${.05 + Math.random() * .14})`; c.lineWidth = .5 + Math.random() * 1.6; c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(80, y + Math.random() * 6 - 3, 170, y + Math.random() * 6 - 3, w, y); c.stroke(); } for (let i = 0; i < 5; i++) { c.fillStyle = 'rgba(70,42,20,.35)'; c.beginPath(); c.ellipse(Math.random() * w, Math.random() * w, 7, 3, 0, 0, 7); c.fill(); } });
  grain.colorSpace = THREE.SRGBColorSpace;
  const wood = [0xffffff, 0xe6d5bd, 0xd2bb9b].map(color => new THREE.MeshStandardMaterial({ map: grain, color, roughness: .82 })), red = new THREE.MeshStandardMaterial({ map: grain, color: 0xff5a2a, roughness: .7, emissive: 0xff3a10, emissiveIntensity: .12 }), up = Math.atan2(tall, long), n = 15, step = Math.hypot(long, tall) / n;
  const box = (w, h, l, m, x, y, z, rx = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = o.receiveShadow = true; g.add(o); };
  for (let i = 0; i < n; i++) { const t = (i + .5) / n; box(wide * 2 + (i * 7 % 3 - 1) * .03, .045, step - .014, i >= n - 2 || i === n - 5 ? red : wood[i * 5 % 3], 0, tall * t - .022, long * t, -up); }
  for (const x of [-wide + .10, 0, wide - .10]) box(.07, .10, Math.hypot(long, tall) - .1, wood[2], x, tall / 2 - .085, long / 2, -up);      // what the planks lie on
  for (const z of [.45, .72, .97]) { const y = tall * z - .10; for (const x of [-wide + .10, wide - .10]) box(.08, y + .06, .08, wood[1], x, y / 2 - .03, long * z - .03); box(wide * 2 - .2, .06, .05, wood[2], 0, y * .45, long * z - .03); }
  return g;
}

// A name floating over a rider, the same size however far away they are.
export function makeLabel(text, colour) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96; const g = c.getContext('2d');
  g.font = '700 52px "Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const w = Math.min(500, g.measureText(text).width + 74);
  g.fillStyle = 'rgba(12,9,5,.8)'; g.beginPath(); g.roundRect(256 - w / 2, 10, w, 76, 20); g.fill();
  g.fillStyle = colour; g.beginPath(); g.arc(256 - w / 2 + 30, 48, 11, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillText(text, 272, 51, 420);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, sizeAttenuation: false, toneMapped: false })); s.material.color.setScalar(2.4); s.scale.set(.37, .069, 1);   // brighter than white: the tone curve dims it again
  s.position.y = 2.12; s.renderOrder = 5; return s;
}

// Flame out of the back of the board. set(0..1) sizes it. outer, inner: its colours, brighter than 1 to glow.
export function makeFlame(outer = [.15, .75, 2.4], inner = [1.6, 2.2, 3]) {
  const g = new THREE.Group(), cone = (r, len, col, op) => { const geo = new THREE.ConeGeometry(r, len, 14, 1, true); geo.translate(0, len / 2, 0); geo.rotateX(-Math.PI / 2); return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); };
  g.add(cone(.13, 1.0, new THREE.Color(...outer), .75), cone(.07, .6, new THREE.Color(...inner), .9)); g.position.set(0, .1, -.46); g.visible = false;
  return { root: g, set(x) { g.visible = x > .01; g.scale.set(x, x, x * (.8 + Math.random() * .4)); } };
}
