// Who you can ride as. Pure data, shared with the server, which checks names against it. All designs are our own.
//
// parts: pieces of assets/cast.glb. own: the colour of their accents (material 'kit') when you ride solo; in a shared
// race that is the player's colour. boost: which effect they get (effects.js). flow: what streams behind them (rider.js). accent: what 'kit' is made of (cloth.js).
// Everyone rides the same. move: the words for their attack. Riko kicks; all the powers have one and the same strength
// (POWER in fight.js).
export const CAST = {
  riko: { name: 'Riko', about: 'Kick fighter. Nobody stands beside her for long', move: { button: 'Kick', verb: 'kick', did: 'Kicked', got: 'kicked you' }, own: '#ff3d7f', boost: 'stars', flow: 'pony', parts: ['riko_skin', 'riko_hair', 'riko_band', 'riko_top', 'riko_tights', 'riko_shorts', 'riko_bits', 'shoes', 'shoe_bits'], colours: { shoe: 0xe4e2ea, sole: 0xff3d7f } },
  spark: { name: 'Spark', about: 'Energy fighter. Hair turns gold on boost', move: { button: 'Blast', verb: 'blast', did: 'Blasted', got: 'blasted you' }, own: '#f0b429', boost: 'aura', parts: ['spark_skin', 'spark_hair', 'spark_top', 'spark_bolt', 'spark_bands', 'spark_pants', 'spark_boots', 'spark_bits'] },
  kage: { name: 'Kage', about: 'Ninja. Leaves a trail of smoke', move: { button: 'Stars', verb: 'throw stars', did: 'Hit', got: 'hit you with stars' }, own: '#d11f35', boost: 'smoke', flow: 'scarf', parts: ['kage_skin', 'kage_hood', 'kage_hair', 'kage_face', 'kage_top', 'kage_legs', 'kage_bits', 'kage_scarf', 'kage_kit', 'shoes', 'shoe_bits'], colours: { shoe: 0x0b0d16, sole: 0x15161c } },
  volt: { name: 'Volt', about: 'Android. Runs on lightning', move: { button: 'Zap', verb: 'zap', did: 'Zapped', got: 'zapped you' }, own: '#ff7a14', accent: 'metal', boost: 'sparks', parts: ['volt_face', 'volt_hair', 'volt_body', 'volt_bits'] },
  bones: { name: 'Bones', about: 'Ghost caller. Burns with green fire', move: { button: 'Haunt', verb: 'haunt', did: 'Haunted', got: 'haunted you' }, own: '#7a3fd0', boost: 'ghost', parts: ['bones_face', 'bones_hair', 'bones_hoodie', 'bones_print', 'bones_shorts', 'bones_legs', 'bones_hands', 'bones_bits', 'shoes', 'shoe_bits'], colours: { sole: 0xe8e4d8 } },
  ren: { name: 'Ren', about: 'Swordmaster. Rides the wind', move: { button: 'Slash', verb: 'slash', did: 'Slashed', got: 'slashed you' }, own: '#1fb5a3', boost: 'wind', flow: 'scarf', parts: ['ren_skin', 'ren_hair', 'ren_robe', 'ren_coat', 'ren_pants', 'ren_wraps', 'ren_bits', 'shoes', 'shoe_bits'], colours: { shoe: 0x14151b, sole: 0xd8d6cf } },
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
