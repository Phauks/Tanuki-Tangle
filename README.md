# Tanuki Tangle

A browser board game built on Onitama's rules, drawn as a layered, animated storybook. A personal animation exercise, not for sale.

Planned site: tanukitangle.trevorgoldsmith.dev

## Layout

- `packages/rules`: the rules engine, a pure function shared by the browser and the match server. See its README.
- `apps/web`: the browser client (Svelte, TypeScript, Vite+). For now a plain placeholder board for local play against a friend or the computer.

## Running it

```sh
npm install
npm run dev          # the client at http://localhost:5173
npm test             # every package's tests
npm run check        # type checks
npm run build        # builds apps/web/dist
```
