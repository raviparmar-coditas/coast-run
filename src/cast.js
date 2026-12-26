// Who you can ride as. Pure data, shared with the server, which checks names against it. All designs are our own.
//
// Each has a body of their own in assets/<id>.glb (tools/bake_rider.py), and everyone rides the same.
// own: the colour of their clothes when you ride solo; in a shared race that is the player's colour. boost: which effect they get (effects.js).
// move: the words for their attack; finish: the third hit of a combo. weapon: what they fight with (weapons.js), all of one and the same strength (WEAPON in fight.js).
// arc: the colour a swing leaves in the air. Their opening on the first screen is in show.js.
export const CAST = {
  riko: { name: 'Riko', about: 'Slugger with a baseball bat. Leaves a trail of stars', move: { button: 'Swing', verb: 'swing your bat', did: 'Whacked', finish: 'Home run', got: 'hit you with a bat' }, own: '#ff3d7f', weapon: 'bat', arc: [2.4, .5, 1.3], boost: 'stars' },
  spark: { name: 'Spark', about: 'Staff fighter. Hair turns gold on boost', move: { button: 'Strike', verb: 'swing your staff', did: 'Struck', finish: 'Falling star', got: 'hit you with a staff' }, own: '#f0b429', weapon: 'staff', arc: [.35, .8, 2.6], boost: 'aura' },
  kage: { name: 'Kage', about: 'Ninja with twin blades. Leaves a trail of smoke', move: { button: 'Slice', verb: 'swing your blades', did: 'Sliced', finish: 'Shadow cross', got: 'got you with twin blades' }, own: '#d11f35', weapon: 'blade', arc: [1.5, .25, 1.9], boost: 'smoke' },
  volt: { name: 'Volt', about: 'Android with a shock hammer. Runs on lightning', move: { button: 'Smash', verb: 'swing your hammer', did: 'Smashed', finish: 'Thunder slam', got: 'hit you with a hammer' }, own: '#ff7a14', weapon: 'hammer', arc: [.2, 1.5, 2.4], boost: 'sparks' },
  bones: { name: 'Bones', about: 'Reaper with a scythe. Burns with green fire', move: { button: 'Reap', verb: 'swing your scythe', did: 'Reaped', finish: 'Grim harvest', got: 'caught you with a scythe' }, own: '#7a3fd0', weapon: 'scythe', arc: [.2, 2.2, .7], boost: 'ghost' },
  ren: { name: 'Ren', about: 'Swordmaster. Rides the wind', move: { button: 'Slash', verb: 'swing your katana', did: 'Slashed', finish: 'Wind cut', got: 'slashed you with a katana' }, own: '#1fb5a3', weapon: 'katana', arc: [.5, 2.0, 1.9], boost: 'wind' },
};
export const riderId = id => typeof id === 'string' && Object.hasOwn(CAST, id) ? id : 'riko';

// The computer rivals, by kit, and who each likes to be. If a person has taken theirs, they pick another.
const FAVOURITE = ['riko', 'kage', 'spark', 'bones', 'volt', 'ren'];
// riders: [{ id, kit, ai, who }]. Returns { id: who }. Every device works this out for itself, so it may only depend on the riders.
export function castFor(riders) {
  const out = {}, used = new Set();
  for (const r of riders) if (!r.ai) used.add(out[r.id] = riderId(r.who));
  for (const r of riders.filter(r => r.ai).sort((a, b) => a.kit - b.kit)) {
    const wish = FAVOURITE[r.kit % FAVOURITE.length];
    used.add(out[r.id] = used.has(wish) ? Object.keys(CAST).find(k => !used.has(k)) ?? 'riko' : wish);
  }
  return out;
}
