# Tanuki Tangle

A browser board game built on Onitama's rules, drawn as a layered, animated storybook. A personal animation exercise, not for sale.

Planned site: tanukitangle.trevorgoldsmith.dev

## Repository layout

- `packages/config`: the app's name and address, in one file (`app.json`).
- `packages/opponent`: the computer opponent, a game-tree search with five difficulty levels.
- `packages/protocol`: messages between the browser and the match server, plus a browser connection helper.
- `packages/rules`: the rules engine, shared by browser and server.
- `apps/server`: the Cloudflare Worker and the per-match Durable Object. See [its README](apps/server/README.md).
- `apps/web`: the browser client.

Tooling is [Vite+](https://viteplus.dev/) (`vp`) on npm workspaces: `npm install`, then `npm test` and `npx vp check`.
