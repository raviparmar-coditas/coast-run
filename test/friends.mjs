// Several real Chromes race each other in one room, steered by the autopilot. One each: Chrome slows down tabs it does not show.  node test/friends.mjs <out dir> [url]
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const ROAD = process.env.ROAD ?? 'mountain';       // which road the three of them race on
const out = process.argv[2], base = process.argv[3] ?? 'http://localhost:3000', first = 9700 + process.pid % 250, wait = ms => new Promise(r => setTimeout(r, ms));
mkdirSync(out, { recursive: true }); const browsers = [];
async function browser() {
  const port = first + browsers.length, profile = mkdtempSync(join(tmpdir(), 'friends-'));
  const chrome = spawn(process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', 'about:blank'], { stdio: 'ignore' }); browsers.push({ chrome, profile });
  for (let i = 0; i < 80; i++) { const l = await fetch(`http://127.0.0.1:${port}/json`).then(r => r.json()).catch(() => []), t = l.find(t => t.type === 'page'); if (t) return t; await wait(150); } throw Error('Chrome did not start');
}
let code = 0; const fail = m => { code = 1; console.log('FAILED', m); };
async function page(name, url, w, h, phone) {
  const t = await browser(), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0, n = 0; const open = new Map(), send = (method, params = {}) => new Promise(r => { open.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { open.get(d.id)(d); open.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') fail(`${name}: ${d.params.exceptionDetails.exception?.description}`); };
  const run = async e => { const r = (await send('Runtime.evaluate', { expression: `(async()=>(${e}))()`, awaitPromise: true, returnByValue: true, userGesture: true })).result; if (r.exceptionDetails) throw Error(`${name}: ${r.exceptionDetails.exception?.description}`); return r.result.value; };
  const until = async (e, secs = +(process.env.PATIENCE ?? 15)) => { for (let i = 0; i < secs * 10; i++) { if (await run(e).catch(() => false)) return; await wait(100); } throw Error(`${name}: gave up waiting for ${e}`); };
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: !!phone }); if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.navigate', { url }); await until('!!window.game', 25);
  return { name, run, until, send, shot: async k => { const p = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 }); writeFileSync(join(out, `${name}-${String(n++).padStart(2, '0')}-${k}.jpg`), Buffer.from(p.result.data, 'base64')); } };
}
const click = s => `document.querySelector('${s}').click()`, type = (s, v) => `(document.querySelector('${s}').value='${v}')`;
const pilot = `(game.pilot=(q,o)=>({kick:o.some(r=>!r.away&&!r.crashed&&Math.abs(r.s-q.s)<1.6&&Math.abs(r.d-q.d)<1.5),boost:q.tank>=1&&Math.abs(game.track.curvature(q.s+30))<.01}),1)`;
try {
  const a = await page('host', base, 1100, 620); await a.shot('title'); await a.run(click('#bfriends')); await a.run(type('#fname', 'Ravi')); await a.run(click('#fcreate')); await a.until('!!game.net.room');
  const room = await a.run('game.net.room.code'); console.log('room', room, 'link', await a.run(`document.querySelector('#flink').textContent`));
  const b = await page('phone', `${base}/?room=${room}`, 390, 844, true); await b.shot('invited'); await b.run(type('#fname', 'Asha')); await b.run(click('#fjoin')); await b.until('!!game.net.room');
  const c = await page('laptop', base, 1100, 620); await c.run(click('#bfriends')); await c.run(type('#fname', 'Sam')); await c.run(type('#fcode', room.toLowerCase())); await c.run(click('#fjoin')); await c.until('!!game.net.room');
  await a.until('game.net.room.players.length===3');
  for (const [p, who] of [[a, 'ren'], [b, 'bones'], [c, 'volt']]) await p.run(click(`#fpicker [data-id="${who}"]`)); await a.run(click(`#fpicker [data-id="${ROAD}"]`));      // everyone picks a rider, the host picks the road
  for (const p of [a, b, c]) await p.until(`game.net.room.road==='${ROAD}'&&game.net.room.players.map(p=>p.who).join()==='ren,bones,volt'&&game.track.id==='${ROAD}'`); await wait(300); await a.shot('lobby'); await b.shot('lobby');
  const all = [a, b, c]; for (const p of all) await p.run(pilot); await a.run(click('#fstart')); for (const p of all) await p.until('game.shared');
  await wait(2200); await Promise.all(all.map(p => p.shot('countdown'))); await wait(5500);
  for (let i = 0; i < 3; i++) { await Promise.all(all.map(p => p.shot('race'))); await wait(4000); }
  console.log('frames a second', await Promise.all(all.map(p => p.run(`new Promise(r=>{let n=0,t=performance.now();const f=()=>{n++;performance.now()-t<1000?requestAnimationFrame(f):r(n)};f()})`))));
  const see = await Promise.all(all.map(p => p.run(`({t:game.net.time(),me:[game.q.id,game.q.s,game.q.d,game.q.v],see:game.rivals.filter(r=>!r.ai).map(r=>[r.id,r.s,r.d]),cars:game.cars.map(c=>[c.id,c.s])})`)));
  for (const x of see) for (const [id, s] of x.see) { const y = see.find(z => z.me[0] === id), truth = y.me[1] + (x.t - y.t) * y.me[3]; console.log(`${x.me[0]} sees ${id} ${(s - truth).toFixed(2)} m from the truth`); if (Math.abs(s - truth) > 3) fail('too far off'); }
  await b.run(`dispatchEvent(new KeyboardEvent('keydown',{code:'KeyP'}))`); await wait(300); await b.shot('menu'); const s0 = await b.run('game.q.s'); await wait(500); if (await b.run('game.q.s') <= s0) fail('the menu stopped the race'); await b.run(click('#bresume'));
  const seat = await c.run('game.net.seat.id'); await c.send('Page.reload'); await wait(1000); await c.until('window.game&&game.shared', 20); if (await c.run('game.net.seat.id') !== seat) fail('lost the seat in a reload'); else console.log('reload: same seat, at', await c.run('game.q.s|0'), 'm'); await c.run(pilot);
  {                                                    // jump near the line: whole races are covered by net.test.mjs
    for (const [i, p] of all.entries()) await p.run(`(game.q.s=${2150 - i * 25},game.q.d=1.8,1)`);
    for (const p of all) await p.until(`game.mode==='done'`, 170); await a.shot('home'); for (const p of all) await p.until(`document.querySelectorAll('#pbody tbody tr').length===6`, 70); await a.shot('results'); await b.shot('results');
    const boards = await Promise.all(all.map(p => p.run(`[...document.querySelectorAll('#pbody tbody tr')].map(r=>r.innerText.replace(' (you)','').replace(/\\s+/g,' ')).join(' | ')`))); console.log(boards[0]); if (new Set(boards).size !== 1) fail('boards differ: ' + boards.join('\n'));
    for (const p of all) await p.run(click('#blobby')); await a.until(`!document.querySelector('#fstart').disabled`); await a.run(click('#fstart')); for (const p of all) await p.until('game.shared'); console.log('second race started');
  }
  await b.run(click('#bleave')); await a.until('game.net.room.players.length===2'); console.log('left cleanly; mode', await b.run('game.mode'));
  if (process.env.SERVER) {                            // its process number: see what happens when the host's computer stops
    process.kill(+process.env.SERVER); await a.until(`document.querySelector('#msg').innerText.includes('Connection lost')`, 5); await a.shot('lost'); await a.until(`!document.querySelector('#friends').hidden`, 16); await a.shot('gone'); console.log('host stopped:', await a.run(`document.querySelector('#fnote').textContent`)); await a.run(click('#fback')); if (await a.run('game.mode') !== 'title') fail('cannot go back to solo');
  }
} catch (e) { fail(e.message); }
for (const b of browsers) b.chrome.kill(); await wait(300); for (const b of browsers) try { rmSync(b.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { }
console.log(code ? 'NOT OK' : 'OK'); process.exit(code);
