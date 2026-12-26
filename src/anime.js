// The look of the detailed riders (assets/<who>.glb, made by tools/bake_rider.py): painted textures, lit in soft steps like
// a drawing instead of round like plastic. Where the picture's alpha is low, the cloth takes the rider's colour.
import * as THREE from 'three';

export function anime(m, kit) {
  const cloth = m.name === 'anime', uniforms = { kit: { value: new THREE.Color(kit) } };
  if (m.map) m.map.anisotropy = 4;
  if (!cloth) { m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = m.polygonOffsetUnits = -1; }   // eyes and brows, laid over the face
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 kit;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        ${cloth ? 'diffuseColor.rgb *= mix(kit, vec3(1.), smoothstep(.45, .92, diffuseColor.a)); diffuseColor.a = 1.;' : ''}`)
      .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', 'float dotNL = .92 * smoothstep(-.06, .30, dot(geometryNormal, directLight.direction));').replace(/reflectedLight\.directSpecular \+= irradiance/, 'reflectedLight.directSpecular += vec3(0.); vec3 noShine = irradiance'))
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
        { float rim = pow(1. - clamp(abs(dot(normal, normalize(vViewPosition))), 0., 1.), 3.5); totalEmissiveRadiance += diffuseColor.rgb * (.10 + .30 * rim); }`);
  };
  m.customProgramCacheKey = () => 'anime' + cloth;
}
