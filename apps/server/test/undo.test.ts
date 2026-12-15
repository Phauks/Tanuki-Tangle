import { describe, expect, it } from "vite-plus/test";
import { Player, createMatch, startMatch } from "./helpers";

describe("taking back a move", () => {
  it("takes back the last move once the other player allows it", async () => {
    const { first, second } = await startMatch();
    first.send({ type: "action", action: { type: "step" }, moveNumber: 0 });
    await first.next("state", (m) => m.moveNumber === 1);

    first.send({ type: "undo-request", moveNumber: 1 });
    const asked = await second.next("state", (m) => m.undo?.answer === "asked");
    expect(asked.undo).toEqual({
      seat: (await first.next("state")).undo!.seat,
      moveNumber: 1,
      answer: "asked",
    });
    expect(asked.moveNumber).toBe(1);

    second.send({ type: "undo-reply", accept: true, moveNumber: 1 });
    const back = await first.next("state", (m) => m.undo?.answer === "accepted");
    expect(back.moveNumber).toBe(0);
    expect(back.view.steps).toEqual({ red: 0, blue: 0 });
    expect(back.status).toMatchObject({ kind: "playing", toMove: asked.undo!.seat });
    await second.next("state", (m) => m.undo?.answer === "accepted");

    // The same player moves again, and may ask about that move too.
    first.send({ type: "action", action: { type: "step" }, moveNumber: 0 });
    const replayed = await second.next("state", (m) => m.moveNumber === 1);
    expect(replayed.undo).toBeUndefined();
    first.send({ type: "undo-request", moveNumber: 1 });
    await second.next("state", (m) => m.undo?.answer === "asked");
  });

  it("keeps the move when the other player refuses, and allows one request per move", async () => {
    const { first, second } = await startMatch();
    first.send({ type: "action", action: { type: "step" }, moveNumber: 0 });
    await second.next("state", (m) => m.moveNumber === 1);
    first.send({ type: "undo-request", moveNumber: 1 });
    await second.next("state", (m) => m.undo?.answer === "asked");

    second.send({ type: "undo-reply", accept: false, moveNumber: 1 });
    const declined = await first.next("state", (m) => m.undo?.answer === "declined");
    expect(declined.moveNumber).toBe(1);

    first.send({ type: "undo-request", moveNumber: 1 });
    expect(await first.next("rejected")).toMatchObject({ code: "no-undo" });
  });

  it("lets the request lapse when the other player moves instead", async () => {
    const { first, second } = await startMatch();
    first.send({ type: "action", action: { type: "step" }, moveNumber: 0 });
    await second.next("state", (m) => m.moveNumber === 1);
    first.send({ type: "undo-request", moveNumber: 1 });
    await second.next("state", (m) => m.undo?.answer === "asked");

    second.send({ type: "action", action: { type: "step" }, moveNumber: 1 });
    const moved = await first.next("state", (m) => m.moveNumber === 2);
    expect(moved.undo).toBeUndefined();

    second.send({ type: "undo-reply", accept: true, moveNumber: 1 });
    expect(await second.next("rejected")).toMatchObject({ code: "no-undo" });
  });

  it("only takes back one move: the asker's own, just played", async () => {
    const { first, second } = await startMatch();
    // Nothing played yet.
    first.send({ type: "undo-request", moveNumber: 0 });
    expect(await first.next("rejected")).toMatchObject({ code: "no-undo" });

    first.send({ type: "action", action: { type: "step" }, moveNumber: 0 });
    await second.next("state", (m) => m.moveNumber === 1);
    // Not the other player's move.
    second.send({ type: "undo-request", moveNumber: 1 });
    expect(await second.next("rejected")).toMatchObject({ code: "no-undo" });
    // Not an older move.
    first.send({ type: "undo-request", moveNumber: 0 });
    expect(await first.next("rejected")).toMatchObject({ code: "stale" });
    // No answering without a request, and no answering your own.
    second.send({ type: "undo-reply", accept: true, moveNumber: 1 });
    expect(await second.next("rejected")).toMatchObject({ code: "no-undo" });
    first.send({ type: "undo-request", moveNumber: 1 });
    await first.next("state", (m) => m.undo?.answer === "asked");
    first.send({ type: "undo-reply", accept: true, moveNumber: 1 });
    expect(await first.next("rejected")).toMatchObject({ code: "no-undo" });
  });

  it("refuses spectators, setup picks and finished games", async () => {
    const code = await createMatch({ stepsToWin: 1, setupPicks: true });
    const red = await Player.connect(code);
    red.send({ type: "join" });
    await red.next("welcome");
    const blue = await Player.connect(code);
    blue.send({ type: "join" });
    await blue.next("welcome");
    const watcher = await Player.connect(code);
    watcher.send({ type: "join", spectate: true });
    await watcher.next("welcome");

    red.send({ type: "action", action: { type: "pick" }, moveNumber: 0 });
    await red.next("state", (m) => m.moveNumber === 1);
    red.send({ type: "undo-request", moveNumber: 1 });
    expect(await red.next("rejected")).toMatchObject({ code: "no-undo" });

    blue.send({ type: "action", action: { type: "pick" }, moveNumber: 1 });
    const playing = await red.next("state", (m) => m.moveNumber === 2);
    expect(playing.status.kind).toBe("playing");
    // Blue's pick finished setup, but it was not a move in turn.
    blue.send({ type: "undo-request", moveNumber: 2 });
    expect(await blue.next("rejected")).toMatchObject({ code: "no-undo" });

    watcher.send({ type: "undo-request", moveNumber: 2 });
    expect(await watcher.next("rejected")).toMatchObject({ code: "not-seated" });

    // One step wins; the game is over, so it can't be taken back.
    const mover = playing.status.kind === "playing" && playing.status.toMove === "red" ? red : blue;
    mover.send({ type: "action", action: { type: "step" }, moveNumber: 2 });
    await mover.next("state", (m) => m.phase === "finished");
    mover.send({ type: "undo-request", moveNumber: 3 });
    expect(await mover.next("rejected")).toMatchObject({ code: "no-undo" });
  });
});
