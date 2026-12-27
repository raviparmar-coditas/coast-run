// Tiles to choose a rider, a road and how hard the race is. Used on the title screen and in the lobby.
import { CAST } from './cast.js';
import { COURSES } from './courses.js';
import { LEVELS } from './levels.js';

// pick('who' | 'road' | 'level', id) is called when something is chosen. note(road): the small line under a road.
// tabs: on a phone, show three buttons with what is chosen, and only the row of the one you tapped. Which screens are that small is up to the page's styles.
export function makePicker(root, pick, note = () => '', tabs = false) {
  const tiles = { who: {}, road: {}, level: {} }, now = { who: 'riko', road: 'coast', level: 'normal' }, plain = document.createElement('span'), line = document.createElement('p'); line.className = 'about'; line.setAttribute('aria-live', 'polite');
  const row = (what, title, list, art) => {
    const box = document.createElement('div'), group = document.createElement('div'); box.className = `row ${what}`; group.className = 'tiles'; group.setAttribute('role', 'group'); group.setAttribute('aria-label', title);
    for (const [id, x] of Object.entries(list)) {
      const b = document.createElement('button'), img = document.createElement('img'), name = document.createElement('b'); b.type = 'button'; b.dataset.id = id; if (!art) { b.append(x.name); b.addEventListener('click', e => { e.stopPropagation(); b.blur(); pick(what, id); }); tiles[what][id] = b; group.append(b); continue; } img.src = `assets/art/${art}-${id}.webp`; img.alt = ''; img.draggable = false; name.textContent = x.name; b.append(img, name);
      if (what === 'road') { const s = document.createElement('small'); b.append(s); }
      b.addEventListener('click', e => { e.stopPropagation(); b.blur(); pick(what, id); }); tiles[what][id] = b; group.append(b);
    }
    box.append(group); return box;
  };
  root.replaceChildren(row('who', 'Rider', CAST, 'rider'), line, row('road', 'Road', COURSES, 'road'), row('level', 'Difficulty', LEVELS)); root.querySelector('.level').append(plain);
  // On a small screen the roads are a row you swipe: bring the chosen one to the middle.
  const centre = smooth => { const b = tiles.road[now.road], row = b.parentElement; if (row.scrollWidth > row.clientWidth) row.scrollTo({ left: b.offsetLeft - row.firstChild.offsetLeft - (row.clientWidth - b.offsetWidth) / 2, behavior: smooth ? 'smooth' : 'instant' }); };
  const tab = {}, open = what => { root.dataset.open = what; for (const [k, b] of Object.entries(tab)) b.setAttribute('aria-expanded', k === what); centre(); };
  if (tabs) {
    const bar = document.createElement('div'); bar.className = 'tabs';
    for (const [what, title] of [['who', 'Rider'], ['road', 'Road'], ['level', 'Level']]) { const b = tab[what] = document.createElement('button'); b.type = 'button'; b.append(document.createElement('small'), document.createElement('b')); b.firstChild.textContent = title; b.addEventListener('click', e => { e.stopPropagation(); b.blur(); open(what); }); bar.append(b); }
    root.append(bar); open('who');
  }
  const picker = {
    // locked: you may look at the roads and levels but not choose, because the host does.
    show(who, road, level, locked = false) {
      Object.assign(now, { who, road, level }); plain.textContent = LEVELS[level].about; if (line.textContent !== CAST[who].about) { line.textContent = CAST[who].about; if (!matchMedia('(prefers-reduced-motion: reduce)').matches) line.animate([{ opacity: 0, transform: 'translateX(-10px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' }); }
      for (const what of ['who', 'road', 'level']) for (const [id, b] of Object.entries(tiles[what])) { b.setAttribute('aria-pressed', id === now[what]); if (what !== 'who') b.disabled = locked; if (what === 'road') b.lastChild.textContent = note(id); }
      if (tabs) for (const [what, list] of [['who', CAST], ['road', COURSES], ['level', LEVELS]]) tab[what].lastChild.textContent = list[now[what]].name;
      centre(true);
    },
    step(what, by) { const ids = Object.keys(tiles[what]); pick(what, ids[(ids.indexOf(now[what]) + by + ids.length) % ids.length]); },
  };
  return picker;
}
