import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { buildTrack, placeProps, clamp, damp, lerp, mulberry } from './track.js';
import { newRide, stepTraffic, carAhead, autopilot, multiplier, COMBO } from './physics.js';
import { makeRivals, stepRace, stepOwn, place as placeOf } from './race.js';
import { F, WEAPON, moveOf, target, incoming, SUPER, around } from './fight.js';
import { B, placeCans } from './boost.js';
import { makeNet } from './net.js';
import { makeLobby, COLOURS } from './lobby.js';
import { recorder, ghostAt, ghostTime, valid } from './ghost.js';
import { buildWorld, makeCar, makeWarning, makeCan, makeRamp, makeLabel, LOOKS } from './world.js';
import { RAMP, airborne } from './air.js';
import { COURSES, courseId } from './courses.js';
import { LEVELS, levelId } from './levels.js';
import { loadCanyon, giveLand } from './canyon.js';
import { CAST, castFor, riderId } from './cast.js';
import { makeEffects, flameFor } from './effects.js';
import { tempo, timer } from './timer.js';
import { makePicker } from './picker.js';
import { makeRider } from './rider.js';
import { paint } from './paint.js';
import { beats, showAt } from './show.js';
import { makeAudio } from './audio.js';
import { makeTouch } from './touch.js';
import { makeTilt } from './tilt.js';
import { makeFull } from './full.js';

const $ = id => document.getElementById(id), AUTO = new URLSearchParams(location.search).has('auto');
const DT = 1 / 120, MPH = 2.237;

// WebGPU where a computer has it; ?webgl asks for the older renderer, ?webgpu for the newer one on a phone too.
const LITE = matchMedia('(hover: none) and (pointer: coarse)').matches;   // phones and tablets: lighter picture
async function newRenderer() {
  const ask = new URLSearchParams(location.search), no = ask.has('webgl') || (LITE && !ask.has('webgpu')) || sessionStorage.getItem('coast-run-webgl');
  if (!no && await navigator.gpu?.requestAdapter().catch(() => null)) try { return (paint.gpu = await (await import('./webgpu.js')).start($('view'))).renderer; } catch (e) { console.warn('WebGPU did not start', e); paint.gpu = null; $('view').replaceWith(Object.assign(document.createElement('canvas'), { id: 'view' })); }
  return new THREE.WebGLRenderer({ canvas: $('view'), powerPreference: 'high-performance' });
}
const renderer = await newRenderer();
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .82;
let ratio = Math.min(devicePixelRatio, 1.5);

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, .1, 6000);
const load = n => new GLTFLoader().loadAsync(`assets/${n}.glb`).then(g => g.scene);
const names = [...Object.keys(CAST), 'board', 'wagon', 'oaks', 'rocks'];
const models = Object.fromEntries((await Promise.all(names.map(load))).map((m, i) => [names[i], m]));

performance.mark('models');
const store = { get: k => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true } catch { return false } } };
const asked = new URLSearchParams(location.search);
let who = riderId(asked.get('who') ?? store.get('coast-run-who')), wish = courseId(asked.get('road') ?? store.get('coast-run-road')), level = levelId(asked.get('level') ?? store.get('coast-run-level'));      // the rider, road and level you picked

// ---------------------------------------------------------------- the road: only one is ever built
const tracks = {}, trackOf = id => tracks[id] ??= buildTrack(id), extras = {};
const extraOf = id => extras[id] ??= (COURSES[id].line ? loadCanyon(id) : LOOKS[id].extra ? load(LOOKS[id].extra) : Promise.resolve(null)).catch(e => { extras[id] = undefined; throw e; });
let track = null, world = null;
async function setRoad(id) {                   // the newest call wins; an older one that is still loading does nothing
  setRoad.want = id; const extra = await extraOf(id); if (setRoad.want !== id || track?.id === id) return track.id === id;
  world?.dispose(); track = trackOf(id); if (track.real) giveLand(track, extra); camera.far = LOOKS[id].far ?? 6000; camera.updateProjectionMatrix(); world = buildWorld(scene, renderer, track, placeProps(track), models, extra, LITE); return true;
}
await setRoad(wish);
const WHEELS = [0x1a8f7a, 0xe8a33a, 0xe9e5da, 0xd63f6a, 0x3a7ad0, 0xc9472b];    // by kit
// A body for every rider in every colour, made when first needed. kit: whose colours. own: their signature colour instead.
const wardrobe = new Map();
function bodyFor(kit, who, own) {
  const key = `${kit}/${who}/${own}`; if (wardrobe.has(key)) return wardrobe.get(key);
  const b = makeRider(models, { who, kit: own ? undefined : COLOURS[kit], colours: { wheel: WHEELS[kit] } });
  b.flame = flameFor(who); b.board.add(b.flame.root); b.root.visible = false; scene.add(b.root); wardrobe.set(key, b); return b;
}
let bodies = [], rider = null;                 // by kit
function dress(list, own) {                    // list: [{ kit, who }]. Everyone in this race gets their body
  for (const b of Object.values(bodies)) b.root.visible = false; bodies = []; for (const r of list) bodies[r.kit] = bodyFor(r.kit, r.who, own);
}
const ghostBody = makeRider(models, { ghost: true }); scene.add(ghostBody.root); ghostBody.root.visible = false;
const warning = makeWarning(); scene.add(warning); let honked = null;
const canMeshes = placeCans().map(() => makeCan()); for (const m of canMeshes) scene.add(m);
const rampMeshes = Array.from({ length: Math.max(...Object.values(COURSES).map(c => c.ramps.length)) }, () => makeRamp(RAMP)); for (const m of rampMeshes) scene.add(m);
const effects = makeEffects(scene, LITE);
const audio = makeAudio({ lite: LITE, music: store.get('coast-run-music') !== false });
for (const e of ['click', 'keydown']) addEventListener(e, () => audio.start(), true);       // browsers allow sound only after you touch something
const musicSwitch = () => { const on = audio.toggleMusic(); store.set('coast-run-music', on); $('bmusic').textContent = `Music: ${on ? 'on' : 'off'}`; return on; };
if (store.get('coast-run-music') === false) $('bmusic').textContent = 'Music: off';

// ---------------------------------------------------------------- picture: glow, speed blur, tone
function webglPicture() {
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: LITE ? 2 : 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .22, .7, 1.1); composer.addPass(bloom);
const blurPass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, amount: { value: 0 }, aspect: { value: 1 } },
  vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `varying vec2 u; uniform sampler2D tDiffuse; uniform float amount, aspect;
    void main(){ vec2 c = vec2(.5,.56), d = u - c; float r = length(d * vec2(aspect, 1.));
      float keep = smoothstep(.10, .34, length((u - vec2(.5,.33)) * vec2(aspect, .75)));   // rider stays sharp
      float k = amount * smoothstep(.16, .9, r) * keep; vec3 s = vec3(0.);
      for (int i = 0; i < 8; i++) s += min(texture2D(tDiffuse, u - d * k * (float(i) / 7.)).rgb, vec3(12.));
      gl_FragColor = vec4(s / 8. * (1. - .32 * smoothstep(.45, 1.15, r)), 1.); }`,
});
composer.addPass(blurPass); composer.addPass(new OutputPass()); return { composer, bloom, blurPass };
}
const { composer, bloom, blurPass } = paint.gpu ? paint.gpu.picture(renderer, scene, camera) : webglPicture();
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); composer.setPixelRatio(ratio); composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix(); blurPass.uniforms.aspect.value = w / h; effects.tall(h * ratio); shift = -1;
}
let shift = -1;                                // how far the picture is moved aside for the title
addEventListener('resize', resize); resize();

// ---------------------------------------------------------------- slide smoke
const puffs = [], puffTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  r.addColorStop(0, 'rgba(255,246,232,.55)'); r.addColorStop(1, 'rgba(255,246,232,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
})();
for (let i = 0; i < 80; i++) { const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false, opacity: 0 })); p.visible = false; p.life = 0; scene.add(p); puffs.push(p); }
let puffAt = 0;
function smoke(q, body, dt) {                  // body remembers how much smoke it still owes
  body.debt = (body.debt ?? 0) + (q.h > .05 && !q.crashed ? 0 : q.slide > .4 && !q.crashed ? q.v * 1.7 : q.offRoad || q.crashed > .5 ? q.v * 1.2 : 0) * dt;
  while (body.debt > 1) {
    body.debt--; const p = puffs[puffAt = (puffAt + 1) % puffs.length];
    p.position.copy(body.root.position).add(new THREE.Vector3((Math.random() - .5) * .8, .06, (Math.random() - .5) * .8)); p.life = 1; p.visible = true;
    p.material.color.set(q.offRoad ? 0xb08f66 : 0xd8d2c8);
  }
}
function fadeSmoke(dt) {
  for (const p of puffs) if (p.life > 0) { p.life -= dt * 1.7; p.position.y += dt * .5; p.scale.setScalar(.35 + (1 - p.life) * 1.5); p.material.opacity = Math.max(0, p.life) * .42; p.visible = p.life > 0; }
}

// ---------------------------------------------------------------- input
const keys = new Set(), MAP = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'j', KeyJ: 'j', ShiftLeft: 's', ShiftRight: 's', KeyC: 's', KeyF: 'k', KeyE: 'b' };
const taps = { k: 0, b: 0, j: 0 }, down = {};  // kick, boost and jump: a press is remembered for a moment, so a quick tap is never lost
const TRICKS = { s: 3, d: 4 }; let trick = 0;  // in the air slide and brake are stunts of their own: a grab and a backflip
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || mode === 'room' || e.target.closest?.('input')) return;
  if (e.target.closest?.('button')) { if (mode === 'title' || e.code === 'Space' || e.code === 'Enter') { if (e.code === 'Space' || e.code === 'Enter') return; } e.target.closest('button').blur(); }
  const k = MAP[e.code];
  if (k) { keys.add(k); e.preventDefault(); }
  if (e.repeat) return;
  if (k in taps) taps[k] = .2; if (k === 'j') trick = 0; else if (TRICKS[k] && airborne(q)) { taps.j = .2; trick = TRICKS[k]; }
  audio.start(); if (k) touch.hide();
  if (e.code === 'KeyN' && !e.repeat) say(musicSwitch() ? 'Music on' : 'Music off');
  if (e.code === 'KeyM') say(audio.toggle() ? 'Sound off' : 'Sound on');
  else if (e.code === 'KeyG') toggleGhost();
  else if (e.code === 'KeyR') restart();
  else if (mode === 'title') { if (e.code === 'Space' || e.code === 'Enter') begin(); else if (k === 'l' || k === 'r') picker.step('who', k === 'l' ? -1 : 1); else if (k === 'u' || k === 'd') picker.step('road', k === 'u' ? -1 : 1); else if (e.code === 'KeyL') picker.step('level', 1); }
  else if (mode === 'done' && (e.code === 'Space' || e.code === 'Enter') && doneFor > 1.5) restart();
  else if (e.code === 'KeyP' || e.code === 'Escape') pause(shared ? !menu : mode === 'ride');
});
addEventListener('keyup', e => keys.delete(MAP[e.code]));
const away = () => { keys.clear(); touch.clear(); if (!AUTO && !shared) pause(true); };
addEventListener('blur', away); document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });
const touch = makeTouch(() => panel());
const pressed = k => keys.has(k) || touch.has(k);
const tilt = makeTilt(), TILTS = 'coast-run-tilt', NO_TILT = { no: 'Your phone did not allow tilt steering. Allow motion access for this site in the browser settings, then try again.', none: 'This device has no tilt sensor the browser can use. The arrows still steer.', http: 'Browsers allow tilt steering only on a secure address, one that starts with https. The arrows still steer.' };
let noted = 0; const note = text => { $('tiltsay').textContent = text; clearTimeout(noted); if (text) noted = setTimeout(() => { $('tiltsay').textContent = ''; }, 9000); };      // an answer under the menu, for a while
function paintTilt() { $('btilt').textContent = tilt.live ? 'Tilt steering: on' : 'Tilt steering: off'; document.body.classList.toggle('tilting', tilt.live); }
async function tiltSwitch() {                  // from a tap, because iPhones ask the player only then
  if (tilt.live) { tilt.stop(); store.set(TILTS, false); $('tiltsay').textContent = ''; return paintTilt(); }
  const got = await tilt.start(); if (got === 'off') return; if (got === 'on') store.set(TILTS, true); note(NO_TILT[got] ?? 'Tilt your phone left or right to steer. The arrows still work.'); paintTilt();
}
if (store.get(TILTS)) addEventListener('click', e => { if (touch.on && e.target.id !== 'btilt') tilt.start().then(paintTilt); }, { once: true, capture: true });      // chosen last time: on again at the first tap
const FULL = 'coast-run-full', full = makeFull(window, () => { paintFull(); if (!full.on && !shared) pause(true); });      // swiped out of it in mid-ride: the race waits, and Carry on fills the screen again
function paintFull() { $('bfull').textContent = full.able ? full.on ? 'Full screen: on' : 'Full screen: off' : 'Full screen'; document.body.classList.toggle('filled', full.app); document.body.classList.toggle('nofull', !full.able && !full.app); }
const fill = () => { if (touch.on && full.able && store.get(FULL) !== false) full.enter(); };      // phones: a tap that starts or joins a race also fills the screen
async function fullSwitch() {
  if (full.on) { store.set(FULL, false); return full.leave(); }
  note(await full.enter() === 'on' ? (store.set(FULL, true), '') : 'This browser keeps its bars. Choose Share, then Add to Home Screen, and open Coast Run from there: it fills the whole screen.');
}
paintFull(); for (const id of ['fcreate', 'fjoin', 'fstart']) $(id).addEventListener('click', fill);
function steering() {                          // -1..1. An arrow, while held, wins over the tilt
  const by = (pressed('r') ? 1 : 0) - (pressed('l') ? 1 : 0); if (by || !touch.on || !tilt.live) return by;
  return pressed('s') && Math.abs(tilt.steer) < .15 ? 0 : tilt.steer;      // a small wobble must not turn a slide round
}
function pause(on) {
  if (shared) { if (mode === 'ride') { menu = on ?? !menu; touch.clear(); panel(); } return; }   // the others ride on: only the menu opens
  if (on ? mode === 'ride' : mode === 'paused') { mode = on ? 'paused' : 'ride'; touch.clear(); panel(); }
}
function toggleGhost() { ghostOn = !ghostOn; say(!ghost ? 'Finish a run to get a ghost' : ghostOn ? 'Ghost on' : 'Ghost off'); }
$('pause').addEventListener('click', () => { audio.start(); pause(true); });
$('menu').addEventListener('click', e => {      // buttons on the pause screen, for phones
  const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); audio.start();
  if (b.id === 'bride' || b.id === 'bresume' || b.id === 'brestart') fill();
  if (b.id === 'bride') begin();
  if (b.id === 'bfull') fullSwitch();
  if (b.id === 'bhow') { howTo = !howTo; panel(); }
  if (b.id === 'bhome') home();
  if (b.id === 'bfriends') openRoom();
  if (b.id === 'blobby') toLobby();
  if (b.id === 'bleave') { net.leave(); solo(); }
  if (b.id === 'bresume') pause(false);
  if (b.id === 'brestart') restart();
  if (b.id === 'btilt') tiltSwitch();
  if (b.id === 'bmusic') musicSwitch();
  if (b.id === 'bsound') b.textContent = audio.toggle() ? 'Sound: off' : 'Sound: on';
  if (b.id === 'bghost') { toggleGhost(); b.textContent = ghostOn ? 'Ghost: on' : 'Ghost: off'; }
});
$('panel').addEventListener('click', () => { audio.start(); if (mode === 'title') return; if (shared && menu) pause(false); else if (mode === 'paused') pause(false); else if (mode === 'done' && doneFor > 1.2) restart(); });

// ---------------------------------------------------------------- game state
const game = { pilot: null };                // test hooks. pilot: a function (q, others) => extra input, with the autopilot steering
let q = newRide(track), cars = [], rand = mulberry(AUTO ? 1 : Date.now()), mode = 'title', howTo = false, cans = placeCans(track), clock = 0, acc = 0, doneFor = 0, shake = 0, warned = -1;
const carMeshes = new Map();
const own = (key, id = track.id) => `${key}${id === 'coast' ? '' : `-${id}`}${level === 'normal' ? '' : `-${level}`}`, BEST = 'coast-run-best-v2', GHOST = 'coast-run-ghost-v1';   // each road has its own, on each level. v2: combos changed what a score means
let rivals = [], rec = recorder(), ghostOn = true, ghost = null;
function lineUpSolo() {                        // you and the five riders you did not pick
  rivals = makeRivals(track, rand, level); q.who = who; const looks = castFor([{ id: 'me', kit: 0, who }, ...rivals.map(r => ({ id: r.name, kit: r.kit, ai: true }))]);
  for (const r of rivals) r.who = looks[r.name];
  dress([{ kit: 0, who }, ...rivals], true); wear(bodies[0]);
}
function wear(b) { rider = b; b.near = undefined; for (const o of b.fine) o.visible = true; rider.root.visible = true; rider.root.traverse(o => { if (o.isMesh) o.castShadow = true; }); $('kword').textContent = $('kname').textContent = CAST[b.who].move.button; powered = -1; }
function loadGhost() { ghost = AUTO ? null : store.get(own(GHOST)); if (!valid(ghost)) ghost = null; }
function begin() { if (!$('wait').hidden) return; howTo = false; taps.j = 0;      /* the space that starts the race is not a jump */ mode = 'ride'; panel(); say(touch.on ? tilt.live ? 'Tilt to steer, hold Tuck to go faster' : 'Hold Tuck to go faster' : 'Hold ↑ to push, then tuck', 3.5, `${touch.on ? `${CAST[who].move.button} at riders beside you, Boost for speed` : `F to ${CAST[who].move.verb}, E to boost`}${ghost && ghostOn ? ` · Ghost to beat: ${clockText(ghost.time)}` : ''}`); }
function restart() {
  if (shared) { if (mode === 'done' && over) toLobby(); return; }
  if (nextGhost) { ghost = nextGhost; nextGhost = null; } taps.k = taps.b = taps.j = loud = 0; cans = placeCans(track); q = newRide(track); lineUpSolo(); rec = recorder(); cars.length = 0; for (const m of carMeshes.values()) scene.remove(m); carMeshes.clear(); warned = -1; doneFor = 0; snap = true; begin();
}

let powered = -1, msgLeft = 0, loud = 0, knowsKick = false, hints = 0, knowsJump = 0, knowsStunt = 0, cued = null;   // loud: seconds in which smaller news must not hide a kick
function say(text, secs = 1.5, sub = '') { $('msg').firstElementChild.textContent = text; $('msg').lastElementChild.textContent = sub; $('msg').classList.add('on'); msgLeft = secs; }
function panel(html) {
  $('panel').hidden = mode === 'room' || (mode === 'ride' && !menu); for (const e of document.querySelectorAll('.hud')) e.hidden = mode !== 'ride' || menu;
  $('title').hidden = mode !== 'title' || howTo; document.body.classList.toggle('home', mode === 'title'); document.body.classList.toggle('how', mode === 'title' && howTo); document.body.dataset.road = wish;
  $('ptitle').textContent = mode === 'title' ? howTo ? 'How to play' : 'Coast Run' : mode === 'ride' ? 'Race menu' : mode === 'paused' ? 'Paused' : shared && !q.finished ? 'Race over' : 'Finished';
  $('tiltsay').textContent = ''; if (html !== undefined || mode !== 'done') $('pbody').innerHTML = html ?? '';
  $('keys').hidden = mode === 'done' || (touch.on && mode !== 'title') || (mode === 'title' && !howTo); $('bhow').textContent = howTo ? 'Back' : 'How to play'; $('menu').hidden = !shared && mode === 'ride'; $('menu').className = mode === 'title' ? 'title' + (howTo ? ' how' : '') : shared ? 'shared' + (mode === 'done' ? ' end' : '') : mode; $('brestart').textContent = mode === 'done' ? 'Ride again' : 'Restart'; $('pads').hidden = $('pause').hidden = mode !== 'ride' || menu;
  if (shared) $('pgo').textContent = mode === 'ride' ? 'The race goes on while you are here' : over ? '' : 'Waiting for the others…';
  else if (touch.on) $('pgo').textContent = mode === 'title' || mode === 'paused' ? '' : 'Tap to ride again';
  else $('pgo').textContent = mode === 'title' ? howTo ? '' : '← → rider  ·  ↑ ↓ road  ·  L level  ·  Space to ride' : mode === 'paused' ? 'Press P to carry on' : 'Press Space to ride again';
}
const clockText = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

const ordinal = n => n + (['th', 'st', 'nd', 'rd'][n] ?? 'th');
const pot = pts => `+${pts}${q.chain > 1 ? `   ×${multiplier(q)}` : ''}`;
const bodyOf = e => bodies[rivals.find(r => e.id ? r.id === e.id : r.name === e.name)?.kit], slow = tempo(); let punch = 0;   // punch: 0..1, the camera leans in
function ended(e) { const b = bodyOf(e); punch = 1; slow.hit(.32, .25); if (b) effects.finish(q.who, b, q.v); audio.whoosh(); }
function onEvent(e) {
  if (e.type === 'slide') say(`Slide ${Math.round(e.metres)} m`, 1.3, pot(e.pts));
  if (e.type === 'near') say('Close one', 1.2, pot(e.pts));
  const word = CAST[q.who ?? 'riko'].move;
  if (e.type === 'kick') { knowsKick = true; shake = Math.max(shake, e.form === 2 ? .6 : .3); audio.smack(); audio.clash(q.who); audio.thump(); if (e.form === 2) ended(e); else slow.hit(.07, .25); say(e.form === 2 ? word.finish : `${word.did} ${e.name}${e.form ? ' again' : ''}`, e.form === 2 ? 1.5 : 1.1, pot(e.pts)); loud = e.form === 2 ? 1.2 : .8; }
  if (e.type === 'charged') { audio.ping(); audio.glint(); effects.glint(rider.tip(new THREE.Vector3())); say('Super attack ready', 2, `${touch.on ? 'Tap Super' : 'F'} near rivals to floor them all`); loud = 1.6; }
  if (e.type === 'super') { knowsKick = true; shake = 1; punch = 1; effects.blast(rider, q.v); audio.smack(); audio.clash(q.who); audio.whoosh(); audio.thump(); audio.land(1); slow.hit(1, .3); say(e.count > 1 ? `${e.count} riders down at once` : `${e.names[0]} is down`, 2, `Super attack   ${pot(e.pts)}`); loud = 1.8; }
  if (e.type === 'blast') { const b = bodyOf(e); if (b?.root.visible) { effects.blast(b, q.v); audio.whoosh(); audio.thump(); shake = Math.max(shake, .5); } }
  if (e.type === 'down' && q.form === 3 && loud) audio.smack();
  else if (e.type === 'down') { knowsKick = true; shake = Math.max(shake, .5); audio.smack(); audio.clash(q.who); audio.thump(); if (q.form === 2 && q.swing) ended(e); punch = 1; slow.hit(.8, .35); say(`${e.name} is down`, 1.6, pot(e.pts)); loud = 1.4; }
  if (e.type === 'block') { knowsKick = true; taps.k = 0; shake = Math.max(shake, .35); const b = bodyOf(e); if (b) effects.clash(rider, b, q.v); audio.parry(); slow.hit(.24, .22); say(`Blocked ${e.name}`, 1.3, `Hit back now   ${pot(e.pts)}`); loud = 1; }
  if (e.type === 'blocked') { shake = Math.max(shake, .5); const b = bodyOf(e); if (b) effects.clash(rider, b, q.v); audio.parry(); say(`${e.name} blocked you`, 1.3, 'Steer away until you are steady'); loud = 1; }
  if (e.type === 'boost') { shake = Math.max(shake, .4); audio.whoosh(); }
  if (e.type === 'can') { audio.ping(); if (!loud) say('Boost picked up', 1.1); }
  if (e.type === 'empty' && !loud) say('No boost left', 1.2, `${CAST[q.who ?? 'riko'].move.button}, slide, pass cars close or grab a blue canister`);
  if (e.type === 'miss') { knowsKick = true; }
  if (e.type === 'jump' || e.type === 'launch' || e.type === 'ramp') { audio.pop(); if (e.type === 'jump') knowsJump++; else audio.whoosh(); if (knowsStunt < 2 && !loud) say(e.type === 'ramp' ? 'Big air' : e.type === 'launch' ? 'Off the roof' : 'Jump', 1.1, touch.on ? 'Now tap Kickflip, Grab or Backflip' : 'Space again, Shift or ↓ for a stunt'); else if (e.pts) say('Off the roof', 1.1, pot(e.pts)); }
  if (e.type === 'trick') audio.swing(q.who);
  if (e.type === 'over') { audio.whoosh(); say('Over the car', 1.3, pot(e.pts)); loud = .7; }
  if (e.type === 'roof') { knowsJump++; audio.land(.6); audio.thump(); shake = Math.max(shake, .25); say('On the roof', 1.3, `${touch.on ? 'Tap Jump' : 'Space'} to jump off${e.pts ? `   ${pot(e.pts)}` : ''}`); loud = .8; }
  if (e.type === 'land') { audio.land(clamp(e.hard / 10, 0, 1)); shake = Math.max(shake, clamp(e.hard / 40, 0, .25)); if (e.hard > 4) effects.dust(rider, q.v); }
  if (e.type === 'stunt') { knowsStunt++; audio.ping(); say(e.names.join(' + '), 1.6, pot(e.pts)); loud = 1; }
  if (e.type === 'kicked') { shake = Math.max(shake, .7); audio.smack(); audio.clash(e.who); audio.thump(); say(`${e.name} ${CAST[e.who ?? 'riko'].move.got}`, 1.2); loud = .8; }
  if (e.type === 'pass' && !loud) say(`Passed ${e.name}`, 1.3, pot(e.pts));
  if (e.type === 'passed' && !loud) say(`${e.name} got past`, 1.2);
  if (e.type === 'sling') { say('Slingshot', 1.1); audio.whoosh(); }
  if (e.type === 'bank' && e.mult > 1) say(`+${e.pts.toLocaleString()}`, 1.4, `×${e.mult} combo landed`);
  if (e.type === 'bump') { shake = Math.max(shake, .3); audio.thump(); }
  if (e.type === 'scrape') { shake = .35; audio.thump(); }
  if (e.type === 'crash') { shake = 1; audio.thump(); say({ car: 'Hit a car', rail: `Into the ${track.edge(q.s, -1)}`, bank: `Into the ${track.edge(q.s, 1)}`, kick: e.form === 3 ? `${e.name}’s super attack floored you` : `${e.name} floored you`, land: 'Landed too early' }[e.into], 1.8, e.lost ? `Combo lost: ${e.lost.toLocaleString()}` : '−200'); }
  if (e.type === 'finish') finish();
  if (e.type === 'home') { homes.push(e); if (mode === 'done') results(); else if (e.id !== q.id && !loud) say(`${e.name} finished`, 1.4); }
  if (e.type === 'left' && mode === 'ride') say(`${e.name} left the race`, 1.6);
  if (e.type === 'out') toLobby('You were away too long, so the race went on without you.');
}
function finish() {
  if (shared) { net.finish(q); mode = 'done'; menu = false; msgLeft = 0; results(); return; }
  const old = AUTO ? null : store.get(own(BEST)), best = !old || q.score > old.score, fastest = !ghost || q.time < ghost.time, gap = ghost ? q.time - ghost.time : 0;
  let saved = false;
  if (!AUTO) {
    if (best) store.set(own(BEST), { score: q.score, time: q.time });
    if (fastest) saved = store.set(own(GHOST), rec.done(q));
  }
  mode = 'done'; msgLeft = 0;
  const row = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
  panel(`<dl>${row('Level', LEVELS[level].name)}${row('Place', `${ordinal(placeOf(q, rivals))} of ${rivals.length + 1}`)}${row('Score', q.score.toLocaleString())}${row('Time', clockText(q.time))}${row('Best combo', `×${q.bestChain}`)}${row('Longest slide', `${Math.round(q.best)} m`)}${row('Top speed', `${Math.round(q.topSpeed * MPH)} mph`)}${row('Knockdowns', q.downs)}${row('Crashes', q.crashes)}</dl><p>${best ? `Your best score yet on ${LEVELS[level].name}` : `Best score ${old.score.toLocaleString()}`}<br>${fastest ? (saved ? 'Your fastest run: it rides as your ghost next time' : 'Your fastest run') : `${gap.toFixed(1)} s behind your ghost`}</p>`);
  if (fastest && !AUTO) nextGhost = rec.done(q);
}
let nextGhost = null;

// ---------------------------------------------------------------- racing friends
let shared = false, menu = false, over = null, homes = [], counted = 9;   // over: the final board, once the server has sent it
const net = makeNet({ url: location.origin.replace(/^http/, 'ws') + '/ws', track: id => trackOf(courseId(id)), release: import.meta.url.match(/src-[0-9a-f]{10}/)?.[0], on(kind, m) {
  if (kind === 'seat') lobby.seated(m);
  if (kind === 'room') { lobby.room(m); if (!shared && !net.race) goTo(m.road); if (mode === 'title') openRoom(); }
  if (kind === 'grid') lineUp(m);
  if (kind === 'over' && shared) { over = m.board; if (mode === 'ride') { mode = 'done'; menu = false; msgLeft = 0; } results(); }
  if (kind === 'lost' && m.trying && shared) say('Connection lost', 12, 'Trying to get back…');
  if (kind === 'back' && shared) say('Back in the race', 1.2);
  if (kind === 'err' || kind === 'shut' || (kind === 'lost' && !m.trying)) { if (shared) solo(); mode = 'room'; panel(); lobby.failed(m.m ? m : { m: 'Lost the connection to the host. Join again, or go back to ride solo.' }); }
} });
const lobby = makeLobby({ net, back: solo, mine: () => ({ who, road: wish, level }), pick });
function openRoom(message) { mode = 'room'; panel(); lobby.show(message); }
function fresh() {                             // an empty road
  q = newRide(track); cars = []; for (const m of carMeshes.values()) scene.remove(m); carMeshes.clear();
  taps.k = taps.b = taps.j = loud = msgLeft = 0; warned = -1; doneFor = 0; snap = true; menu = false; over = null; homes = []; counted = 9;
  for (const b of wardrobe.values()) { if (b.label) { b.root.remove(b.label); b.label.material.map.dispose(); b.label.material.dispose(); b.label = null; } b.near = undefined; }
}
function solo() { shared = false; fresh(); lineUpSolo(); cans = placeCans(track); loadGhost(); mode = 'title'; panel(); if (!net.room && track.id !== wish) goTo(wish); }
function home() { nextGhost = null; solo(); }
function toLobby(message) { if (!net.room) return solo(); solo(); openRoom(message); }
// Moves everybody to another road, unless a race is on. Titles and lobbies stay up meanwhile.
async function goTo(id) {
  id = courseId(id); if (track.id === id) { setRoad.want = id; return; } $('wait').hidden = false; await new Promise(r => setTimeout(r, 30));           // let the word 'Loading' appear first
  try { if (await setRoad(id) && !shared) { fresh(); lineUpSolo(); cans = placeCans(track); loadGhost(); rec = recorder(); renderer.compile(scene, camera); } } catch { if (!shared) say('Could not load that road', 2, 'Check your connection'); }
  if (setRoad.want === id) $('wait').hidden = true;
}
// You chose a rider or a road, on the title screen or in the lobby.
function pick(what, id) {
  if (what === 'who') { who = riderId(id); store.set('coast-run-who', who); if (net.room) net.pick('who', who); if (!shared) lineUpSolo(); }
  else if (what === 'level') { level = levelId(id); store.set('coast-run-level', level); if (net.room) net.pick('level', level); if (!shared) { lineUpSolo(); loadGhost(); } }
  else { wish = courseId(id); store.set('coast-run-road', wish); if (net.room) net.pick('road', wish); else goTo(wish); }
  document.body.dataset.road = wish; picker.show(who, wish, level);
}
const bestOn = id => { const b = store.get(own(BEST, id)); return b && Number.isFinite(b.time) ? `Best ${clockText(b.time)}` : 'Not ridden yet'; };
const picker = makePicker($('picker'), pick, bestOn, true);
async function lineUp({ me, you, road }) {
  if (track.id !== road) { await goTo(road); if (track.id !== road || net.race?.me !== me) return; }       // came back in the middle of a race, on a road this device had not loaded
  shared = true; fresh(); Object.assign(q, { s: me.s, d: me.d, id: me.id, name: me.name, kit: me.kit, who: me.who }, you); rivals = net.views; cars = net.cars; cans = net.cans;
  dress([me, ...rivals], false); wear(bodies[me.kit]); renderer.compile(scene, camera);
  for (const v of rivals) if (!v.ai) bodies[v.kit].root.add(bodies[v.kit].label = makeLabel(v.name, COLOURS[v.kit]));
  lobby.hide(); mode = 'ride'; panel();
}
function countdown() {
  const left = Math.ceil(net.race.goAt - net.time()); if (left === counted || counted <= 0) return; counted = left;
  if (left > 3) say('Get ready', 1.5, `${rivals.filter(r => !r.ai).length + 1} friends racing`); else if (left > 0) { say(String(left), 1.2); audio.ping(); } else { say('Go!', 1.2, touch.on ? 'Hold Tuck to go faster' : 'Hold ↑ to push, then tuck'); audio.whoosh(); }
}
function results() {                           // everyone home so far, or the final board
  const all = [{ ...q, me: true }, ...rivals], rows = over ? over.map(r => ({ ...r, me: r.id === q.id })) : homes.map(h => ({ ...all.find(a => a.id === h.id), time: h.time })).sort((a, b) => a.time - b.time);
  const table = document.createElement('table'); if (over) table.createTHead().insertRow().append(...['', 'Rider', 'Time', 'Knockdowns', 'Crashes'].map(t => { const h = document.createElement('th'); h.textContent = t; return h; }));
  const body = table.createTBody();
  rows.forEach((r, i) => { const tr = body.insertRow(); tr.className = r.me ? 'me' : ''; const dot = document.createElement('i'); dot.style.background = COLOURS[r.kit]; tr.insertCell().textContent = r.left ? '' : ordinal(i + 1); const n = tr.insertCell(); n.append(dot, r.name + (r.ai ? '' : r.me ? ' (you)' : '')); tr.insertCell().textContent = r.left ? 'left' : r.time ? clockText(r.time) : 'still riding'; if (over) { tr.insertCell().textContent = r.ai ? '' : r.downs; tr.insertCell().textContent = r.ai ? '' : r.crashes; } });
  panel(''); $('pbody').replaceChildren(table);
}

function tick(dt) {                            // one physics step
  for (const k in taps) { const on = touch.has(k); if (k === 'j' && on && !down[k]) trick = 0; taps[k] = on && !down[k] ? .2 : Math.max(0, taps[k] - dt); down[k] = on; }
  for (const k of ['s', 'd']) { const on = touch.has(k); if (on && !down[k] && airborne(q)) { taps.j = .2; trick = TRICKS[k]; } down[k] = on; }
  loud = Math.max(0, loud - dt);
  const input = AUTO || game.pilot ? autopilot(q, track, cars, [q, ...rivals]) : { steer: steering(), up: pressed('u') || (touch.on && q.v < 7 && !pressed('d')), down: pressed('d'), slide: pressed('s'), kick: taps.k > 0, boost: taps.b > 0, jump: taps.j > 0, ...(trick && { trick }) };   // on a phone the rider pushes off alone
  taps.j = 0;                                  // one press, one jump: air.js remembers it until you touch down
  if (game.pilot) Object.assign(input, game.pilot(q, rivals));
  if (shared) for (const e of stepOwn(q, rivals, input, dt, track, cars, cans)) { if (e.type === 'strike' || e.type === 'grab' || e.type === 'blast') net.claim(e); else onEvent(e); }
  else {
    stepTraffic(cars, q, dt, track, rand, q, LEVELS[level].cars);
    if (!q.finished) rec.add(q);
    stepRace(q, rivals, input, dt, track, cars, cans).forEach(onEvent);
  }
  if (!knowsKick && hints < 3 && !AUTO && mode === 'ride' && msgLeft <= 0 && !q.crashed) { const r = target(q, rivals); if (r) { hints++; say(touch.on ? `Tap ${CAST[q.who].move.button}` : `F to ${CAST[q.who].move.verb}`, 1.2, `${r.name} is in reach`); } }
  if (!knowsJump && !AUTO && mode === 'ride' && !q.h && !loud && !q.crashed) { const c = carAhead(q, cars), t = c && (c.s - q.s) / (q.v - c.v); if (c && cued !== c.id && t < 1.5 && t > .8) { cued = c.id; say(touch.on ? 'Tap Jump' : 'Space to jump', 1, 'Over the car, or onto its roof'); } }
  for (const r of rivals) if (r.form === 3 && r.load && !r.kick && !r.told && !q.crashed && around(r, [q]).length) { r.told = true; say(`${r.name}’s super attack!`, .9, 'Jump!'); loud = .8; }
  for (const r of rivals) if (moveOf(r) !== WEAPON || !r.load) r.told = false; else if (!r.told && r.kick < .1 && !r.crashed && !q.finished && q.s - r.s > -F.along && q.s - r.s < WEAPON.near + 1 && Math.abs(q.d - r.d) < WEAPON.reach + .6) { r.told = true; if (!loud) say(`${r.name} is swinging at you`, .9, `${touch.on ? `Tap ${CAST[q.who].move.button}` : 'F'} to block, or steer away`); }
  for (const r of rivals) { const now = mode === 'ride' && incoming(r, q); if (now && !r.flashed) { effects.glint(bodies[r.kit].tip(new THREE.Vector3())); audio.glint(); } r.flashed = now; }
  track.bends.forEach((b, i) => { if (i > warned && b.sharp && b.start < track.finish && b.start - q.s < 58 && b.start > q.s) { warned = i; say('Sharp bend', 1.8, `${b.dir > 0 ? '→' : '←'}  ${touch.on ? 'hold Slide' : 'hold Shift to slide'}`); } });
}

// ---------------------------------------------------------------- drawing
const fwd = new THREE.Vector3(), upV = new THREE.Vector3(), side = new THREE.Vector3(), mat = new THREE.Matrix4();
function place(o, s, d, turn) {                // stand something on the road at (s, d), turned from the road's direction
  const [x, z] = track.plan(s, d), h = track.heading(s), g = track.grade(s);
  o.position.set(x, track.roadY(s) - .0022 * d * d, z);
  fwd.set(Math.sin(h), -g, Math.cos(h)).normalize(); side.crossVectors(upV.set(0, 1, 0), fwd).normalize(); upV.crossVectors(fwd, side);
  o.quaternion.setFromRotationMatrix(mat.makeBasis(side, upV, fwd)); if (turn) o.rotateY(turn);
}
// A rider, as high as they are, and tipped back on a ramp.
function stand(o, r) { place(o, r.s, r.d, -r.psi); if (r.h) o.position.y += r.h; if (r.ramp) o.rotateX(-Math.atan2(RAMP.tall, RAMP.long)); }
// What a rider's boost and bruises look like, and the sound of a weapon as it comes round.
function show(b, r, x, dt) {
  effects.rider(b, r, x, dt, clock);
  if (r.kick > .05 && !(b.out > .05) && Math.abs(r.s - q.s) < 16) audio.swing(b.who);
  if (r.jolt > .7 && !(b.hurt > .7)) effects.hit(b, r.foe?.who ?? 'riko', r.v, r.joltSide);
  b.out = r.kick; b.hurt = r.jolt;
}
// The song that fits the moment, and how it should sound right now.
function soundtrack(idle) {
  const near = q.foe && !q.foe.crashed && Math.abs(q.foe.s - q.s) < 8 && (q.sore || q.foe.sore || q.streak), over = mode === 'done';
  audio.song(idle ? 'title' : over ? 'finish' : track.id, idle ? .5 : over ? .6 : clamp(.10 + q.v / 26 * .45 + (q.nitro > 0 ? .3 : 0) + (near ? .3 : 0) + (q.s > track.finish - 350 ? .2 : 0), 0, 1),
    mode === 'paused' || menu ? .25 : mode === 'ride' && q.crashed > 0 ? .72 : pace < .6 ? .8 : idle ? .93 : 1, mode === 'paused' ? .24 : idle || over ? .75 : .58);
}
let pace = 1;                                  // how fast time runs: below 1 in slow motion
const camPos = new THREE.Vector3(), look = new THREE.Vector3(), want = new THREE.Vector3(), wantLook = new THREE.Vector3(), feet = new THREE.Vector3(); let lift = 0;
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;                   // asked for less movement: everyone just stands in their pose
let flying = false, combo = 0, staged = null, since = 0, snap = true, camYaw = 0, fov = 62; const G = {};
function draw(dt) {
  const idle = mode === 'title' || mode === 'room'; let act = null;
  if (idle) {                                  // the opening of whoever you picked
    if (staged !== rider) { staged = rider; since = 0; }
    const from = since; since += dt; q.show = since; q.still = CALM; act = showAt(q.who, since, CALM);
    if (!CALM) for (const b of beats(q.who, from, since)) { if (b === 'slam') { shake = .55; effects.slam(rider); audio.thump(); } else if (b === 'puff') effects.puff(rider); else if (b === 'swing') audio.swing(q.who); }
  } else { staged = null; delete q.show; }
  stand(rider.root, q); rider.update(q, dt, clock);
  for (const b of Object.values(bodies)) if (b !== rider) b.root.visible = false;
  rivals.forEach((r, i) => {                   // only pose the ones you could see. Someone who lost their connection flickers
    const b = bodies[r.kit], gap = r.s - q.s; b.root.visible = !idle && gap > -14 && gap < 240 && !(r.away && clock * 5 % 1 < .5);
    if (!b.root.visible) return;
    stand(b.root, r); b.update(r, dt, clock + i * 1.7); smoke(r, b, dt); show(b, r, clamp(r.nitro * 5, 0, 1), dt);
    const near = gap < (LITE ? 24 : 45); if (b.near !== near) { b.near = near; for (const o of b.fine) o.visible = near; b.root.traverse(o => { if (o.isMesh) o.castShadow = near; }); }
  });
  ghostBody.root.visible = !shared && !!ghost && ghostOn && mode === 'ride' && q.time < ghost.time;
  if (ghostBody.root.visible) {
    ghostAt(ghost, q.time, G); stand(ghostBody.root, G); ghostBody.update(G, dt, clock);
    ghostBody.ghost.opacity = .6 * clamp((Math.hypot(G.s - q.s, G.d - q.d) - .8) / 3, .12, 1);   // fades when it would hide you
  }
  for (const c of cars) {
    let m = carMeshes.get(c.id); if (!m) { m = makeCar(models.wagon, c.tint); carMeshes.set(c.id, m); scene.add(m); }
    place(m, c.s, c.d, c.v < 0 ? Math.PI : 0); m.userData.seen(m.position.distanceTo(camera.position), c.v >= 0 === c.s > q.s);
  }
  const risk = mode === 'ride' && !q.h && !q.crashed && !q.finished ? carAhead(q, cars) : null; warning.visible = !!risk && clock * 6 % 1 < .8;
  if (risk) { warning.position.copy(carMeshes.get(risk.id).position); warning.position.y += 1.5; const k = innerWidth < innerHeight ? .12 : .085; warning.scale.set(k, k, 1); if (risk.v < 0 && honked !== risk.id) { honked = risk.id; audio.horn(); } }
  for (const [id, m] of carMeshes) if (!cars.some(c => c.id === id)) { scene.remove(m); m.userData.dispose(); carMeshes.delete(id); }

  rampMeshes.forEach((m, i) => { const r = track.ramps[i], gap = r ? r.s - q.s : 999; m.visible = gap > -14 && gap < 320; if (m.visible) place(m, r.s, r.d); });
  cans.forEach((c, i) => {
    const m = canMeshes[i], gap = c.s - q.s; m.visible = !c.taken && gap > -8 && gap < 260; if (!m.visible) return;
    place(m, c.s, c.d); const spin = m.children[0]; spin.rotation.y = clock * 2.4; spin.position.y = .62 + Math.sin(clock * 3 + i) * .07;
  });
  show(rider, q, act ? CALM ? 0 : act.glow : clamp(q.nitro * 5, 0, 1) * clamp((B.secs - q.nitro) * 8, 0, 1), dt);

  // chase camera: low and close in a tuck, swings wide in a slide
  const fast = clamp(q.v / 24, 0, 1), h = track.heading(q.s) - q.psi * .55, title = idle;
  camYaw = snap ? h : damp(camYaw, h, 6, dt);
  const tall = innerWidth < innerHeight, back = idle ? (tall ? 6.1 : 4.1) - (CALM ? 0 : .35 * Math.exp(-((since - 1.6) ** 2) / .9)) : lerp(3.5, 3.0, fast) + q.slide * .35 + (tall ? .9 : 0), high = lerp(1.80, 1.62, q.tuck) - q.slide * .22, orbit = title ? Math.PI - .82 + Math.sin((CALM ? 0 : since) * .35) * .30 : -q.slide * q.slideDir * .16;
  lift = snap ? q.h : damp(lift, q.h, airborne(q) ? 5 : 8, dt);      // the camera rises after you, and not as far
  const r = feet.copy(rider.root.position); r.y += lift * .72 - q.h; want.set(r.x - Math.sin(camYaw + orbit) * back, 0, r.z - Math.cos(camYaw + orbit) * back);
  want.y = r.y + high + (title ? -.35 - track.grade(q.s) * back : track.grade(q.s) * back);
  wantLook.set(r.x + Math.sin(camYaw) * (title ? 0 : 5), r.y + (title ? .85 + (act?.hop ?? 0) * .5 : .92 + (q.h - lift * .72) * .45 - track.grade(q.s) * 5), r.z + Math.cos(camYaw) * (title ? 0 : 5));
  const k = snap ? 1 : 1 - Math.exp(-14 * dt); camPos.lerp(want, 1); look.lerp(wantLook, k); if (snap) look.copy(wantLook); snap = false;
  shake = Math.max(0, shake - dt * 2.2);
  const j = shake * .10 + fast * fast * .006; camera.position.copy(camPos).add(want.set((Math.random() - .5) * j, (Math.random() - .5) * j, (Math.random() - .5) * j)); camera.lookAt(look);
  camera.rotateZ(q.lean * .055);
  const aside = idle ? 1 : 0; if (aside !== shift) { shift = aside; if (aside) camera.setViewOffset(innerWidth, innerHeight, tall ? 0 : -innerWidth * .24, tall ? innerHeight * .13 : 0, innerWidth, innerHeight); else camera.clearViewOffset(); }   // the menu takes one side, you the other
  punch = Math.max(0, punch - dt * 2.6);
  fov = damp(fov, title ? 48 : lerp(60, 82, fast) + (q.nitro > 0 ? 9 : 0) + (tall ? 12 : 0) - punch * 13, punch ? 9 : 4, dt); if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  blurPass.uniforms.amount.value = damp(blurPass.uniforms.amount.value, mode === 'ride' ? fast * fast * (.15 + (q.nitro > 0 ? .22 : q.boost > 0 ? .10 : 0)) : 0, 6, dt);
  smoke(q, rider, dt); fadeSmoke(dt); effects.update(dt); world.update(clock, r, q.s, camera); audio.update(q, mode !== 'ride'); soundtrack(idle);

  $('mph').textContent = Math.round(q.v * MPH); $('time').textContent = clockText(q.time);
  $('score').textContent = Math.round(q.score).toLocaleString(); $('run').textContent = q.slideRun > 1 ? `${Math.round(q.slideRun)} m  +${Math.round(q.slidePts)}` : '';
  $('place').textContent = ordinal(placeOf(q, rivals)); $('of').textContent = `of ${rivals.length + 1}`;
  $('combo').hidden = !q.chain; if (q.chain) { $('mult').textContent = `×${multiplier(q)}`; $('pot').textContent = Math.round(q.pot).toLocaleString(); $('fuse').style.transform = `scaleX(${clamp(q.hold / COMBO.hold, 0, 1)})`; }
  if (q.power !== powered) { powered = q.power; const full = powered >= SUPER.hits; for (const p of document.querySelectorAll('.power')) { p.classList.toggle('full', full); [...p.children].forEach((o, i) => o.classList.toggle('on', i < powered)); } $('bkick').classList.toggle('ready', full); $('kword').textContent = full ? 'Super' : CAST[q.who ?? 'riko'].move.button; }
  const inAir = airborne(q); if (inAir !== flying) { flying = inAir; for (const [id, up, on] of [['bjump', 'Kickflip', 'Jump'], ['bslide', 'Grab', 'Slide'], ['bbrake', 'Backflip', 'Brake']]) $(id).textContent = inAir ? up : on; }
  const slung = q.nitro > 0 ? q.nitro / B.secs : q.boost / 1.7; $('draft').style.opacity = q.wake || slung > 0 ? 1 : 0; $('draft').firstElementChild.textContent = slung > 0 ? 'Boost' : q.charge >= 1 ? 'Pull out!' : 'Slipstream'; $('charge').style.transform = `scaleX(${slung > 0 ? slung : q.charge})`;
  for (const t of document.querySelectorAll('.tank')) [...t.children].forEach((b, i) => { const x = clamp(q.tank - i, 0, 1); b.firstElementChild.style.transform = `scaleX(${x})`; b.classList.toggle('full', x === 1); });
  const foe = q.foe, fight = foe && !q.finished && (q.balance < 1 || foe.balance < 1 || foe.crashed > 0) && Math.abs(foe.s - q.s) < 40;
  $('fight').style.opacity = fight ? 1 : 0;
  if (fight) { $('foe').textContent = foe.name; for (const [id, r] of [['mybal', q], ['foebal', foe]]) { const left = r.crashed ? 0 : r.balance; $(id).style.transform = `scaleX(${left})`; $(id).classList.toggle('low', left <= F.hurt); } }
  if (q.hits !== combo) { combo = q.hits; [...$('hits').children].forEach((o, i) => o.classList.toggle('on', i < combo)); }
  const split = !shared && ghost && ghostOn && !q.finished ? q.time - ghostTime(ghost, q.s) : null; $('split').textContent = split === null ? '' : `${split < 0 ? '−' : '+'}${Math.abs(split).toFixed(1)} ghost`; $('split').className = split < 0 ? 'up' : 'down';
  if ((msgLeft -= dt) <= 0) $('msg').classList.remove('on');
  drawMap(); composer.render(dt);
}
const mg = $('map').getContext('2d');
function drawMap() {                           // the next stretch of road, heading up
  mg.clearRect(0, 0, 120, 160); const [ox, oz] = track.plan(q.s, 0), h = track.heading(q.s), C = Math.cos(h), S = Math.sin(h);
  const at = (s, d = 0) => { const [x, z] = track.plan(s, d), dx = x - ox, dz = z - oz; return [60 - (dx * C - dz * S) * .5, 140 - (dx * S + dz * C) * .5]; };
  mg.beginPath(); for (let s = Math.max(0, q.s - 30); s < Math.min(track.length, q.s + 270); s += 6) mg.lineTo(...at(s));
  mg.lineWidth = 3; mg.lineJoin = 'round'; mg.strokeStyle = 'rgba(255,255,255,.9)'; mg.stroke();
  const dot = (s, d, c, r) => { if (s < q.s - 30 || s > q.s + 270) return; mg.fillStyle = c; mg.beginPath(); mg.arc(...at(s, d * 1.6), r, 0, 7); mg.fill(); };
  if (ghostBody.root.visible) dot(G.s, G.d, '#7fdcff', 3.5);
  for (const p of track.ramps) if (p.s > q.s - 30 && p.s < q.s + 270) { const [x, y] = at(p.s, p.d * 2.2); mg.fillStyle = '#ffb27a'; mg.beginPath(); mg.moveTo(x, y - 5); mg.lineTo(x + 4.5, y + 3.5); mg.lineTo(x - 4.5, y + 3.5); mg.fill(); }
  for (const c of cans) if (!c.taken) dot(c.s, c.d, '#4fc3ff', 2.5);
  const risk = carAhead(q, cars); mg.lineWidth = 1.5; mg.strokeStyle = '#14110d';
  for (const c of cars) if (c.s > q.s - 30 && c.s < q.s + 270) { const [x, y] = at(c.s, c.d * 3); mg.fillStyle = c === risk ? '#ff3b2e' : '#fff'; mg.beginPath(); mg.rect(x - 3.5, y - 5, 7, 10); mg.fill(); mg.stroke(); }
  for (const r of rivals) dot(r.s, r.d, shared && !r.ai ? '#fff' : '#ff6a4d', shared && !r.ai ? 4.5 : 3.5);
  mg.fillStyle = '#ffb547'; mg.beginPath(); mg.arc(60, 140, 4.5, 0, 7); mg.fill();
}

const time = timer(performance.now()); let frames = 0, span = 0, before = 0, settled = false;
// Slow machine: draw fewer pixels, then drop the glow. If that does not make it faster, the
// limit is elsewhere (a phone in low power mode is capped at 30), so put the quality back.
function tune(real) {
  if (settled || mode !== 'ride' || real > .2) return;
  span += real; if (++frames < 90) return;
  const avg = span / frames; frames = span = 0;
  if (before && avg > before.avg * .93) { ratio = before.ratio; bloom.enabled = true; settled = true; resize(); return; }
  if (avg < 1 / 50) { before = 0; return; }
  before = { avg, ratio };
  if (ratio > .75) { ratio = Math.max(.75, ratio * .78); resize(); } else if (bloom.enabled) bloom.enabled = false; else settled = true;
}
function frame(now) {
  requestAnimationFrame(frame);
  const t = time(now), real = t.real, dt = t.dt * (pace = shared || CALM || mode !== 'ride' ? 1 : slow.next(real)); clock += dt;   // friends share one clock, so no slow motion there
  net.frame(shared ? q : null, dt);
  if (shared) {
    rivals = net.views; for (const e of net.news(q)) onEvent(e);
    if (shared && net.race) { countdown(); for (let n = net.steps(q, DT); n > 0; n--) tick(DT); }
  } else if (mode === 'ride' || mode === 'done') { acc += dt; while (acc >= DT) { tick(DT); acc -= DT; } }
  if (mode === 'done') doneFor += dt;
  draw(dt);
  tune(real);
}
fresh(); lineUpSolo(); loadGhost(); picker.show(who, wish, level); panel(); renderer.compile(scene, camera); if (AUTO) begin(); else if (lobby.resume()) openRoom();
performance.mark('built'); draw(1 / 60); snap = true; performance.mark('drawn');
$('loading').remove();
requestAnimationFrame(frame);

// For checking the game from outside: jump ahead without waiting for real time.
Object.defineProperties(game, Object.getOwnPropertyDescriptors({
  get q() { return q; }, get rivals() { return rivals; }, bloom, get world() { return world; }, get ghost() { return ghost; }, set ghost(g) { ghost = g; }, get net() { return net; }, get shared() { return shared; }, get mode() { return mode; }, get rider() { return rider; }, get cars() { return cars; }, get rec() { return rec; }, get cans() { return cans; }, get track() { return track; }, get who() { return who; }, effects, pick, setRoad: goTo, renderer, scene, camera, get ratio() { return ratio; },
  showTo(at) { while (since < at) { clock += 1 / 60; draw(1 / 60); } return since; },
  advance(secs) { for (let t = 0; t < secs; t += 1 / 60) { clock += 1 / 60; if (mode !== 'paused') { tick(DT); tick(DT); } if (secs - t < 1.2) { rider.update(q, 1 / 60, clock); if (t > 0) effects.update(1 / 60); } } snap = true; draw(1 / 60); return { s: q.s | 0, mph: q.v * MPH | 0, slide: q.slide, crashes: q.crashes }; },
}));
window.game = game;
