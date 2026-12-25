// Who you can ride as. Pure data, shared with the server, which checks names against it. All designs are our own.
//
// parts: pieces of assets/cast.glb. own: the colour of their accents (material 'kit') when you ride solo; in a shared
// race that is the player's colour. boost: which effect they get (effects.js). Everyone rides the same.
// move: the words for their attack. Classic kicks; all the powers have one and the same strength (POWER in fight.js).
export const CAST = {
  classic: { name: 'Classic', about: 'Tee, helmet, no nonsense', move: { button: 'Kick', verb: 'kick', did: 'Kicked', got: 'kicked you' }, own: '#e9e5da', boost: 'flame', parts: ['skin', 'shirt', 'jeans', 'shoes', 'helmet', 'gloves', 'classic_shades'] },
  spark: { name: 'Spark', about: 'Fighter. Hair turns gold on boost', move: { button: 'Blast', verb: 'blast', did: 'Blasted', got: 'blasted you' }, own: '#f0b429', boost: 'aura', parts: ['spark_skin', 'spark_face', 'spark_hair', 'spark_top', 'spark_bolt', 'spark_bands', 'spark_pants', 'spark_boots'] },
  drako: { name: 'Drako', about: 'Dragon. Spreads wings, breathes fire', move: { button: 'Fire', verb: 'breathe fire', did: 'Scorched', got: 'scorched you' }, own: '#e8501c', boost: 'fire', parts: ['drako_body', 'drako_legs', 'drako_feet', 'drako_shorts', 'drako_tail', 'drako_bits', 'drako_wings'] },
  kage: { name: 'Kage', about: 'Ninja. Leaves a trail of smoke', move: { button: 'Stars', verb: 'throw stars', did: 'Starred', got: 'hit you with stars' }, own: '#d11f35', boost: 'smoke', parts: ['kage_skin', 'kage_hood', 'kage_face', 'kage_top', 'kage_legs', 'kage_bits', 'kage_scarf', 'shoes'], colours: { shoe: 0x0b0d16, sole: 0x15161c } },
  volt: { name: 'Volt', about: 'Robot. Runs on lightning', move: { button: 'Zap', verb: 'zap', did: 'Zapped', got: 'zapped you' }, own: '#ff7a14', boost: 'sparks', parts: ['volt_body'] },
  bones: { name: 'Bones', about: 'Skeleton. Burns with ghost fire', move: { button: 'Haunt', verb: 'haunt', did: 'Haunted', got: 'haunted you' }, own: '#7a3fd0', boost: 'ghost', parts: ['bones_skull', 'bones_eyes', 'bones_hoodie', 'bones_print', 'bones_shorts', 'bones_shins', 'bones_hands', 'shoes'], colours: { sole: 0xe8e4d8 } },
};
export const riderId = id => typeof id === 'string' && Object.hasOwn(CAST, id) ? id : 'classic';

// The computer rivals, by kit, and who each likes to be. If a person has taken theirs, they pick another.
const FAVOURITE = ['classic', 'kage', 'spark', 'bones', 'volt', 'drako'];
// riders: [{ id, kit, ai, who }]. Returns { id: who }. Every device works this out for itself, so it may only depend on the riders.
export function castFor(riders) {
  const out = {}, used = new Set();
  for (const r of riders) if (!r.ai) used.add(out[r.id] = riderId(r.who));
  for (const r of riders.filter(r => r.ai).sort((a, b) => a.kit - b.kit)) {
    const wish = FAVOURITE[r.kit % FAVOURITE.length];
    used.add(out[r.id] = used.has(wish) ? Object.keys(CAST).find(k => !used.has(k)) ?? 'classic' : wish);
  }
  return out;
}
