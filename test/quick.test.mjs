// The shortcut that spares scenery which never moves. It must not outlive a change of picture size: three.js throws the old pictures away, and whatever still points at them turns the screen black.
import test from 'node:test'; import assert from 'node:assert/strict'; import { quick } from '../src/quick.js';
const setUp = () => { let bright = false; const nodes = { needsRefresh: o => o.getMonitor().hasNode }, monitor = { hasNode: true }, thing = still => ({ object: { static: still }, getMonitor: () => monitor }); return { nodes, monitor, thing, q: quick(nodes, () => bright), dim: v => { bright = v; } }; };
const settle = (q, nodes, o, w = 1280, h = 720) => { for (let i = 0; i < 10; i++) { q.frame(w, h); nodes.needsRefresh(o); } };
test('scenery that never moves is skipped, riders are not', () => { const { nodes, thing, monitor, q } = setUp(), hill = thing(true); settle(q, nodes, hill); assert.equal(nodes.needsRefresh(hill), false); assert.equal(nodes.needsRefresh(thing(false)), true); assert.equal(monitor.hasNode, true, 'and it puts things back'); });
test('a new picture size, wider, taller or coarser: everything is looked over again, then skipped again', () => {
  const { nodes, thing, q } = setUp(), hill = thing(true); settle(q, nodes, hill);
  for (const [w, h] of [[998, 562], [998, 700], [1280, 720]]) { for (let i = 0; i < 2; i++) { q.frame(w, h); assert.equal(nodes.needsRefresh(hill), true, `${w}x${h}, picture ${i}`); } settle(q, nodes, hill, w, h); assert.equal(nodes.needsRefresh(hill), false); }
});
test('a change of light still looks everything over', () => { const { nodes, thing, q, dim } = setUp(), hill = thing(true); settle(q, nodes, hill); dim(true); assert.equal(nodes.needsRefresh(hill), true); });
test('scenery that was out of view when the size changed is looked over when it comes into view', () => {
  const { nodes, thing, q } = setUp(), hill = thing(true), tree = thing(true); for (let i = 0; i < 10; i++) { q.frame(1280, 720); nodes.needsRefresh(hill); nodes.needsRefresh(tree); } assert.equal(nodes.needsRefresh(tree), false);
  for (let i = 0; i < 300; i++) { q.frame(998, 562); nodes.needsRefresh(hill); } assert.equal(nodes.needsRefresh(hill), false);
  for (let i = 0; i < 2; i++) { q.frame(998, 562); assert.equal(nodes.needsRefresh(tree), true, `look ${i}`); } for (let i = 0; i < 10; i++) { q.frame(998, 562); nodes.needsRefresh(tree); } assert.equal(nodes.needsRefresh(tree), false);
});
