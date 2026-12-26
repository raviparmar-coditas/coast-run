// Who you can ride as. Pure data, shared with the server, which checks names against it. All designs are our own.
//
// parts: pieces of assets/cast.glb. own: the colour of their accents (material 'kit') when you ride solo; in a shared
// race that is the player's colour. boost: which effect they get (effects.js). flow: what streams behind them (rider.js). accent: what 'kit' is made of (cloth.js).
// model: this rider has a file of their own, assets/<model>.glb (tools/bake_rider.py), and does not use their parts.
// Everyone rides the same. move: the words for their attack. weapon: what they fight with (weapons.js), all of one and the same
// strength (WEAPON in fight.js). arc: the colour a swing leaves in the air.
export const CAST = {
  riko: { name: 'Riko', about: 'Slugger with a baseball bat. Leaves a trail of stars', move: { button: 'Swing', verb: 'swing your bat', did: 'Whacked', got: 'hit you with a bat' }, own: '#ff3d7f', weapon: 'bat', arc: [2.4, .5, 1.3], boost: 'stars', flow: 'pony', parts: ['riko_skin', 'riko_hair', 'riko_band', 'riko_top', 'riko_tights', 'riko_shorts', 'riko_bits', 'shoes', 'shoe_bits'], colours: { shoe: 0xe4e2ea, sole: 0xff3d7f } },
  spark: { name: 'Spark', about: 'Staff fighter. Hair turns gold on boost', move: { button: 'Strike', verb: 'swing your staff', did: 'Struck', got: 'hit you with a staff' }, own: '#f0b429', weapon: 'staff', arc: [.35, .8, 2.6], boost: 'aura', parts: ['spark_skin', 'spark_hair', 'spark_top', 'spark_bolt', 'spark_bands', 'spark_pants', 'spark_boots', 'spark_bits'] },
  kage: { name: 'Kage', about: 'Ninja with twin blades. Leaves a trail of smoke', move: { button: 'Slice', verb: 'swing your blades', did: 'Sliced', got: 'got you with twin blades' }, own: '#d11f35', weapon: 'blade', arc: [1.5, .25, 1.9], boost: 'smoke', flow: 'scarf', parts: ['kage_skin', 'kage_hood', 'kage_hair', 'kage_face', 'kage_top', 'kage_legs', 'kage_bits', 'kage_scarf', 'kage_kit', 'shoes', 'shoe_bits'], colours: { shoe: 0x0b0d16, sole: 0x15161c } },
  volt: { name: 'Volt', about: 'Android with a shock hammer. Runs on lightning', move: { button: 'Smash', verb: 'swing your hammer', did: 'Smashed', got: 'hit you with a hammer' }, own: '#ff7a14', weapon: 'hammer', arc: [.2, 1.5, 2.4], accent: 'metal', boost: 'sparks', parts: ['volt_face', 'volt_hair', 'volt_body', 'volt_bits'] },
  bones: { name: 'Bones', about: 'Reaper with a scythe. Burns with green fire', move: { button: 'Reap', verb: 'swing your scythe', did: 'Reaped', got: 'caught you with a scythe' }, own: '#7a3fd0', weapon: 'scythe', arc: [.2, 2.2, .7], boost: 'ghost', parts: ['bones_face', 'bones_hair', 'bones_hoodie', 'bones_print', 'bones_shorts', 'bones_legs', 'bones_hands', 'bones_bits', 'shoes', 'shoe_bits'], colours: { sole: 0xe8e4d8 } },
  ren: { name: 'Ren', about: 'Swordmaster. Rides the wind', move: { button: 'Slash', verb: 'swing your katana', did: 'Slashed', got: 'slashed you with a katana' }, own: '#1fb5a3', weapon: 'katana', arc: [.5, 2.0, 1.9], boost: 'wind', flow: 'pony', model: 'ren', parts: ['ren_skin', 'ren_hair', 'ren_robe', 'ren_coat', 'ren_pants', 'ren_wraps', 'ren_bits', 'shoes', 'shoe_bits'], colours: { shoe: 0x14151b, sole: 0xd8d6cf } },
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
