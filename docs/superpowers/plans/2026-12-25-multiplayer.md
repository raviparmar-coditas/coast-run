# Multiplayer plan

**Goal:** two to six people race on one road, hosted by one computer. **Spec:** `../specs/2026-12-25-multiplayer-design.md`. Carried out in one session, test first, one commit per task, on the local branch `multiplayer`.

**Rules for every task:** solo must not change (`test/solo.test.mjs` compares whole races with a recording made before the work). Nothing is pushed or published. Node 20 or later; the only new packages are `ws` 8 and one vendored file, `qrcode-generator`.

| # | Task | Files | What later tasks use | Proof |
|---|---|---|---|---|
| 1 | Split the rules | `race.js` `fight.js` `boost.js` `physics.js` | `stepOwn(q, others, input, dt, track, cars, cans)` returns events, with `strike {id, side}` and `grab {i}` for the server to judge; `stepRivals(rivals, humans, dt, track, cars)` returns `{type:'strike', by, id, side}`; `strike(a, b)` returns true if floored | solo recording, own tests |
| 2 | Riders over the wire | `src/wire.js` | `pack(q)`, `unpack(list, out)` (null if bad), `ahead(state, secs, track)` | round trip, bad input, prediction error |
| 3 | The shared race | `server/shared.js` | `makeShared({players, track, seed, goAt})` with `state strike grab finish away leave step snapshot board` | whole simulated races |
| 4 | Rooms | `server/rooms.js` | `makeRooms({track, now, release, link})` with `open message close tick` | every row of "When things go wrong" |
| 5 | Sockets | `server.js` `package.json` | `/ws` | real sockets |
| 6 | The device's side | `src/net.js` | `makeNet({url, now, on})`: clock, views of others, reconnecting | delay, jitter and dropout runs |
| 7 | Screens and drawing | `src/lobby.js` `src/main.js` `index.html` `vendor/qrcode` | | several real Chromes in one room |
| 8 | README, then the user tests on their WiFi | | | the user. **Ask before any push** |
