import { env } from "cloudflare:workers";
import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vite-plus/test";
import { KEEP_FINISHED_MATCH_MS, KEEP_IDLE_MATCH_MS } from "../src/match";
import { Player, api, createMatch, startMatch } from "./helpers";

describe("joining", () => {
  it("seats two players, then the rest watch", async () => {
    const code = await createMatch();
    const a = await Player.connect(code);
    a.send({ type: "join", name: "Ada" });
    const welcomeA = await a.next("welcome");
    expect(welcomeA.seat).toBe("red");
    expect(welcomeA.token).toEqual(expect.any(String));
    const waiting = await a.next("state");
    expect(waiting.phase).toBe("waiting");
    expect(waiting.players.red).toEqual({
      claimed: true,
      connected: true,
      name: "Ada",
      picture: null,
      color: null,
    });

    const b = await Player.connect(code);
    b.send({ type: "join" });
    expect((await b.next("welcome")).seat).toBe("blue");
    const playing = await a.next("state");
    expect(playing.phase).toBe("playing");
    expect(playing.moveNumber).toBe(0);

    const c = await Player.connect(code);
    c.send({ type: "join" });
    const welcomeC = await c.next("welcome");
    expect(welcomeC.seat).toBeNull();
    expect(welcomeC.token).toBeUndefined();
    expect((await c.next("state")).view.mySecret).toBeNull();
  });

  it("shows the color each player picked, and lets them change it on rejoin", async () => {
    const code = await createMatch();
    const red = await Player.connect(code);
    red.send({ type: "join", color: "teal" });
    const { token } = await red.next("welcome");
    const blue = await Player.connect(code);
    // Both may pick the same color; each client tells them apart on its own screen.
    blue.send({ type: "join", color: "teal" });
    await blue.next("welcome");
    const both = await blue.next("state", (m) => m.phase === "playing");
    expect(both.players.red.color).toBe("teal");
    expect(both.players.blue.color).toBe("teal");

    const again = await Player.connect(code);
    again.send({ type: "join", token, color: "gold" });
    await again.next("welcome");
    expect((await again.next("state")).players.red.color).toBe("gold");

    // An unknown color is ignored, not refused, and keeps the earlier pick.
    const odd = await Player.connect(code);
    odd.send({ type: "join", token, color: "plaid" });
    await odd.next("welcome");
    expect((await odd.next("state")).players.red.color).toBe("gold");
  });

  it("lets a player take their seat back with the token", async () => {
    const { code, tokens } = await startMatch();
    const again = await Player.connect(code);
    again.send({ type: "join", token: tokens.red! });
    const welcome = await again.next("welcome");
    expect(welcome.seat).toBe("red");
    expect(welcome.token).toBeUndefined();
  });

  it("refuses a wrong token and lets the socket join again", async () => {
    const code = await createMatch();
    const p = await Player.connect(code);
    p.send({ type: "join", token: "not-a-real-token" });
    expect((await p.next("rejected")).code).toBe("bad-token");
    p.send({ type: "join" });
    expect((await p.next("welcome")).seat).toBe("red");
  });

  it("can join as a spectator even when a seat is free", async () => {
    const code = await createMatch();
    const p = await Player.connect(code);
    p.send({ type: "join", spectate: true });
    expect((await p.next("welcome")).seat).toBeNull();
  });

  it("refuses a socket for a match that doesn't exist", async () => {
    const response = await api("/api/matches/ZZZZZ2/socket", { headers: { Upgrade: "websocket" } });
    expect(response.status).toBe(404);
  });
});

describe("playing", () => {
  it("plays a move and sends each player their own view", async () => {
    const { first, second } = await startMatch();
    first.send({ type: "action", action: { type: "step" }, moveNumber: 0 });

    const mine = await first.next("state");
    const theirs = await second.next("state");
    expect(mine.moveNumber).toBe(1);
    expect(mine.lastMove).toMatchObject({ action: { type: "step" }, moveNumber: 1 });
    // The other seat learns who moved, but not the action, which could hold a secret.
    expect(theirs.lastMove).toEqual({ seat: mine.lastMove!.seat, moveNumber: 1 });
    expect(mine.view.steps).toEqual(theirs.view.steps);
    // Each seat sees only its own secret.
    expect(mine.view.mySecret).not.toBeNull();
    expect(theirs.view.mySecret).not.toBeNull();
    expect(mine.view).not.toEqual(theirs.view);
  });

  it("refuses moves out of turn, stale moves and junk", async () => {
    const { first, second } = await startMatch();

    second.send({ type: "action", action: { type: "step" }, moveNumber: 0 });
    expect(await second.next("rejected")).toMatchObject({ code: "illegal" });

    first.send({ type: "action", action: { type: "step" }, moveNumber: 7 });
    expect(await first.next("rejected")).toMatchObject({ code: "stale" });
    expect((await first.next("state")).moveNumber).toBe(0);

    first.send({ type: "action", action: { type: "teleport" }, moveNumber: 0 });
    expect(await first.next("rejected")).toMatchObject({ code: "illegal" });

    first.sendRaw("this is not json");
    expect(await first.next("rejected")).toMatchObject({ code: "bad-message" });
  });

  it("refuses moves before both seats are taken and from spectators", async () => {
    const code = await createMatch();
    const a = await Player.connect(code);
    a.send({ type: "join" });
    await a.next("welcome");
    a.send({ type: "action", action: { type: "step" }, moveNumber: 0 });
    expect(await a.next("rejected")).toMatchObject({ code: "waiting" });

    const watcher = await Player.connect(code);
    watcher.send({ type: "action", action: { type: "step" }, moveNumber: 0 });
    expect(await watcher.next("rejected")).toMatchObject({ code: "not-seated" });
  });

  it("lets both seats act during setup without waiting on each other", async () => {
    const code = await createMatch({ stepsToWin: 3, setupPicks: true });
    const red = await Player.connect(code);
    red.send({ type: "join" });
    await red.next("welcome");
    const blue = await Player.connect(code);
    blue.send({ type: "join" });
    await blue.next("welcome");
    const start = await red.next("state", (m) => m.phase === "playing");
    expect(start.status).toEqual({ kind: "setup", waitingFor: ["red", "blue"] });

    // Red picks; a repeated pick is refused by the rules, not as stale.
    red.send({ type: "action", action: { type: "pick" }, moveNumber: 0 });
    await red.next("state", (m) => m.moveNumber === 1);
    red.send({ type: "action", action: { type: "pick" }, moveNumber: 0 });
    expect(await red.next("rejected")).toMatchObject({ code: "illegal" });

    // Blue picks having seen only move 0; that must not be refused as stale.
    blue.send({ type: "action", action: { type: "pick" }, moveNumber: 0 });
    const afterSetup = await red.next("state", (m) => m.moveNumber === 2);
    expect(afterSetup.status.kind).toBe("playing");

    // Once play starts, an old move number is stale again.
    red.send({ type: "action", action: { type: "step" }, moveNumber: 1 });
    expect(await red.next("rejected")).toMatchObject({ code: "stale" });
  });

  it("plays a whole game to the end and then refuses further moves", async () => {
    const { first, second } = await startMatch();
    let moveNumber = 0;
    // Stand-in game: first to 3 steps wins, so the first mover wins on move 5.
    for (const player of [first, second, first, second, first]) {
      player.send({ type: "action", action: { type: "step" }, moveNumber });
      const expected = moveNumber + 1;
      moveNumber = (await player.next("state", (m) => m.moveNumber === expected)).moveNumber;
    }
    const final = await second.next("state", (m) => m.moveNumber === 5);
    expect(final.phase).toBe("finished");
    expect(final.status).toMatchObject({ kind: "finished" });

    second.send({ type: "action", action: { type: "step" }, moveNumber });
    expect(await second.next("rejected")).toMatchObject({ code: "finished" });
  });

  it("gives out a match's record only once it is over", async () => {
    const { code, first, second } = await startMatch();
    expect((await api(`/api/matches/${code}/record`)).status).toBe(409);
    let moveNumber = 0;
    for (const player of [first, second, first, second, first]) {
      player.send({ type: "action", action: { type: "step" }, moveNumber });
      const expected = moveNumber + 1;
      moveNumber = (await player.next("state", (m) => m.moveNumber === expected)).moveNumber;
    }
    const response = await api(`/api/matches/${code}/record`);
    expect(response.status).toBe(200);
    const record = (await response.json()) as Record<string, unknown>;
    expect(record).toMatchObject({ code, config: { stepsToWin: 3 }, status: { kind: "finished" } });
    expect(typeof record.seed).toBe("string");
    expect(record.actions).toHaveLength(5);
    expect((record.actions as { action: unknown }[])[0]).toMatchObject({ action: { type: "step" } });
    expect((await api("/api/matches/ZZZZZZ/record")).status).toBe(404);
    expect((await api(`/api/matches/${code}/record`, { method: "POST" })).status).toBe(405);
  });

  it("tells the other player when someone disconnects", async () => {
    const { first, second } = await startMatch();
    second.close();
    const presence = await first.next("presence");
    const seats = Object.values(presence.players);
    expect(seats.filter((p) => p.connected)).toHaveLength(1);
  });
});

describe("storage and hibernation", () => {
  it("keeps the game and the sockets' seats across hibernation", async () => {
    const { code, first, second } = await startMatch();
    first.send({ type: "action", action: { type: "step" }, moveNumber: 0 });
    await second.next("state");

    // Tear the object out of memory; its sockets hibernate and stay open.
    await evictDurableObject(env.MATCHES.getByName(code));

    second.send({ type: "action", action: { type: "step" }, moveNumber: 1 });
    const state = await first.next("state", (m) => m.moveNumber === 2);
    expect(state.view.steps.red + state.view.steps.blue).toBe(2);
  });

  it("records every move in the move log", async () => {
    const { code, first } = await startMatch();
    first.send({ type: "action", action: { type: "step" }, moveNumber: 0 });
    await first.next("state");
    const moves = await runInDurableObject(env.MATCHES.getByName(code), (_instance, state) =>
      state.storage.sql.exec("SELECT move_number, action FROM moves").toArray(),
    );
    expect(moves).toEqual([{ move_number: 1, action: '{"type":"step"}' }]);
  });

  it("deletes a match after it sits idle, and keeps it before then", async () => {
    const code = await createMatch();
    const stub = env.MATCHES.getByName(code);

    // Not idle long enough yet: the alarm only reschedules.
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await stub.summary()).not.toBeNull();

    await runInDurableObject(stub, async (_instance, state) => {
      state.storage.sql.exec("UPDATE match SET updated_at = ?", Date.now() - KEEP_IDLE_MATCH_MS - 1);
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await stub.summary()).toBeNull();
    expect((await api(`/api/matches/${code}`)).status).toBe(404);
  });

  it("keeps a finished match for a shorter time", async () => {
    const code = await createMatch();
    const stub = env.MATCHES.getByName(code);
    await runInDurableObject(stub, async (_instance, state) => {
      state.storage.sql.exec(
        "UPDATE match SET finished = 1, updated_at = ?",
        Date.now() - KEEP_FINISHED_MATCH_MS - 1,
      );
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await stub.summary()).toBeNull();
  });

  it("won't create two matches under one code", async () => {
    const code = await createMatch();
    expect(await env.MATCHES.getByName(code).create(code)).toEqual({ ok: false, reason: "exists" });
  });
});

describe("chat", () => {
  // Leaves out a history message that can arrive just after startMatch clears the inbox.
  const live = (message: { history?: boolean }) => !message.history;

  it("sends a line to both players but not to spectators", async () => {
    const { code, first, second } = await startMatch();
    const watcher = await Player.connect(code);
    watcher.send({ type: "join", spectate: true });
    await watcher.next("welcome");

    first.send({ type: "chat", text: "  good luck!  " });
    const mine = await first.next("chat", live);
    const theirs = await second.next("chat", live);
    expect(mine.lines).toHaveLength(1);
    expect(mine.lines[0]).toMatchObject({ text: "good luck!", id: expect.any(Number) });
    expect(theirs.lines).toEqual(mine.lines);

    second.send({ type: "chat", phrase: "thanks" });
    expect((await first.next("chat", live)).lines[0]).toMatchObject({ phrase: "thanks" });
    await expect(watcher.next("chat", () => true, 200)).rejects.toThrow(/timed out/);
  });

  it("refuses chat from a spectator", async () => {
    const { code } = await startMatch();
    const watcher = await Player.connect(code);
    watcher.send({ type: "join", spectate: true });
    await watcher.next("welcome");
    watcher.send({ type: "chat", text: "hi" });
    expect((await watcher.next("rejected")).code).toBe("not-seated");
  });

  it("gives a returning player the chat so far", async () => {
    const { code, first, tokens } = await startMatch();
    first.send({ type: "chat", phrase: "hello" });
    await first.next("chat", live);
    first.send({ type: "chat", text: "ready?" });
    await first.next("chat", live);

    const back = await Player.connect(code);
    back.send({ type: "join", token: tokens.red! });
    const history = await back.next("chat");
    expect(history.history).toBe(true);
    expect(history.lines.map((l) => l.text ?? l.phrase)).toEqual(["hello", "ready?"]);
    expect(history.lines[0]!.id).toBeLessThan(history.lines[1]!.id);
  });

  it("slows down a player who sends too fast", async () => {
    const { first } = await startMatch();
    for (let i = 0; i < 5; i++) {
      first.send({ type: "chat", text: `line ${i}` });
      await first.next("chat", live);
    }
    first.send({ type: "chat", text: "one more" });
    expect((await first.next("rejected")).code).toBe("chat-too-fast");
  });
});
