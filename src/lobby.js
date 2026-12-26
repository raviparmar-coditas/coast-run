// The Race friends screen: name, room code, who is here, and the start button. Everything about riding is elsewhere.
import { qrcode } from '../vendor/qrcode/qrcode.js';
import { CAST } from './cast.js';
import { COURSES } from './courses.js';
import { LEVELS } from './levels.js';
import { makePicker } from './picker.js';

const $ = id => document.getElementById(id), NAME = 'coast-run-name', SEAT = 'coast-run-seat';
export const COLOURS = ['#e9e5da', '#c8543a', '#3c93a3', '#e0507c', '#e3b03a', '#6f9a55'];   // by kit, as the shirts
const keep = (box, k, v) => { try { if (v === null) box.removeItem(k); else box.setItem(k, v); } catch { } }, recall = (box, k) => { try { return box.getItem(k); } catch { return null; } };

// mine(): the rider and road you picked. pick(what, id): you picked another.
export function makeLobby({ net, back, mine, pick }) {
  let busy = false; const picker = makePicker($('fpicker'), pick);
  const note = (m = '') => { $('fnote').textContent = m; };
  const name = () => { const n = $('fname').value.trim() || 'Rider'; keep(localStorage, NAME, n); return n; };
  const wait = on => { busy = on; for (const b of $('fform').querySelectorAll('button')) b.disabled = on; };
  const seat = () => { try { return JSON.parse(recall(sessionStorage, SEAT)); } catch { return null; } };
  $('fname').value = recall(localStorage, NAME) ?? '';
  $('fcode').value = (new URLSearchParams(location.search).get('room') ?? '').toUpperCase().slice(0, 4);

  if ($('fcode').value.length === 4) { $('friends').classList.add('invited'); document.querySelector('.forcode').textContent = 'You are invited to room'; $('fcreate').textContent = 'Or create your own room'; }
  $('fcreate').addEventListener('click', () => { if (busy) return; wait(true); note('Opening a room…'); net.create(name(), mine().who, mine().road, mine().level); });
  $('fform').addEventListener('submit', e => { e.preventDefault(); if (busy) return; const code = $('fcode').value.trim().toUpperCase(); if (code.length !== 4) return note('A room code has four letters.'); wait(true); note('Joining…'); net.join(code, name(), seat()?.code === code ? seat().token : undefined, mine().who); });
  $('fstart').addEventListener('click', () => net.start());
  $('fleave').addEventListener('click', () => { keep(sessionStorage, SEAT, null); net.leave(); lobby.show(); });
  $('fback').addEventListener('click', () => { keep(sessionStorage, SEAT, null); net.leave(); lobby.hide(); back(); });
  $('fcopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('flink').textContent); note('Link copied.'); } catch { getSelection().selectAllChildren($('flink')); note('Press ⌘C or Ctrl+C to copy the link.'); } });

  function room(m) {
    const inside = !!m, host = inside && m.host === m.you, here = inside ? m.players.filter(p => p.on).length : 0;
    $('fform').hidden = inside; $('froom').hidden = !inside; $('fback').hidden = inside; $('friends').classList.toggle('guest', inside && !host); if (!inside) return;
    $('fcodebig').textContent = m.code; picker.show(m.players.find(p => p.id === m.you).who, m.road, m.level, !host); $('froad').textContent = host ? '' : `${m.players.find(p => p.id === m.host).name} picked ${COURSES[m.road].name}, ${LEVELS[m.level].name}`;
    $('fhow').textContent = m.lan ? 'Friends on the same WiFi scan this, or open' : 'Friends scan this, or open';
    const local = /^(localhost|127\.|\[::1\])/.test(location.host), origin = local ? m.lan : location.origin, link = origin && `${origin}/?room=${m.code}`;
    $('finvite').hidden = !link; $('flonely').hidden = !!link;
    if (link && $('flink').textContent !== link) { $('flink').textContent = link; const c = qrcode(0, 'M'); c.addData(link); c.make(); $('fqr').src = c.createDataURL(6, 12); }
    $('flist').replaceChildren(...m.players.map(p => { const li = document.createElement('li'), dot = document.createElement('i'), who = document.createElement('span'), tag = document.createElement('small'); dot.className = 'face'; dot.style.background = `url(assets/art/rider-${p.who}.webp) center / cover ${COLOURS[p.kit]}`; dot.style.borderColor = COLOURS[p.kit]; dot.title = CAST[p.who].name; who.textContent = p.name; tag.textContent = [p.id === m.you && 'you', p.id === m.host && 'host', !p.on && 'reconnecting'].filter(Boolean).join(', '); li.append(dot, who, tag); return li; }));
    $('fstart').hidden = !host; $('fstart').disabled = here < 2 || m.racing;
    $('fwait').textContent = m.racing ? 'A race is on. You are in the next one.' : host ? (here < 2 ? 'Waiting for someone to join…' : `${here} riding. Computer rivals fill the other places.`) : 'Waiting for the host to start…';
  }

  const lobby = {
    show(message = '') { $('friends').hidden = false; wait(false); note(message); room(net.room); if (!net.room && !matchMedia('(pointer: coarse)').matches) (($('fname').value ? $('fcode') : $('fname'))).focus(); },
    hide() { $('friends').hidden = true; document.activeElement?.blur(); },
    get open() { return !$('friends').hidden; },
    room(m) { if (lobby.open) { wait(false); note(); } room(m); },
    seated(s) { keep(sessionStorage, SEAT, JSON.stringify({ code: s.code, token: s.token })); },
    failed(m) { if (m.why === 'code') keep(sessionStorage, SEAT, null); lobby.show(m.m); },
    // After a reload in the middle of things: straight back to your seat. An invitation link opens the screen with its code.
    resume() { const s = seat(); if (s?.code) { net.join(s.code, name(), s.token, mine().who); return true; } return !!$('fcode').value; },
  };
  return lobby;
}
