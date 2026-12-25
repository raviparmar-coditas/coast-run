// Contact sheet of the rider's poses from behind, the side and the front.  node test/poses.mjs <out dir>
import { spawnSync } from 'node:child_process';
const P = { ride: {}, lean: { lean: .8, steer: 1 }, tuck: { tuck: 1 }, heel: { slide: 1, slideDir: -1, lean: -.8 }, toe: { slide: 1, slideDir: 1, lean: .8 }, brake: { brake: 1 },
  windR: { load: .99, kickSide: 1 }, kickR: { load: 1, kick: 1, kickSide: 1 }, windL: { load: .99, kickSide: -1 }, kickL: { load: 1, kick: 1, kickSide: -1 }, jolt: { jolt: 1, joltSide: 1 } };
const js = p => `js:(()=>{const g=game,q={...g.q,v:16,slide:0,tuck:0,push:0,brake:0,lean:0,steer:0,crashed:0,...${JSON.stringify(p)}};
 document.querySelectorAll('.hud,#panel').forEach(e=>e.style.display='none'); window.requestAnimationFrame=()=>0;
 for(let i=0;i<90;i++)g.rider.update(q,1/60,1+i/60); const R=g.renderer,c=g.camera.clone(),r=g.rider.root; R.setRenderTarget(null);R.autoClear=false;R.clear();R.setScissorTest(true);
 const w=innerWidth/3,h=innerHeight; [[0,1.1,-2.6],[-2.6,1.0,.1],[1.0,1.1,2.4]].forEach((o,i)=>{c.position.copy(r.localToWorld(r.position.clone().set(...o)));c.lookAt(r.localToWorld(r.position.clone().set(0,.75,0)));c.fov=42;c.aspect=w/h;c.updateProjectionMatrix();R.setViewport(i*w,0,w,h);R.setScissor(i*w,0,w,h);R.render(g.scene,c)}); R.setScissorTest(false);R.setViewport(0,0,innerWidth,h);return 1})()`;
const r = spawnSync('node', [new URL('./shoot.mjs', import.meta.url).pathname, process.argv[2], 'http://127.0.0.1:5180/?auto=1', ...Object.values(P).map(js)], { env: { ...process.env, W: 960, H: 420 }, encoding: 'utf8' });
console.log(r.stdout.replace(/js:.*?(\d)$/gm, '$1'), Object.keys(P).join(' '));
