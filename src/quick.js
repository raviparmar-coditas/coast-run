// Scenery that never moves: three.js would look over every piece again for every layer of every picture. This skips that, except while
// something it depends on has changed: the light, or the size of the picture (its helper pictures are then made anew, and the old ones are gone).
// Each piece keeps count for itself, because one that is out of view when the size changes has to be looked over when it comes into view.
const LOOKS = 3;                                       // how often: the helper pictures may be made in the middle of the first one
export function quick(nodes, dimmed) {
  const look = nodes.needsRefresh.bind(nodes), seen = new WeakMap(); let size = '', turn = 0;
  const due = o => { let s = seen.get(o); if (!s) seen.set(o, s = { turn, left: LOOKS }); else if (s.turn !== turn) { s.turn = turn; s.left = LOOKS; } return s.left > 0 && s.left--; };
  nodes.needsRefresh = o => { if (!o.object.static || due(o) || dimmed()) return look(o); const m = o.getMonitor(), had = m.hasNode; m.hasNode = false; const is = look(o); m.hasNode = had; return is; };
  return { frame(w, h) { const now = `${w}x${h}`; if (now !== size) { size = now; turn++; } } };      // call it before each picture
}
