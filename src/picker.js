// Tiles to choose a rider. Used on the title screen and in the lobby.
import { CAST } from './cast.js';

export function makePicker(root, pick) {       // pick(id) is called when someone is chosen
  const tiles = {}, group = document.createElement('div'), line = document.createElement('p'); let now = 'classic';
  group.className = 'tiles'; group.setAttribute('role', 'group'); group.setAttribute('aria-label', 'Your rider'); line.className = 'about'; line.setAttribute('aria-live', 'polite');
  for (const [id, x] of Object.entries(CAST)) {
    const b = tiles[id] = document.createElement('button'), img = document.createElement('img'), name = document.createElement('b'); b.type = 'button'; b.dataset.id = id; img.src = `assets/art/rider-${id}.webp`; img.alt = ''; img.draggable = false; name.textContent = x.name; b.append(img, name);
    b.addEventListener('click', e => { e.stopPropagation(); b.blur(); pick(id); }); group.append(b);
  }
  root.replaceChildren(group, line);
  return {
    show(id) { now = id; line.textContent = CAST[id].about; for (const [k, b] of Object.entries(tiles)) b.setAttribute('aria-pressed', k === id); },
    step(by) { const ids = Object.keys(tiles); pick(ids[(ids.indexOf(now) + by + ids.length) % ids.length]); },
  };
}
