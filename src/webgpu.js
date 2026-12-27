// The picture drawn with WebGPU: the same materials as the WebGL ones beside each thing, written in three.js's shading
// language, and what only this renderer gets: contact shadows, shadows all the way up the hill, and sunbeams.
import * as THREE from 'three';
import { WebGPURenderer, RenderPipeline, PMREMGenerator, RenderTarget, MeshBasicNodeMaterial, PhysicalLightingModel } from 'three/webgpu';
import { Fn, Loop, wgslFn, vec2, vec3, vec4, float, uniform, texture, attribute, uv, mix, smoothstep, step, clamp, pow, exp, max, min, abs, sin, dot, cross, sign, normalize, length, floor, fract, atan, select, dFdx, dFdy,
  positionWorld, positionView, positionLocal, positionGeometry, normalWorldGeometry, normalViewGeometry, normalView, negateOnBackSide, positionViewDirection, cameraPosition, cameraViewMatrix, cameraProjectionMatrix, modelViewMatrix,
  instanceIndex, hash, screenSize, screenCoordinate, rtt, renderGroup, materialColor, materialEmissive, diffuseColor, metalness, output, fog, pass, mrt, screenUV, builtinAOContext, BRDF_Lambert } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';

const now = uniform(0).setGroup(renderGroup);                                // the clock every moving thing follows
const col = c => uniform(new THREE.Color(c)), grey = c => dot(c, vec3(.33));
const triple = s => vec3(...s.slice(s.indexOf('(') + 1, -1).split(',').map(Number));      // 'vec3(.1,.2,.3)' as the WebGL side writes it
const toView = n => normalize(cameraViewMatrix.mul(vec4(n, 0)).xyz);

// ---------------------------------------------------------------- shared pieces
const fineX = wgslFn('fn fineX(v: f32) -> f32 { return dpdxFine(v); }'), fineY = wgslFn('fn fineY(v: f32) -> f32 { return - dpdyFine(v); }');      // from pixel to pixel, not from one 2 x 2 block to the next
const bumped = Fn(([n, high]) => {                     // dents from a height that changes from pixel to pixel
  const height = high.toVar(), dx = dFdx(positionView), dy = dFdy(positionView), r1 = cross(dy, n), r2 = cross(n, dx), det = dot(dx, r1);
  return normalize(abs(det).mul(n).sub(sign(det).mul(fineX(height).mul(r1).add(fineY(height).mul(r2)))));
});
const air = Fn(([dir, sun, haze]) => {                 // far things take the colour of the air in front of them, warmer towards the sun
  const c = max(dot(normalize(vec3(dir.x, max(dir.y, 0), dir.z)), sun), 0); return haze.add(vec3(.95, .74, .50).mul(pow(c, 4).mul(.16).add(pow(c, 24).mul(.22))));
});
const h2 = Fn(([p]) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453)));
const n2 = Fn(([p]) => { const i = floor(p).toVar(), f = fract(p).toVar(); f.assign(f.mul(f).mul(f.mul(-2).add(3))); return mix(mix(h2(i), h2(i.add(vec2(1, 0))), f.x), mix(h2(i.add(vec2(0, 1))), h2(i.add(vec2(1, 1))), f.x), f.y); });
const fbm = Fn(([at]) => { const p = vec2(at).toVar(), a = float(.5).toVar(), s = float(0).toVar(); Loop(5, () => { s.addAssign(a.mul(n2(p))); p.assign(p.mul(2.03).add(17)); a.mulAssign(.5); }); return s; });
const sides = (n, k) => { const w = pow(abs(n), vec3(k)); return w.div(w.x.add(w.y).add(w.z)); };
const tri = (t, s, w) => { const p = positionWorld; return texture(t, p.zy.mul(s)).rgb.mul(w.x).add(texture(t, p.xz.mul(s)).rgb.mul(w.y)).add(texture(t, p.xy.mul(s)).rgb.mul(w.z)); };

// ---------------------------------------------------------------- sky
function sky(look) {
  const sun = uniform(look.sun), haze = col(look.haze), m = new MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  const flat = cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(positionGeometry, 1))); m.vertexNode = vec4(flat.x, flat.y, flat.w, flat.w);
  m.colorNode = Fn(() => {
    const d = normalize(positionGeometry).toVar(), y = max(d.y, 0), c = max(dot(d, sun), 0).toVar(), disc = (a, b) => smoothstep(a, b, c), puff = (p, s) => fbm(p.mul(s));
    if (look.sky === 0) {
      const out = mix(haze.mul(1.12), vec3(.13, .27, .52), exp(y.mul(-4.2)).oneMinus()).add(vec3(1, .72, .40).mul(pow(c, 7).mul(.30).add(pow(c, 60).mul(.7))));
      const p = d.xz.div(max(d.y, 0).add(.14)).mul(1.25).add(now.mul(.004)).toVar(), s = vec2(1, 1.5), f = puff(p, s).toVar(), cover = smoothstep(.44, .70, f).mul(smoothstep(.015, .13, d.y)).toVar();
      const lit = clamp(f.sub(puff(p.add(sun.xz.mul(.22)), s)).mul(3.2).add(.42), 0, 1), cl = mix(vec3(.17, .20, .27), vec3(.92, .80, .67), lit).add(vec3(1.2, .85, .5).mul(pow(c, 9)).mul(cover.mul(.6).oneMinus()));
      return mix(out, cl, cover.mul(.88)).add(vec3(26, 20, 12).mul(disc(.99925, .9996)).mul(cover.mul(.75).oneMinus()));
    }
    if (look.sky === 2) {
      const out = mix(air(d, sun, haze), vec3(.085, .215, .50), exp(y.mul(-3.4)).oneMinus()).add(vec3(1, .86, .66).mul(pow(c, 14).mul(.14).add(pow(c, 220).mul(.9))));
      const p = d.xz.div(max(d.y, 0).add(.10)).mul(.8).add(now.mul(.003)).toVar(), f = fbm(p.mul(vec2(.6, 2.1)).add(fbm(p.mul(2)).mul(.7))), cover = smoothstep(.46, .92, f).mul(smoothstep(.02, .22, d.y));
      return mix(out, vec3(.86, .89, .93).add(vec3(.5, .4, .25).mul(pow(c, 6))), cover.mul(.62)).add(vec3(40, 35, 27).mul(disc(.99930, .9996)));
    }
    if (look.sky === 3) {
      const [dark, bright] = look.cloud.map(col), glow = col(look.glow); let out = mix(haze.mul(1.12), col(look.mid), exp(y.mul(-9)).oneMinus()); out = mix(out, col(look.top), exp(y.mul(-2.9)).oneMinus()).add(glow.mul(pow(c, 5).mul(.30).add(pow(c, 40).mul(.55))));
      const p = d.xz.div(max(d.y, 0).add(.13)).mul(1.15).add(now.mul(.005)).toVar(), s = vec2(1, 1.5), f = puff(p, s).toVar(), clouds = smoothstep(...look.cover, f).mul(smoothstep(.012, .12, d.y)).toVar();
      const l = clamp(f.sub(puff(p.add(sun.xz.mul(.22)), s)).mul(3.2).add(.45), 0, 1); out = mix(out, mix(dark, bright, l).add(glow.mul(pow(c, 8)).mul(clouds.mul(.6).oneMinus())), clouds.mul(.9));
      return out.add(col(look.disc).mul(disc(.99915, .99955)).mul(clouds.mul(.85).oneMinus()));
    }
    const out = mix(vec3(.93, .62, .50), vec3(.26, .34, .56), exp(y.mul(-3.2)).oneMinus()).toVar(); out.assign(mix(haze.mul(1.12), out, smoothstep(0, .20, d.y))); out.addAssign(vec3(1, .55, .30).mul(pow(c, 5).mul(.30).add(pow(c, 50).mul(.8))));
    const p = d.xz.div(max(d.y, 0).add(.16)).mul(vec2(.7, 1.5)).add(now.mul(.003)), cover = smoothstep(.46, .78, fbm(p)).mul(smoothstep(.05, .25, d.y)).toVar();
    out.assign(mix(out, vec3(1.02, .74, .66).add(vec3(.6, .3, .1).mul(pow(c, 6))), cover.mul(.6))); out.addAssign(vec3(22, 14, 8).mul(disc(.9990, .9995)).mul(cover.oneMinus()));
    const a = atan(d.x, d.z).toVar();
    for (let k = 0; k < 4; k++) {
      const top = fbm(vec2(a.mul(3.2 + k * 1.7).add(k * 11), k * 3)).sub(.5).mul(.11).add(.205 - k * .052).add(n2(vec2(a.mul(60), k)).mul(.012)), down = d.y.sub(top).toVar();
      out.assign(mix(out, mix(mix(vec3(.60, .52, .60), vec3(.17, .22, .27), k / 3), haze.mul(1.12), smoothstep(-.06, .06, down.add(.10)).oneMinus()), smoothstep(-.0025, .0025, down).oneMinus()));
    }
    return out;
  })();
  return m;
}

// ---------------------------------------------------------------- land and loose rocks
function land(m, nz, soil, rockOnly) {
  const [rockA, rockB, grassA, grassB, scrub, gravel] = soil.map(triple), low = soil[6] && triple(soil[6]), P = positionWorld, N = normalWorldGeometry, away = length(positionView);
  const w = sides(N, 4).toVar(), a = tri(nz, .021, w).toVar(), b = tri(nz, .13, w).toVar(), c0 = tri(nz, .55, w).toVar(), verge = rockOnly ? float(0) : attribute('verge', 'float');
  const steep = (rockOnly ? float(1) : smoothstep(.60, .80, N.y.add(b.g.sub(.5).mul(.35))).oneMinus()).toVar(); let strata = sin(P.y.mul(2.6).add(a.b.mul(14)).add(b.g.mul(5))).mul(.5).add(.5), cr = c0.r;
  if (low) {                                           // high cliffs: broad beds, dark cracks and stains running down
    const bed = sin(P.y.mul(.38).add(a.b.mul(7)).add(a.r.mul(3))).mul(.5).add(.5); strata = mix(smoothstep(.25, .75, bed), strata, smoothstep(18, 60, away).oneMinus().mul(.5));
    const q = vec3(P.x, P.y.mul(.13), P.z), crack = texture(nz, q.zy.mul(.06)).g.mul(w.x).add(texture(nz, q.xy.mul(.06)).g.mul(w.z)).add(b.r.mul(w.y)); cr = mix(cr, smoothstep(.2, .7, crack), w.y.oneMinus().mul(.55));
  }
  cr = cr.toVar(); const rock = mix(rockA, rockB, b.g.mul(.55).add(strata.mul(.32)).add(a.b.mul(.2))).mul(cr.mul(.75).add(.62));
  const grass = mix(mix(grassA, grassB, b.g.mul(.7).add(a.b.mul(.45))).mul(c0.g.mul(.8).add(.6)), scrub.mul(c0.g.mul(.9).add(.6)), smoothstep(.55, .68, a.g.mul(.55).add(b.b.mul(.5))).mul(verge.oneMinus()));
  let out = mix(mix(grass, rock, steep), gravel.mul(cr.mul(.9).add(.55)), verge);
  if (low && !rockOnly) out = mix(out, low.mul(cr.mul(.4).add(.75)).mul(mix(.55, 1, smoothstep(.1, 1.1, P.y))), smoothstep(3.1, 4.6, P.y.add(b.g.sub(.5).mul(2.2))).oneMinus());
  m.colorNode = out;
  const dent = cr.mul(.02).add(c0.g.mul(.055)).add(b.g.mul(.30).mul(steep.add(.2)));
  m.normalNode = bumped(negateOnBackSide(normalViewGeometry), dent.mul(smoothstep(9, 75, away).oneMinus()).mul(verge.mul(.6).oneMinus())); return m;
}

// ---------------------------------------------------------------- a road that really exists: its hills, its shade, its haze
const onGrid = (p, { x0, z0, w, h, step }) => p.sub(vec2(x0 - step / 2, z0 - step / 2)).div(vec2(w * step, h * step));
function shade(m, grid, map) {                         // how much sun and sky reaches a spot, worked out beforehand from the real hills
  const q = texture(map, onGrid(positionWorld.xz, grid)).rg; m.receivedShadowNode = s => s.mul(q.x); m.aoNode = q.y.mul(.65).add(.35); return m;
}
const haze = look => { const d = positionWorld.sub(cameraPosition), q = positionView.z.negate().mul(look.fog), thin = smoothstep(60, 700, positionWorld.y).mul(.45).oneMinus(); return fog(air(d, uniform(look.sun), col(look.haze)), exp(q.mul(q).mul(thin).negate().sub(q.mul(.35).mul(thin))).oneMinus()); };
function ground(m, kind, gridNear, gridFar, maps, nz) {
  const far = kind === 'far', stone = kind === 'stone', P = positionWorld, n0 = normalWorldGeometry, w = sides(n0, 6).toVar(), away = length(P.sub(cameraPosition)).toVar(), near = smoothstep(25, 190, away).oneMinus().toVar();
  const broad = texture(nz, P.xz.mul(.0045)).rgb.toVar(), mid = tri(nz, .031, w).toVar(); let real = stone ? vec3(.17, .135, .095) : texture(far ? maps.far : maps.near, onGrid(P.xz, far ? gridFar : gridNear)).rgb.mul(far ? 1.75 : 2.05);
  real = mix(vec3(dot(real, vec3(.3, .59, .11))), real, 1.32).mul(vec3(1.07, 1, .86)); const cliff = (stone ? float(1) : smoothstep(.66, .80, n0.y.add(mid.g.sub(.5).mul(.22))).oneMinus()).toVar();
  let c = real.mul(mid.r.mul(.5).add(.62).add(mid.b.mul(.28))).toVar();
  // seen from afar, bush is dark round lumps with light between them. It fades where the lumps get smaller than a pixel
  const lumps = p => texture(nz, p.mul(.017)).g.mul(.42).add(texture(nz, p.yx.mul(.0061).add(.3)).r.mul(.38)).add(texture(nz, p.mul(.0052).add(.6)).g.mul(.20)), e = .7, l0 = lumps(P.xz).toVar();
  const thick = smoothstep(.12, .30, max(c.r.sub(c.g.mul(.92)), 0).mul(6)).oneMinus().mul(cliff.oneMinus()).mul(smoothstep(20, 80, away)).mul(smoothstep(1.5, 5, away.mul(.0012)).oneMinus()).toVar();
  const tilt = vec3(l0.sub(lumps(P.xz.add(vec2(e, 0)))), 0, l0.sub(lumps(P.xz.add(vec2(0, e))))).div(e).mul(thick); c = c.mul(mix(vec3(1), mix(vec3(.44, .50, .40), vec3(1.26, 1.30, 1.06), smoothstep(.36, .74, l0)), thick)); let N = n0;
  if (!far) {
    let soil = texture(maps.soil, P.xz.mul(.27)).rgb.mul(.62).add(texture(maps.soil, P.zx.mul(.061)).rgb.mul(.38)), rock = tri(maps.rock, .19, w).mul(.55).add(tri(maps.rock, .043, w).mul(.55)); soil = mix(vec3(grey(soil)), soil, .72);
    soil = mix(soil, soil.mul(vec3(.80, .86, .72)), broad.g).mul(1.05); rock = mix(vec3(grey(rock)), rock, .82).mul(mix(vec3(1.12, 1, .86), vec3(.94, .96, .98), broad.r)).mul(mid.g.mul(.45).add(.80)); rock = rock.mul(smoothstep(.05, .30, rock.g).mul(1.7).add(.55));
    const beds = sin(P.y.mul(1.9).add(mid.b.add(broad.g).mul(9))).mul(.5).add(.5); rock = rock.mul(beds.mul(.28).add(.84)); c = mix(c, mix(soil, rock, cliff), stone ? float(1) : max(near.mul(.92), cliff.mul(.72).mul(smoothstep(300, 1200, away).oneMinus())));
    const dent = (t, s, v) => { const g = q => texture(t, q.mul(s)).xy.mul(2).sub(1), a = g(P.zy), b = g(P.xz), d = g(P.xy); return vec3(0, a.y, a.x).mul(v.x).add(vec3(b.x, 0, b.y).mul(v.y)).add(vec3(d.x, d.y, 0).mul(v.z)); };
    N = normalize(n0.add(dent(maps.soilN, .27, vec3(0, 1, 0)).mul(cliff.oneMinus()).mul(.8).add(dent(maps.rockN, .19, w).mul(1.3).add(dent(maps.rockN, .043, w).mul(1.5)).mul(cliff)).mul(near)));
  }
  m.colorNode = c; m.normalNode = toView(N.add(tilt.mul(2.4))); return shade(m, far ? gridFar : gridNear, far ? maps.lightFar : maps.light);
}

// ---------------------------------------------------------------- road
function road(m, nz, real) {
  const at = uv(), grit = texture(nz, at.mul(vec2(4, 8))).r.toVar(); let c = materialColor.rgb;
  if (real) {                                          // the scanned tarmac under the painted lines
    const q = at.mul(vec2(9.2, 18.4)), scan = mix(texture(real.maps.road, q.mul(.37)).rgb, texture(real.maps.road, q.yx.mul(.21).add(.37)).rgb, smoothstep(.42, .58, texture(nz, q.mul(.013)).b)).toVar(), lines = smoothstep(.36, .52, max(c.r, c.g));
    c = mix(c.mul(.35).add(scan.mul(1.25).mul(dot(c, vec3(2.2)).mul(.62).add(.72))), c.mul(scan.r.mul(2.6).add(.55)), lines); shade(m, real.near, real.maps.light);
  }
  m.colorNode = c.mul(texture(nz, at.mul(vec2(.35, .23))).b.mul(.4).add(.8)); m.roughnessNode = grit.mul(.5).add(.72).mul(m.roughness);
  m.normalNode = bumped(normalViewGeometry, grit.mul(.012).mul(smoothstep(6, 40, length(positionView)).oneMinus())); return m;
}

// ---------------------------------------------------------------- sea
const LOW = -9, HIGH = 5;                              // the heights the map of the sea bed can hold
function seaBed(renderer, pieces, size) {              // drawn once from above: how high the land is beside the road
  const box = new THREE.Box3(); for (const o of pieces) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox); }
  const area = new THREE.Vector4(box.min.x, box.min.z, box.max.x - box.min.x, box.max.z - box.min.z), target = new RenderTarget(size, size, { type: THREE.HalfFloatType }), a = uniform(area), m = new MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false }), p = positionGeometry.xz.sub(a.xy).div(a.zw);
  m.vertexNode = vec4(p.x.mul(2).sub(1), p.y.mul(-2).add(1), clamp(positionGeometry.y.div(-800).add(.5), 0, 1), 1); m.colorNode = vec3(positionWorld.y.sub(LOW).div(HIGH - LOW));
  const scene = new THREE.Scene(), was = renderer.getRenderTarget(), tone = renderer.toneMapping; for (const o of pieces) { const q = new THREE.Mesh(o.geometry, m); q.frustumCulled = false; scene.add(q); }
  scene.background = new THREE.Color(0, 0, 0); renderer.toneMapping = THREE.NoToneMapping; renderer.setRenderTarget(target); renderer.render(scene, new THREE.OrthographicCamera()); renderer.setRenderTarget(was); renderer.toneMapping = tone; m.dispose();
  return { map: target.texture, area, dispose: () => target.dispose() };
}
function sea(m, nz, look, bed, real) {
  const P = positionWorld, away = length(positionView), wave = p => texture(nz, p.mul(.006).add(now.mul(.004))).g.add(texture(nz, p.yx.mul(.017).sub(now.mul(.007))).g.mul(.55)).add(texture(nz, p.mul(.05).add(now.mul(.012))).r.mul(.22));
  const w0 = wave(P.xz).toVar(), amp = float(3.2).div(away.mul(.0022).add(1)); m.normalNode = toView(normalize(vec3(w0.sub(wave(P.xz.add(vec2(1.5, 0)))).mul(amp), 1, w0.sub(wave(P.xz.add(vec2(0, 1.5)))).mul(amp))));
  if (bed) {                                           // paler where it is shallow, foam that rolls in, white tops when the sea is wild
    const { shallow, foam, caps } = look.water, a = uniform(bed.area), at = P.xz.sub(a.xy).div(a.zw), known = step(0, at.x).mul(step(at.x, 1)).mul(step(0, at.y)).mul(step(at.y, 1));
    const deep = mix(9, clamp(texture(bed.map, at).r.mul(HIGH - LOW).add(LOW).negate(), 0, 9), known).toVar(), lace = texture(nz, P.xz.mul(.045).add(now.mul(.006))).rgb.toVar(), fine = texture(nz, P.zx.mul(.19).sub(now.mul(.011))).rgb.toVar();
    const water = mix(col(shallow), materialColor.rgb, smoothstep(.2, 7.5, deep.add(lace.b.sub(.5).mul(1.6))));
    const roll = pow(sin(deep.mul(2.1).add(now.mul(.95)).add(lace.b.mul(5))).mul(.5).add(.5), 6).mul(smoothstep(1.2, 6.5, deep).oneMinus()).mul(smoothstep(.36, .58, lace.g));
    const edge = smoothstep(.05, .75, deep.sub(sin(now.mul(.7).add(lace.b.mul(9))).mul(.5).add(.5).mul(.45))).oneMinus(), along = vec2(P.x.mul(.8).add(P.z.mul(.6)), P.z.mul(.8).sub(P.x.mul(.6)));
    const streak = texture(nz, along.mul(vec2(.007, .034)).add(now.mul(vec2(.002, .012)))).g.mul(.7).add(texture(nz, along.mul(vec2(.03, .11)).add(now.mul(.01))).r.mul(.3)), top = smoothstep(.605, .70, streak).mul(smoothstep(300, 2600, away).oneMinus());
    const white = clamp(max(roll, edge).mul(foam).add(top.mul(caps)).mul(fine.r.mul(.75).add(.55)), 0, 1).toVar(); m.colorNode = mix(water, vec3(.86, .90, .92), white); m.roughnessNode = mix(m.roughness, .95, white);
  }
  if (real) {                                          // open water to the horizon, where it takes the colour of the sky
    m.fog = false; m.outputNode = vec4(mix(output.rgb, air(P.sub(cameraPosition), uniform(look.sun), col(look.haze)), smoothstep(200, 12000, away).mul(.97)), output.a);
  }
  return m;
}

// ---------------------------------------------------------------- what grows, runs and flies
const leaf = m => { m.normalNode = normalViewGeometry; return m; };                       // light leaf cards by the canopy's shape, not by which side faces you
const sway = m => {                                    // palm leaves in the wind: the higher, the further
  const mine = hash(instanceIndex).mul(6.28), gust = positionGeometry.y.pow2().mul(.0011).mul(sin(now.mul(.7).add(mine)).mul(.6).add(1));
  m.positionNode = positionLocal.add(vec3(gust.mul(sin(now.mul(1.7).add(mine.mul(3)).add(positionGeometry.z.mul(.4)))), 0, gust.mul(.7).mul(sin(now.mul(1.3).add(mine.mul(5)))))); return m;
};
const breeze = (m, reach) => {                         // grass bends in gusts that run over it; past `reach` metres it sinks into the ground instead of vanishing
  const P = positionLocal, tall = positionGeometry.y.max(0), gust = n2(P.xz.mul(.16).add(vec2(now.mul(1.1), now.mul(.7)))), away = length(P.sub(cameraPosition));
  const lean = tall.mul(tall).mul(gust.mul(.85).sub(.12).add(sin(now.mul(6).add(P.x.mul(3)).add(P.z.mul(2))).mul(.05)));
  m.positionNode = P.add(vec3(lean.mul(.8), tall.mul(1.4).mul(smoothstep(reach * .7, reach, away)).add(lean.mul(.35)).negate(), lean.mul(.6))); return leaf(m);
};
const gull = m => { const k = float(instanceIndex), beat = smoothstep(-.2, .5, sin(now.mul(.8).add(k.mul(1.7)))); m.positionNode = positionLocal.add(vec3(0, abs(positionGeometry.x).mul(beat.mul(.55).mul(sin(now.mul(8.5).add(k.mul(2.3)))).add(.16)), 0)); return m; };
function falls(m) {                                    // water coming down the rock
  const P = positionWorld, A = attribute('across', 'float'), run = n2(vec2(A.mul(16), P.y.mul(.5).add(now.mul(5.5)))).mul(.6).add(n2(vec2(A.mul(47), P.y.mul(1.3).add(now.mul(8)))).mul(.4)).toVar();
  m.opacityNode = smoothstep(.55, 1, abs(A).add(n2(vec2(P.y.mul(.5), 3)).sub(.5).mul(.5))).oneMinus().mul(run.mul(.75).add(.42)); m.colorNode = materialColor.rgb.mul(run.mul(.5).add(.72)); return m;
}
function scrub(m, grid, maps) {                        // bush takes some of the colour of the ground it stands on
  const under = texture(maps.near, onGrid(positionWorld.xz, grid)).level(2).rgb; leaf(m); m.colorNode = vec4(mix(materialColor.rgb, materialColor.rgb.mul(under).mul(9), .42), materialColor.a); return shade(m, grid, maps.light);
}

// ---------------------------------------------------------------- riders: lit in soft steps, like a drawing
class Drawn extends PhysicalLightingModel {
  direct({ lightDirection, lightColor, reflectedLight }) { reflectedLight.directDiffuse.addAssign(smoothstep(-.06, .30, dot(normalView, lightDirection)).mul(.92).mul(lightColor).mul(BRDF_Lambert({ diffuseColor: diffuseColor.rgb.mul(metalness.oneMinus()) }))); }
}
function anime(m, kit, cloth) {
  const gold = uniform(0), paint = m.map ? texture(m.map, uv()) : vec4(1); m.userData.gold = gold; let shine = vec3(0);
  if (cloth) {                                         // where the picture's alpha is low, the cloth takes the rider's colour; where it is nothing, there is a hole
    const at = uv(), hair = gold.mul(step(at.x, .5)).mul(step(.75, at.y)), c = materialColor.rgb.mul(mix(col(kit), vec3(1), smoothstep(.45, .92, paint.a))); m.maskNode = paint.a.greaterThanEqual(.18);
    m.colorNode = vec4(mix(c, vec3(1, .62, .05).mul(dot(c, vec3(.3, .5, .4)).mul(1.1).add(.45)), hair), 1); shine = vec3(1, .55, .03).mul(hair).mul(.8);
  }
  m.emissiveNode = materialEmissive.add(shine).add(diffuseColor.rgb.mul(pow(clamp(abs(dot(normalView, positionViewDirection)), 0, 1).oneMinus(), 3.5).mul(.30).add(.10)));
  m.setupLightingModel = () => new Drawn(); return m;
}

// ---------------------------------------------------------------- sparks, smoke and flame: small cards that always face you
function dots(N, pos, tint, look) {
  const g = new THREE.InstancedBufferGeometry(); g.instanceCount = N; g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [k, a, n] of [['spot', pos, 3], ['tint', tint, 4], ['look', look, 2]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage));
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const at = modelViewMatrix.mul(vec4(attribute('spot', 'vec3'), 1)), size = min(attribute('look', 'vec2').x, max(at.z.negate(), .3).mul(.9)); m.vertexNode = cameraProjectionMatrix.mul(at.add(vec4(positionGeometry.xy.mul(size), 0, 0)));
  const c = attribute('tint', 'vec4'), a = c.a.mul(pow(max(length(positionGeometry.xy).mul(2).oneMinus(), 0), 1.6)); m.colorNode = c.rgb.mul(a); m.opacityNode = a.mul(attribute('look', 'vec2').y.oneMinus()); m.uniforms = { tall: { value: 0 } };
  return new THREE.Mesh(g, m);
}

// ---------------------------------------------------------------- wires: thin ribbons that face you, because plain lines come out as steps here
function wires(ends, colour) {                         // ends: x y z of one end, then of the other, piece after piece
  const at = [], along = [], side = [], idx = [];
  for (let i = 0; i < ends.length; i += 6) {
    const n = at.length / 3, d = [0, 1, 2].map(k => ends[i + 3 + k] - ends[i + k]);
    for (const [e, s] of [[0, -1], [0, 1], [3, 1], [3, -1]]) { at.push(ends[i + e], ends[i + e + 1], ends[i + e + 2]); along.push(...d); side.push(s); }
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const g = new THREE.BufferGeometry().setIndex(idx); for (const [k, a, n] of [['position', at, 3], ['along', along, 3], ['side', side, 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
  const m = new MeshBasicNodeMaterial({ color: colour, transparent: true, depthWrite: false, side: THREE.DoubleSide }), away = positionGeometry.sub(cameraPosition), dot1 = length(away).mul(2).div(cameraProjectionMatrix.element(1).y.mul(screenSize.y));      // one pixel, that far away
  const half = max(float(.012), dot1.mul(.75)); m.positionNode = positionGeometry.add(normalize(cross(attribute('along', 'vec3'), away)).mul(half).mul(attribute('side', 'float')));
  m.opacityNode = clamp(float(.012).div(dot1.mul(.75)), .4, 1); return new THREE.Mesh(g, m);
}

// ---------------------------------------------------------------- sun: near shadows sharp, far ones still there
let lamp = null;                                       // the sun of the road you are on
function shadows(sun) {
  lamp = sun; let turn = 0;
  const near = new CSMShadowNode(sun, { cascades: 4, maxFar: 320, mode: 'custom', lightMargin: 160, customSplitsCallback: (n, a, far, out) => out.push(11 / far, 34 / far, 110 / far, 1) }); sun.shadow.shadowNode = near; near.fade = true; let was = '';
  const fit = camera => {
    if (near.camera) { turn++; near.lights.forEach((l, i) => { l.shadow.camera.layers.enable(1); if (i > 1) { l.shadow.autoUpdate = false; l.shadow.needsUpdate = turn < 8 || turn % 2 === i % 2; } }); }      // the two far boxes take turns
    const e = camera.projectionMatrix.elements, is = [e[0], e[5], e[8], e[9]].map(x => Math.round(x * 12)).join(); if (is !== was && near.camera) { was = is; near.updateFrustums(); near.lights.forEach((l, i) => {                   // held off by centimetres, however deep the shadow box is
    l.shadow.normalBias = [.012, .03, .06, .12][i]; l.shadow.bias = -[.012, .03, .08, .2][i] / (l.shadow.camera.far - l.shadow.camera.near); }); } };
  fit.off = () => { for (const n of near._shadowNodes) n.dispose(); for (const l of near.lights) l.dispose(); near.dispose(); sun.shadow.shadowNode = undefined; };      // give the four shadow pictures back when the road goes
  return fit;
}

// ---------------------------------------------------------------- scenery that never moves: three.js would look over every piece again for every layer of the picture
let light = -1, dimmed = true;                         // how bright the sky's light is; when it changes (in a tunnel) everything is looked over again
function still(scene) {
  const small = []; scene.updateMatrixWorld(true);
  scene.traverse(o => { if (!o.isMesh || o.userData.moves) return; o.static = true; o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false; if (o.isInstancedMesh && o.layers.mask === 1) small.push(o); });
  return (focus, bright) => {
    dimmed = bright !== light; light = bright;
    for (const m of small) m.layers.set(m.boundingSphere.center.distanceTo(focus) - m.boundingSphere.radius < 60 ? 0 : 1);      // far plants have no contact shadows worth drawing
  };
}
function quick(renderer) {
  const all = renderer._nodes, look = all.needsRefresh.bind(all);
  all.needsRefresh = o => { if (!o.object.static || dimmed) return look(o); const m = o.getMonitor(), had = m.hasNode; m.hasNode = false; const is = look(o); m.hasNode = had; return is; };
}

// ---------------------------------------------------------------- the picture: contact shadows, glow, sunbeams, speed blur
function picture(renderer, scene, camera) {
  const amount = uniform(0), aspect = uniform(1), pipe = new RenderPipeline(renderer), sunAt = uniform(new THREE.Vector3()), beams = uniform(0), warm = uniform(new THREE.Color()), to = new THREE.Vector3();
  const first = pass(scene, camera, { samples: 0 }); first.transparent = false; first.setMRT(mrt({ output: vec4(negateOnBackSide(normalViewGeometry), 1) }));      // shapes only: how far and which way they face
  const depth = first.getTextureNode('depth'), corners = ao(depth, first.getTextureNode(), camera); corners.resolutionScale = .5; corners.radius.value = .55; corners.thickness.value = 1.2; corners.scale.value = 1.5; const solid = new THREE.Layers(); first.setLayers(solid);
  const soft = rtt(Fn(() => {                          // take the grain out, but never across an edge
    const far = at => max(depth.sample(at).r.oneMinus(), 1e-7), mine = far(screenUV).toVar(), sum = float(0).toVar(), all = float(1e-4).toVar();
    for (let x = -1.5; x < 2; x++) for (let y = -1.5; y < 2; y++) { const at = screenUV.add(vec2(x, y).mul(2).div(screenSize)).toVar(), w = clamp(abs(far(at).div(mine).sub(1)).mul(18).oneMinus(), .001, 1).toVar(); sum.addAssign(corners.getTextureNode().sample(at).r.mul(w)); all.addAssign(w); }
    return vec4(vec3(sum.div(all)), 1);
  })());
  const main = pass(scene, camera, { samples: 4 }), full = main.getTextureNode(), glow = bloom(full, .66, .7, 1.1); main.contextNode = builtinAOContext(soft.sample(screenUV).r);
  const see = glowing => Fn(() => {
    const u = screenUV, d = u.sub(vec2(.5, .44)).toVar(), r = length(d.mul(vec2(aspect, 1))).toVar(), keep = smoothstep(.10, .34, length(u.sub(vec2(.5, .67)).mul(vec2(aspect, .75))));      // rider stays sharp
    const k = amount.mul(smoothstep(.16, .9, r)).mul(keep).toVar(), s = vec3(0).toVar();
    Loop(8, ({ i }) => { const at = u.sub(d.mul(k).mul(float(i).div(7))); s.addAssign(min(full.sample(at).rgb, vec3(12))); if (glowing) s.addAssign(glow.getTextureNode().sample(at).rgb); });
    s.divAssign(8);
    if (glowing) {                                     // sunbeams: walk towards the sun and count how much of the way is open sky
      const step1 = sunAt.xy.sub(u).div(18).toVar(), grain = fract(fract(dot(screenCoordinate.xy, vec2(.06711056, .00583715))).mul(52.9829189)), at = u.add(step1.mul(grain)).toVar(), open = float(0).toVar(), left = float(1).toVar();
      Loop(18, () => { open.addAssign(step(.999999, depth.sample(clamp(at, .001, .999)).r).mul(left)); left.mulAssign(.95); at.addAssign(step1); });
      const wide = length(sunAt.xy.sub(u).mul(vec2(aspect, 1))); s.addAssign(warm.mul(open.div(12)).mul(exp(wide.mul(-2.6))).mul(beams));
    }
    return vec4(s.mul(smoothstep(.45, 1.15, r).mul(.32).oneMinus()), 1);
  })();
  const rich = see(true), plain = see(false); let on = true; pipe.outputNode = rich;
  return {
    composer: { setPixelRatio() {}, setSize() {}, render() {
      if (lamp) {
        to.subVectors(lamp.position, lamp.target.position).normalize(); const ahead = to.dot(camera.getWorldDirection(sunAt.value)); to.multiplyScalar(5000).add(camera.position).project(camera);
        sunAt.value.set(to.x * .5 + .5, .5 - to.y * .5, 0); beams.value = THREE.MathUtils.smoothstep(ahead, .25, .7) * .3; warm.value.copy(lamp.color);
      }
      pipe.render();
    } }, blurPass: { uniforms: { amount, aspect } },
    bloom: { get enabled() { return on; }, set enabled(v) { on = v; main.contextNode = v ? builtinAOContext(soft.sample(screenUV).r) : null; pipe.outputNode = v ? rich : plain; pipe.needsUpdate = true; }, set strength(v) { glow.strength.value = v; } },
  };
}

// Starts the renderer on this canvas. Throws if the browser cannot do it after all.
export async function start(canvas) {
  const renderer = new WebGPURenderer({ canvas, powerPreference: 'high-performance', antialias: false }); await renderer.init(); if (!renderer.backend.isWebGPUBackend) throw Error('no WebGPU here'); quick(renderer);
  renderer.onDeviceLost = info => { if (info.reason !== 'destroyed') { sessionStorage.setItem('coast-run-webgl', '1'); location.reload(); } };      // the graphics chip gave up: start again with the old picture
  Object.defineProperty(renderer, 'compile', { value: () => {} });                     // it prepares each material when it first draws it
  return { renderer, now, sky, land, ground, road, sea, seaBed, shade, haze, leaf, sway, breeze, gull, falls, scrub, anime, dots, wires, still, shadows, picture, PMREMGenerator };
}
