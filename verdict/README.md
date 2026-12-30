# The Verdict

An anonymous party game for 2 to 20 adults, each on their own phone. Everyone votes yes or no in secret. If the room disagrees, one person from the smaller side is exposed and has to explain the vote, and then answer one question from each of the others or drink.

    npm start        # http://localhost:3000 (Node 22.5+, no dependencies to install)
    npm test

To try it at home, open the wifi address that `npm start` prints (not `localhost`) on the host's phone. The QR code and invite link use the address the host has open.

## Put it online
Run the `Dockerfile` in this folder on any host. For Render, the `render.yaml` in the repository root already describes the service. Installing to the home screen, the share sheet and keeping the screen awake all need **https**. Behind a proxy, set `TRUST_PROXY=1` so the rate limits see each visitor's real address.

Run a single instance: live connections are held in memory. Every change is also saved to SQLite (`DB_FILE`), so with a persistent disk a game survives a restart. Rooms are deleted after 12 idle hours.

## How votes stay secret
- Votes exist only on the server and are deleted as soon as the count is made. They are never logged.
- `view()` in `server/game.mjs` is the only code that builds what a phone receives. It says who has voted, never what. The tests check that flipping every vote changes nothing in what any player is sent.
- After the count, phones get the totals, and one name when the room disagrees. Anyone else on the same side stays anonymous: phones only learn how many they are.
- If a larger group shrinks to fewer than three votes, the round is a mistrial and nothing is shown, since two voters could work out each other's answer.
- With only two players the answers cannot be secret, and the vote screen says so. If they disagree, one of them is exposed.
- End-of-game statistics use only what the room has already seen.

## Players who drop off
A phone that reconnects gets its seat back. A cast vote still counts if its owner leaves the app. Someone who has not voted and has been offline for 60 seconds sits out that question, and the host can continue without them sooner. If the host is gone for 60 seconds, the next player takes over.

## Structure
| Part | File |
|---|---|
| Rules, phases, statistics | `server/game.mjs` |
| HTTP, live updates (server-sent events), storage | `server/server.mjs` |
| Questions and penalties | `data/questions.json`, `data/penalties.json` |
| Screens and actions | `public/js/app.js` |
| Reveal timing | `public/js/reveal.js` |

## The penalty
The amount follows the level of the question that was voted on, plus one step for standing alone: two sips, four sips, half a glass, a whole glass. Passing is always possible, any drink counts, and nobody is dealt more than one whole glass in a game. The host can swap drinking for dares.

## Adding questions
Add a line to `data/questions.json` and restart. `level` runs from 1 (light) to 4 (brutal); a game climbs through the levels. The text must be answerable with yes or no, and at most 100 characters so it fits on a small phone. `npm test` checks this.

## Licences
Gloock and Familjen Grotesk: SIL OFL. qrcode-generator: MIT.
