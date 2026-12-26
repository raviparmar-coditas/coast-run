// Tiles to choose a rider and a road. Used on the title screen and in the lobby.
import { CAST } from './cast.js';
import { COURSES } from './courses.js';

// pick('who' | 'road', id) is called when something is chosen. note(road): the small line under a road.
export function makePicker(root, pick, note = () => '') {
  const tiles = { who: {}, road: {} }, now = { who: 'riko', road: 'coast' }, line = document.createElement('p'); line.className = 'about'; line.setAttribute('aria-live', 'polite');
  const row = (what, title, list, art) => {
    const box = document.createElement('div'), group = document.createElement('div'); box.className = `row ${what}`; group.className = 'tiles'; group.setAttribute('role', 'group'); group.setAttribute('aria-label', title);
    for (const [id, x] of Object.entries(list)) {
      const b = document.createElement('button'), img = document.createElement('img'), name = document.createElement('b'); b.type = 'button'; b.dataset.id = id; img.src = `assets/art/${art}-${id}.webp`; img.alt = ''; img.draggable = false; name.textContent = x.name; b.append(img, name);
      if (what === 'road') { const s = document.createElement('small'); b.append(s); }
      b.addEventListener('click', e => { e.stopPropagation(); b.blur(); pick(what, id); }); tiles[what][id] = b; group.append(b);
    }
    box.append(group); return box;
  };
  root.replaceChildren(row('who', 'Rider', CAST, 'rider'), line, row('road', 'Road', COURSES, 'road'));
  const picker = {
    // locked: you may look at the roads but not choose one, because the host does.
    show(who, road, locked = false) {
      Object.assign(now, { who, road }); if (line.textContent !== CAST[who].about) { line.textContent = CAST[who].about; if (!matchMedia('(prefers-reduced-motion: reduce)').matches) line.animate([{ opacity: 0, transform: 'translateX(-10px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' }); }
      for (const what of ['who', 'road']) for (const [id, b] of Object.entries(tiles[what])) { b.setAttribute('aria-pressed', id === now[what]); if (what === 'road') { b.disabled = locked; b.lastChild.textContent = note(id); } }
      const b = tiles.road[road], row = b.parentElement; if (row.scrollWidth > row.clientWidth) row.scrollTo({ left: b.offsetLeft - row.firstChild.offsetLeft - (row.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });      // on a small screen the roads are a row you swipe
    },
    step(what, by) { const ids = Object.keys(tiles[what]); pick(what, ids[(ids.indexOf(now[what]) + by + ids.length) % ids.length]); },
  };
  return picker;
}
