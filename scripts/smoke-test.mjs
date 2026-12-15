// Plays a short match against a running server over real WebSockets.
//   npm run dev                      (in one terminal)
//   node scripts/smoke-test.mjs      (in another; or pass a base URL)
const base = new URL(process.argv[2] ?? "http://localhost:8787");
const wsBase = new URL(base);
wsBase.protocol = base.protocol === "https:" ? "wss:" : "ws:";

const info = await (await fetch(new URL("/api/info", base))).json();
console.log("server says its name is", JSON.stringify(info.displayName));

const created = await fetch(new URL("/api/matches", base), { method: "POST" });
const { code } = await created.json();
console.log("created match", code);

function connect(name) {
  const ws = new WebSocket(new URL(`/api/matches/${code}/socket`, wsBase));
  const inbox = [];
  const waiters = [];
  ws.addEventListener("message", (e) => {
    inbox.push(JSON.parse(e.data));
    waiters.splice(0).forEach((w) => w());
  });
  const next = async (type, where = () => true) => {
    const deadline = Date.now() + 5000;
    for (;;) {
      const i = inbox.findIndex((m) => m.type === type && where(m));
      if (i >= 0) return inbox.splice(0, i + 1).pop();
      if (Date.now() > deadline) throw new Error(`${name}: timed out waiting for ${type}`);
      await new Promise((r) => {
        waiters.push(r);
        setTimeout(r, 200);
      });
    }
  };
  const opened = new Promise((r) => ws.addEventListener("open", r, { once: true }));
  return { ws, next, opened, send: (m) => ws.send(JSON.stringify(m)) };
}

const a = connect("A");
const b = connect("B");
await Promise.all([a.opened, b.opened]);
a.send({ type: "join", name: "A" });
console.log("A seated as", (await a.next("welcome")).seat);
b.send({ type: "join", name: "B" });
console.log("B seated as", (await b.next("welcome")).seat);
const start = await a.next("state", (m) => m.phase === "playing");
console.log("match started; to move:", start.status.toMove);

const mover = start.status.toMove === "red" ? a : b;
// Ask the rules engine for a legal first move when it is available (run with
// `npx vpx scripts/smoke-test.mjs` so its TypeScript loads); the stand-in game
// only knows "step".
let action = { type: "step" };
try {
  const rules = await import("@game/rules");
  const legal = rules.legalActions?.(start.view, start.status.toMove);
  if (legal?.length) action = legal[0];
} catch {
  // rules engine not loadable here: keep the stand-in move
}
console.log("playing", JSON.stringify(action));
mover.send({ type: "action", action, moveNumber: 0 });
const after = await (mover === a ? b : a).next("state", (m) => m.moveNumber === 1);
console.log("move 1 arrived at the other player:", JSON.stringify(after.lastMove));

a.ws.close();
b.ws.close();
console.log("smoke test passed");
