# Coast Run

A small downhill longboard race that runs in the browser (Three.js). Start it from this folder:

    npm install        # once
    PORT=3000 node server.js

then open http://localhost:3000. Any other static server works too, but only for solo play.

Pick one of six riders and one of six roads (Coast, Mountains, Sunset Point, Palm Island, Green Cliffs, Tuna Canyon). The three seaside roads each go their own way: Sunset Point runs out along a ridge with sea on both sides and under a rock arch, Palm Island goes through jungle and between waterfalls to a road across the lagoon, and Green Cliffs has a tunnel through the rock and a gorge. Three levels (Easy, Normal, Hard) change how fast and how angry the rivals are, how hard they hit and how many cars there are. Each road keeps its own best score and ghost on each level.

| Key | Does |
|---|---|
| ← → (or A D) | steer |
| ↑ (or W) | push when slow, tuck when fast |
| ↓ (or S) | foot brake |
| Space (or J) | jump: over a car or onto its roof. In the air: a kickflip, or a spin with ← → held |
| Shift (or C) | slide: turns much tighter, burns speed, scores |
| F | swing your weapon at the rider beside you, left or right |
| Shift, ↓ in the air | board grab, backflip |
| E | boost: two seconds of hard push, one from the tank |
| R / P / M / N / G | restart / pause / all sound / music / ghost |

Tucking is fastest but turns worst, so stand up or slide for the marked bends. 

- **Rivals:** five other skaters ride the same physics. Tuck in behind one to fill the slipstream bar, then pull out for a boost.
- **Jumping:** a jump takes a second and clears a car. Come down on a roof and you ride along on it, and can jump off again. Each car pays once for each. Wooden ramps near the edges of the road throw you up by themselves, further the faster you are; rivals take them too. High above someone, neither of you can hit the other.
- **Stunts:** kickflip 100, grab 150, spin 200, backflip 400, counted when you land. Several in one jump add up; repeating the same one pays less each time. Land in the middle of one and you fall. They fill the booster too.
- **Fighting:** a hit shoves a rival, slows them and costs them balance. Lose it all, or get shoved into the rail, and they go down. Rivals you hit come after you and hit back; Theo and Remy may start it. Missing costs speed, and you cannot swing mid-slide.
- **Combos in a fight:** hits within about two seconds of each other follow quicker, and the third is your rider's finisher: it hurts most, shoves hardest and stops a swing that is on its way. Three dots above your balance count them. Missing or being hit starts you over.
- **Super attack:** six landed hits or blocks fill the orange bar. Then your next swing with anyone near takes your weapon all the way round and floors everybody within about six metres; computer rivals come back for revenge. It cannot be blocked, only jumped. A fall does not lose it, and only people have it.
- **Blocking:** a rival's weapon flashes just before it lands. Swing then and you throw it back: no harm to you, they stagger for a moment, and your next hits hurt half as much again. Or simply steer away.
- **Weapons:** Riko has a baseball bat, Spark a staff, Kage twin blades, Volt a shock hammer, Bones a scythe and Ren a katana. They differ in looks and sound only: all are equally strong.
- **Booster:** the tank holds three boosts and starts with one. Blue canisters on the road give a whole one, and in a friends' race each is there for everybody: taking it removes it for you only; knockdowns, close passes, slides and hits each fill part of one. A crash ends a boost, and rivals have none.
- **Combos:** slides, close passes, overtakes, hits and knockdowns each add points to a pot and one to the multiplier (up to ×8). It pays out when you stop linking tricks for 4.5 seconds. A crash loses it.
- **Ghost:** your fastest finished run is saved in the browser and rides with you next time.

## Race friends

One computer hosts, and up to six people race on their own phones and computers.

1. Start the game as above and open http://localhost:3000. Choose **Race friends**, type a name, **Create a room**.
2. Friends on the same WiFi or hotspot scan the QR code, or open the link under it.
3. When everyone is on the list, the host presses **Start race**. Computer rivals fill the empty places.

The hosting computer must stay awake. If a friend's page does not open, the network probably keeps devices apart (common in offices) or the host has a VPN on: use a phone's hotspot. Nothing goes over the internet. How it works: `docs/superpowers/specs/2026-12-25-multiplayer-design.md`.

## On a phone

Touch buttons appear by themselves: arrows on the left; Brake, Swing, Slide, Boost, Jump and Tuck on the right; pause at the top. The rider pushes off alone. Phones get a lighter picture (smaller shadows, less grass), and `tune()` in `src/main.js` lowers the resolution if the game runs slowly. The code is in `src/touch.js`.

**Full screen:** the tap that starts or joins a race also hides the browser's bars; switch that off in the pause menu or under How to play. Swiping out of it pauses a solo ride. A browser that cannot do it (some iPhones) shows a Full screen button on the first screen that explains the other way: add the page to the home screen and open it from there (`assets/app.webmanifest`). The code is in `src/full.js`.

**Tilt steering** is an extra: switch it on in the pause menu or under How to play, and lean the phone left or right. The arrows keep working and win while held. The phone remembers the choice; iPhones ask for permission. Browsers give the sensor only to secure (https) pages, so it works on the live site but not on `http://<your computer>:3000`. The code and the tuning numbers are in `src/tilt.js`.

## Publish

`./deploy.sh` puts the game live at https://coast-run-longboard.netlify.app (needs the Netlify CLI, signed in). The score sits above the bottom corner to leave room for Netlify's badge.

**Coditas Lab:** pushing `main` to the lab's GitHub repo puts it live at https://coast-run.coditas.net in about half a minute. `server.js` gives the code a new address in every release, so nobody gets old files.

## Where things are

- `src/track.js`: the road, the land and where every prop goes. `src/courses.js`: the roads themselves (`COURSES`: segments, canisters, and for the seaside roads `places`, the kind of land on the left and right from each point on, `arches` and `falls`). `src/scenery.js`: the mountain's pines and petals. `src/shore.js`: what Sunset Point, Palm Island and Green Cliffs have: shallows and surf, palms, flowers, sheep, gulls.
- `src/physics.js`: the ride. Every tuning number is in `P` at the top.
- `src/air.js`: jumping, roofs, ramps and stunts (tuning numbers in `J`, `RAMP` and `STUNTS`; the ramps lie where `src/courses.js` says).
- `src/race.js`: rivals (`FIELD` sets how good each one is), slipstream, overtakes. `src/fight.js`: hits, balance and grudges (tuning numbers in `F`, `WEAPON`, `COMBO` and `BLOCK`). `src/boost.js`: the tank. `src/ghost.js`: recording and replaying a run.
- `server/rooms.js`: rooms, names, reconnecting. `server/shared.js`: what all racers share (cars, rivals, canisters, whether hits land, places). `src/net.js`: a device's side of that. `src/wire.js`: a rider as a short message. `src/lobby.js`: the Race friends screen.
- `src/tuna.js` and `assets/land/`: Tuna Canyon Road in California, a road that really exists: its line, heights, air photo and scanned ground. `tools/bake_road.py` makes them. `src/land.js` cuts the road into the real hills and places the plants; `src/canyon.js` draws them.
- `src/cast.js`: the six riders as data (colour, move, weapon, boost). `src/rider.js`: poses one from the ride state (`POSES`). `src/anime.js`: how they are lit. `src/show.js`: everyone's opening on the first screen, as key poses. `src/weapons.js`: the weapons' shapes, how they are held and swung. `src/effects.js`: boosts and the sparks of a hit. `src/picker.js`: the rider and road tiles.
- `src/levels.js`: Easy, Normal and Hard as numbers (`LEVELS`).
- `src/music.js`: the songs as notes (`SONGS`: first screen, each road, finish) and the instruments that play them live. `src/audio.js`: every other sound. `soundtrack()` in `src/main.js` picks the song and how exciting it is.
- `src/world.js`: sky, sea, land, plants, signs, cars. `src/main.js`: loop, camera, input, score.
- `blender/build_assets.py`: builds every model from code. To rebuild one:
  `blender -b --factory-startup --python blender/build_assets.py -- board assets` (or wagon, oaks, rocks)
- `blender/build_scenery.py -- pines assets`: the pines.
- `tools/bake_rider.py <folder of .vrm files> assets [rider…]`: makes the riders (`assets/<rider>.glb`) from characters made in VRoid Studio: our bones, closed fists, other clothes and hair, one picture each. `tools/rider_paint.py` paints that picture, `tools/vrm.py` reads the files and refuses any whose own licence is not CC0. Needs numpy, pillow and meshoptimizer.

## Checks

- `node --test test/game.test.mjs`: road, props and physics rules
- `node --test test/fight.test.mjs`: fighting rules, and full races with fighting
- `node --test test/combat.test.mjs`: blocks, combos and finishers, alone and with friends
- `node --test test/weapons.test.mjs`: weapon rules, and whole races with them on both roads
- `node --test test/cast.test.mjs test/show.test.mjs test/courses.test.mjs`: riders, their openings, and roads
- `node --test test/music.test.mjs test/page.test.mjs`: every note in key and in tune; the page's parts
- `node --test test/server.test.mjs`: what the lab's server hands out
- `node --test test/boost.test.mjs`: booster rules, and how much it helps over ten races
- `node --test test/solo.test.mjs`: solo races play out exactly as recorded
- `node --test test/net.test.mjs`: whole shared races, also over slow and broken networks (`rooms`, `shared`, `split`: the parts)
- `node test/friends.mjs <out dir>`: three real Chromes race each other (server must be running)
- `node test/drive.mjs`: full autopilot races, printing where and why riders crash
- `node test/shoot.mjs <out dir>`: plays the game in headless Chrome and saves pictures (server must be running)
- `http://localhost:5180/?auto=1`: watch the autopilot

## How riders move

Nothing is a recorded animation. `src/rider.js` poses the body from the state of the ride, and `src/motion.js` gives it weight: hips, chest, head and hands follow on springs, knees take the bumps, a push is a full stride, a jump springs from the knees and the legs take the landing, a blow throws the body and it finds its balance again, and a fall is a body tumbling along the road by itself, different every time, before they get up and step back on. It is only for the eye: races are decided in `src/physics.js` and `src/fight.js`.

## The picture

Computers whose browser has WebGPU get it from `src/webgpu.js`: shadows sharp enough to see the rider in, soft shadows where things touch, sunbeams, and much more grass that moves in the wind. Every other browser, and every phone, gets the WebGL picture as before. If WebGPU does not start, or stops, the game goes back to WebGL by itself. Add `?webgl` to the address to compare, or `?webgpu` to try it on a phone.

Three.js is in `vendor/` under its MIT licence. Models, textures and sounds are generated here, except the riders' bodies, hair and faces (from the VRoid Studio samples HairSample_Male, HairSample_Female, Sakurada_Fumiriya, Sendagaya_Shino and Vita, each marked CC0 in the file, via github.com/madjin/vrm-samples) and what Tuna Canyon uses: the road line is © OpenStreetMap contributors (ODbL, so `src/tuna.js` is too), heights and air photos are from the USGS (public domain) with AWS Terrain Tiles filling gaps, and the scanned asphalt, rock and soil are from Poly Haven (CC0). The title screen credits them.
