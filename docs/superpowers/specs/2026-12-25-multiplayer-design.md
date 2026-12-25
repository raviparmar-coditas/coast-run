# Multiplayer: race friends

Two to six people race on the same road, each on their own device. First on one WiFi network, with one computer hosting. Then the same rooms on https://coast-run.coditas.net.

## Done when

- Two or more devices on one WiFi can join a room, race to the finish, kick each other and see the same results.
- Your own steering feels exactly like solo play.
- Solo play is unchanged: the existing tests pass without edits to what they expect.
- The user has raced on their own WiFi with a phone and has said yes to the push.

## Not included

Finding games automatically, accounts, chat, spectating, saved results, strong protection against cheating, more than six riders, a choice of road.

## What players see

1. **Start screen.** Any key still starts a solo ride. A new button, **Race friends**, opens the room screen.
2. **Room screen.** A name (1 to 12 characters, remembered on the device), then **Create room**, or a code and **Join**. A link with `?room=ABCD` fills the code in.
3. **Lobby.** The code, the link, a QR code and the list of players with their shirt colours. Only the host sees **Start**, which needs two players.
4. **Countdown.** Everyone is on the grid. 3, 2, 1, go, at the same moment on every device.
5. **Race.** As solo, with names over other people's riders. Computer rivals fill the empty places up to six. Pause opens the menu but does not stop the race; the menu has **Leave race**.
6. **Results.** Places, times, knockdowns and crashes for everyone. The list fills in as riders finish. The host can press **Race again**, which goes back to the lobby.

Your ghost, best score and saved runs belong to solo play. A multiplayer race neither shows nor changes them.

## Who decides what

| Thing | Decided by |
|---|---|
| Your rider: position, speed, slides, crashes, balance, tank | your device |
| Cars, computer rivals, canisters, countdown, who hit whom, places | the server |

Your device sends its rider 20 times a second. The server sends everyone's riders, and the computer rivals, 20 times a second. Both sides run the same rules files (`physics.js`, `fight.js`, `boost.js`), in steps of 1/120 s.

### One clock

Each device measures the server's clock with several small pings on joining and every 5 seconds after, and keeps the estimate from the fastest ping. Every message about movement carries the server time it was true.

### Showing other riders

Riders side by side at 45 mph cover 2 metres in a tenth of a second. Shown late, each player would see the other 2 metres behind, and nobody could kick anybody. So other riders are drawn where they should be **now**: the last known position moved on by speed and direction, for at most 0.4 s. Corrections are blended in over about 0.15 s; a jump of more than 8 m is made at once.

Cars move at a constant speed, so a car is sent once, with its starting place and time. Every device works out the same position from the clock. You hit cars on your own device.

### Kicks

1. You press kick. The swing plays on your device at once, and the others are told, so they see your knee come up.
2. When the foot lands, your device names its target and side.
3. The server moves both riders to that moment and checks: target in reach (0.8 m more generous than solo), not down, not in the peace after a fall, and your last kick at least 0.85 s ago.
4. If it counts, the server tells everyone. The target's device takes the shove, the slowing and the lost balance; for a computer rival the server does it. You get "Kicked …" and the points when the server confirms.
5. A device reports its rider's falls. If someone kicked that rider in the last 2 seconds, the server credits the knockdown to them.

Computer rivals can hold a grudge against any player. A kick by a rival is judged on the server and delivered the same way. Riders who bump shoulders each move only themselves.

### Canisters

Your device asks for a canister when it touches one and has room in the tank. The server gives it to the first who asks, and removes it for everyone.

### Traffic and computer rivals

Cars appear ahead of the leading rider, as in solo, and go once they are 40 m behind the last rider. Computer rivals speed up or ease off relative to the nearest human, as they do now with you.

### Start and finish

The six places on the grid are shuffled, in two rows of three, 5 m apart, so that nobody blocks another rider's camera. Riders are held still until go. A device reports its finishing time; the server accepts it if it is within 1 second of its own clock, and otherwise uses its own. The race ends when all humans have finished, or 60 seconds after the first of them. Anyone still riding is listed by distance.

## When things go wrong

| What happens | What the game does |
|---|---|
| No word from a device for 1 second | Its rider flickers and cannot be hit or kicked |
| It returns within 10 seconds | It carries on from where it was. A secret token, kept for that tab, proves who it is |
| It does not return | Its rider leaves; it is listed as "left" |
| The host leaves | The player who joined next becomes host |
| All humans leave | The room closes after 10 seconds |
| The server stops | "Lost the connection to the host", with **Try again** and **Ride solo** |
| Wrong code, full room | A plain message on the room screen |
| Joining during a race | You wait in the lobby for the next one |
| The page is older than the server | "There is a new version: reload" |

## Limits, because the live site is public

Codes are four letters without I, L or O. A connection may try 10 codes a minute. At most 50 rooms, and a room idle for 10 minutes closes. Messages over 2 KB, or more than 60 a second, end the connection. Every number is checked to be finite and in range, and names are only ever shown as plain text.

## Code

| File | Job |
|---|---|
| `server.js` | serves files as now, and passes `/ws` connections to rooms |
| `server/rooms.js` | rooms, codes, lobby, host, reconnecting, limits. Knows nothing about riding |
| `server/shared.js` | one race: cars, rivals, canisters, kick checks, places. Knows nothing about connections |
| `src/net.js` | the connection, the clock, and where other riders are now |
| `src/lobby.js` | room screen, lobby, results |
| `src/race.js`, `src/fight.js`, `src/boost.js` | split so that your own rider and the shared parts can run apart. Solo calls both |
| `src/main.js` | draws other people, chooses solo or shared |

Two additions: `ws` 8 (MIT, no dependencies of its own), installed by `npm ci`; and `qrcode-generator` (MIT), one file copied into `vendor/`.

The server works out its WiFi address for the link and QR code. When it is reached through a public name, it uses that name instead.

**Unknown:** Coditas Lab's documentation does not say whether it passes live connections (WebSockets) through. Nothing on the WiFi depends on it. It is the first thing to check after the push; if it fails, solo play on the live site still works and the button explains itself.

## Stages

1. Connection, rooms, lobby, countdown; riders see each other and shared cars; results.
2. Kicks between people, canisters, computer rivals.
3. Dropped connections, limits, phone layouts.
4. The user tests on their WiFi. **Ask before pushing.**
5. After a yes: push, then check room codes on the live site.

## Tests

- **Rules** (`node --test`): each row of the tables above; kick checks at the edge of reach; two people touching one canister at once; host leaving; a cheat message with bad numbers.
- **Whole races:** six simulated players and mixed human/computer races on many seeds. Everyone finishes and all devices agree on places.
- **Bad networks:** the same races with 150 ms delay varying by 50 ms, and with 3-second dropouts. Two riders side by side must see each other within 0.5 m of the truth, 95% of the time. The half second after a shove or a fall is left out: nobody can guess those before hearing of them.
- **Real browsers:** three Chromes in one room, one the size of a phone, checked from pictures.
- **Solo:** all 53 existing tests.
