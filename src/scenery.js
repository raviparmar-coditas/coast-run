// What only the mountain road has: pines, and petals on the wind. world.js builds everything the roads have in common.
import * as THREE from 'three';
import { mulberry } from './track.js';

const parts = model => { const out = []; model.traverse(o => { if (o.isMesh) out.push([o.geometry, o.material]); }); return out; };

export function mountain({ scene, track, props, extra, scatter, lite }) {
  for (const k of [0, 1]) scatter(props.pines.filter(p => p.kind === k), parts(extra.getObjectByName('pine' + k)), { vary: .35, sink: .2, size: 160 });
  // cherry petals on the wind, always around you
  const n = lite ? 90 : 220, r = mulberry(4), box = 26, geo = new THREE.PlaneGeometry(.085, .06), mat = new THREE.MeshStandardMaterial({ color: 0xffb3c8, emissive: 0x5a2433, side: THREE.DoubleSide, roughness: 1 });
  const petals = new THREE.InstancedMesh(geo, mat, n), home = Array.from({ length: n }, () => [r() * box, r() * 12, r() * box, r() * 6.3, .5 + r()]), M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1); petals.userData.moves = true;
  petals.frustumCulled = false; scene.add(petals); const wrap = (x, m) => ((x % m) + m) % m;
  return (t, focus) => {
    home.forEach(([x, y, z, a, w], i) => {
      P.set(focus.x + wrap(x + t * 1.1 * w - focus.x, box) - box / 2, focus.y + wrap(y - t * .55 * w - focus.y, 12) - 2, focus.z + wrap(z + Math.sin(t * .7 + a) * 1.2 - focus.z, box) - box / 2);
      petals.setMatrixAt(i, M.compose(P, Q.setFromEuler(E.set(t * 1.9 * w + a, a, t * 1.3 * w)), one));
    });
    petals.instanceMatrix.needsUpdate = true;
  };
}
