# Match server

A Cloudflare Worker that serves the game's web client and runs online matches. Each match is one [Durable Object](https://developers.cloudflare.com/durable-objects/) with its own SQLite database, and players connect to it over WebSockets using the [Hibernation API](https://developers.cloudflare.com/durable-objects/best-practices/websockets/), so a match that is waiting on a player's move is not billed for time in memory.

## How a match works

1. `POST /api/matches` picks a random six-character room code and creates the match object named by that code. The object rolls a random seed and asks the rules engine for the starting state; the coin flip for who moves first happens inside the rules, from that seed.
2. Each browser opens `GET /api/matches/CODE/socket` and sends `{"type":"join"}`. The first two get the red and blue seats and a seat token, which the browser keeps so a reload or a dropped connection takes the same seat back. Anyone after that watches.
3. A player sends `{"type":"action","action":…,"moveNumber":n}`. The object checks it is that player's seat and the latest move number, runs the shared rules engine, saves the new state and the move in one transaction, and sends every connection its own filtered view. The player who moved also gets their action back; everyone else learns only who moved, because an action can hold a secret (such as which Student became a hidden Ninja), and animates from the events in the view.
4. A match is deleted 30 days after its last move, or 7 days after it ends.

The message types are in [`packages/protocol`](../../packages/protocol/src/index.ts), and [`packages/protocol/src/client.ts`](../../packages/protocol/src/client.ts) is a small browser helper that handles joining, reconnecting and the seat token.

## Finding someone to play

Besides sharing a room code, there are two ways to meet a stranger. Both go through the lobby, a second Durable Object ([`src/lobby.ts`](src/lobby.ts)) with one instance for the whole game. The lobby is only an index: each match object stays the source of truth and tells the lobby when its room opens (host seated and connected, second seat free) and when it closes.

- **Public rooms.** `POST /api/matches` with `{"public":true,"label":"…"}` creates a room that `GET /api/rooms` lists, newest first, while its host waits. It drops off the list when the second player sits down or the host disconnects, and comes back if the host returns.
- **Matchmaking.** `POST /api/matchmaking` with `{"config":…}` (or nothing, for a classic match) answers `{"code","waiting"}`. If someone is already waiting for exactly the same rules, the caller gets that room (`waiting: false`) and it is held for them for 30 seconds; otherwise a new room is opened for the caller to wait in (`waiting: true`). Either way the browser then joins the room as usual. Rules are compared as JSON with sorted keys, hashed.

## Player pictures

A join may carry `picture`, a PNG, JPEG or WebP data URL of at most 32,768 characters (about a 96 pixel square). The match stores it with the seat, and the players list gives every viewer an address for it, `/api/matches/CODE/pictures/SEAT?v=HASH`, which the Worker serves as an image. The hash changes with the picture, so browsers may cache each address for good.

A join may also carry `color`, one of the ids in `PLAYER_COLORS` (red, blue, green, gold, purple, teal, pink, black); anything else is ignored. Each player picks their own, the players list shows it as `color`, and both players may pick the same one: each client then shows the other player in a different color on its own screen.

## The seam with the rules engine

The server never looks inside the game. [`src/rules-contract.ts`](src/rules-contract.ts) lists the five things it needs from `@game/rules` (`defaultMatchConfig`, `createInitialState`, `applyAction`, `viewFor`, `getStatus`), and [`src/rules.ts`](src/rules.ts) is the only file that imports the rules, with a compile-time check that the real package fits. Until `packages/rules` exists, the server runs on a stand-in game ([`test/stand-in-rules.ts`](test/stand-in-rules.ts)); the server's own tests always use the stand-in, so they test the server and not the rules.

## Running it

```sh
npm install                       # at the repository root
npm run dev                       # Worker and match objects on http://localhost:8787
node scripts/smoke-test.mjs       # plays a two-player match against it
npm test                          # all tests
npx vp check                      # format, lint and type checks
```

The web client's Vite dev server should proxy `/api` (with `ws: true`) to `http://localhost:8787`.

## Settings

The app's display name, Worker name and hostname live in [`packages/config/app.json`](../../packages/config/app.json) and nowhere else. `wrangler.jsonc` is generated from it by `scripts/write-wrangler-config.mjs` before every `dev`, `test` and `deploy`, so don't edit it by hand.

## Deploying

`npm run deploy` at the repository root builds every package that has a build script (the web client), then runs `wrangler deploy`. Wrangler uploads the Worker and the client's files, creates the `Match` and `Lobby` classes (migrations `v1` and `v2`), and attaches the custom domain from `app.json`. For a [Custom Domain](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/), Cloudflare creates the DNS record and certificate itself, so no manual DNS change is needed.
