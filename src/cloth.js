// What the riders are made of, seen close up: weave and folds in cloth, strands in hair, wear on metal. Painted by the
// graphics card from the rest pose, so it costs no download and moves with the body.
import { noiseTexture } from './world.js';

// how: which recipe. weave: threads per metre. fold: depth of the creases. grain: how much the colour varies.
const KINDS = {
  cloth: { weave: 520, fold: 1, grain: .16 }, knit: { weave: 300, fold: .5, grain: .18 }, leather: { grain: .30 }, skin: { grain: .06, skin: 1 },
  hair: { grain: .55, hair: 1 }, metal: { grain: .16, worn: 1 },
};
const MADE_OF = {
  jacket: 'cloth', gi: 'cloth', pants: 'cloth', suit: 'cloth', robe: 'cloth', haori: 'cloth', hakama: 'cloth', shorts: 'cloth', kit: 'cloth', mask: 'cloth', tights: 'knit', wrap: 'knit', sock: 'knit', strap: 'knit',
  boot: 'leather', shoe: 'leather', lacquer: 'leather', skin: 'skin', fair: 'skin', pale: 'skin', hair: 'hair', pinkhair: 'hair', cyanhair: 'hair', whitehair: 'hair', silverhair: 'hair', nighthair: 'hair',
  panel: 'metal', steel: 'metal', joint: 'metal', bone: 'leather',
};
let noise = null;
// accent: what this rider's coloured parts ('kit') are made of, if not cloth.
export function surface(m, accent) {
  const kind = (m.name === 'kit' && accent) || MADE_OF[m.name]; if (!kind) return; const k = KINDS[kind]; noise ??= noiseTexture();
  m.onBeforeCompile = sh => {
    sh.uniforms.nz = { value: noise };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest, vRestN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vRestN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D nz; varying vec3 vRest, vRestN; float gH;
      vec3 around(vec3 p, vec3 w){ return texture2D(nz, p.zy).rgb * w.x + texture2D(nz, p.xz).rgb * w.y + texture2D(nz, p.xy).rgb * w.z; }
      vec3 bumpy(vec3 n, vec3 p, float h){ vec3 dx = dFdx(p), dy = dFdy(p), a = cross(dy, n), b = cross(n, dx); float det = dot(dx, a); return normalize(abs(det) * n - sign(det) * (dFdx(h) * a + dFdy(h) * b)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 w = pow(abs(normalize(vRestN)), vec3(4.)); w /= w.x + w.y + w.z; float close = 1. - smoothstep(1.6, 5., length(vViewPosition)), closest = 1. - smoothstep(.7, 1.8, length(vViewPosition));
        vec3 big = around(vRest * vec3(1.5, .9, 1.5), w), mid = around(vRest * vec3(6., 3.4, 6.), w); gH = 0.;
        ${k.fold ? `vec3 r = vRest; float f1 = sin(r.y * 31. + 2.6 * sin(r.x * 9. + r.z * 7. + 1.) + 1.7 * sin(r.z * 15. - r.y * 6.)), f2 = sin(r.y * 17. - r.x * 24. + 2.2 * sin(r.z * 12. + r.x * 5. + 2.)), folds = pow(.5 + .5 * f1, 2.2) * .6 + pow(.5 + .5 * f2, 3.) * .5;
          gH += folds * ${(.0085 * k.fold).toFixed(5)}; diffuseColor.rgb *= ${(1 - .13 * k.fold).toFixed(3)} + ${(.22 * k.fold).toFixed(3)} * folds;` : ''}
        ${k.weave ? `float u = w.x > .5 ? vRest.z : vRest.x, t = sin((u + vRest.y) * ${k.weave}. * 3.14) * sin((u - vRest.y) * ${k.weave}. * 3.14) * (1. - smoothstep(.5, 1.4, fwidth(u + vRest.y) * ${k.weave}. * 3.14)); gH += t * .00012 * closest; diffuseColor.rgb *= 1. + .16 * t * closest;` : ''}
        ${k.hair ? `float ang = atan(vRest.x, vRest.z + .02), strand = texture2D(nz, vec2(ang * 1.9 + vRest.x * 3., vRest.y * .55 + vRest.z * .4)).r * .6 + texture2D(nz, vec2(ang * .7 + vRest.x * 5., vRest.y * .3)).g * .4; gH += strand * .0035; diffuseColor.rgb *= .62 + .78 * strand;` : ''}
        ${k.worn ? `float wear = smoothstep(.60, .78, mid.r * .6 + big.g * .5); diffuseColor.rgb *= 1. - .22 * wear; ` : ''}
        ${k.skin ? `diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.10, .86, .82), smoothstep(.45, .75, big.g) * .5);` : ''}
        diffuseColor.rgb *= ${(1 - k.grain / 2).toFixed(3)} + ${k.grain.toFixed(3)} * (big.b * .5 + mid.g * .5);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        ${k.worn ? 'roughnessFactor = clamp(roughnessFactor + .30 * wear, 0., 1.);' : k.hair ? 'roughnessFactor = clamp(roughnessFactor * (.7 + .6 * strand), 0., 1.);' : ''}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n        normal = bumpy(normal, -vViewPosition, gH * close);')
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
        ${k.weave || k.skin ? `{ float rim = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 3.); totalEmissiveRadiance += diffuseColor.rgb * rim * ${k.skin ? 'vec3(.30, .13, .09)' : 'vec3(.16)'}; }` : ''}`);
  };
  m.customProgramCacheKey = () => 'made of ' + kind;
}
