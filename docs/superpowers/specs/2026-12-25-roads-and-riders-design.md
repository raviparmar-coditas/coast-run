# Roads and riders

Agreed with the owner on 2026-12-25. Built and tried on one laptop first; published only after an explicit yes.

## What players get

- **Three roads.** Coast (unchanged), Neon City (night; long straights, sharp corners), Dragon Pass (misty dawn; steep, many tight bends). Each keeps its own best score and ghost. With friends, the host picks.
- **Six riders.** Classic, Spark (anime fighter), Drako (dragon), Kage (ninja), Volt (robot), Bones (skeleton). All original: no characters owned by others, because the game is public. Same speed and kicks for all; only looks and boost effects differ.
- **Title screen** with Ride solo and Race friends, and a picker for rider (seen in 3D) and road. The lobby shows everyone's rider and the road.

## How it fits together

- `src/courses.js`: one entry per road: segments, canisters, which land and props it has. `buildTrack(id)` and `placeProps(track)` read it. Pure maths, shared with the server. Rails and banks stay where they are on every road, so the physics does not change.
- `src/world.js`: builds a road's scenery into one group from a theme (sky, light, fog, land colours, props) and can throw it away again. Only one road is in memory at a time.
- `src/cast.js`: the riders as data: which body parts, colours, boost effect. No Three.js, so the server can check names. `castFor` decides which riders the computer rivals are, the same way on every device.
- `blender/build_cast.py` makes `assets/cast.glb`: one skeleton and every body part. A rider is a choice of parts. It replaces `rider.glb`. Extra bones (wings, tail, scarf) hang off the old ones, so all poses still work.
- `src/effects.js`: the boost effect of each rider.
- In a room, a person's colour (`kit`) tints the accent parts of their rider, so two people with the same rider can be told apart.
- Messages: `create` and `join` carry `who`; `{t:'who'}` changes it in the lobby; `{t:'road'}` from the host sets the road; `room` and `grid` carry both. Unknown names fall back to classic and coast.

## Must stay true

- Solo races on Coast play out exactly as recorded (`test/solo.json`), and old best scores and ghosts still count.
- On every road: downhill all the way, land does not fold, nothing solid on the tarmac, canisters on the tarmac, the autopilot finishes with few crashes.
- Phones load one road, at most the riders in the race, and stay as smooth as on Coast.

## Changed while building (this replaces what is above where they differ)

- **Two natural roads:** Coast and Mountains. No city, and nothing man-made but the road on the mountain. The city and the dragon are kept on the local branch `more-roads-shelved`.
- **Six anime riders, no ordinary one:** Riko, Spark, Kage, Volt, Bones, Ren. Unknown names fall back to Riko.
- **Riko kicks; the others swing a weapon:** staff, twin blades, shock hammer, scythe, katana (`src/weapons.js`). Thrown powers were built first and dropped: the owner did not like how they looked. All weapons have the same strength (`WEAPON` in `src/fight.js`): further reach than a foot, less harm, longer between swings. Over 50 races each, against mixed rivals, weapons averaged place 1.7 and kicks 1.8.
- A rider without a name (old recordings, `test/solo.json`) still kicks exactly as before.
