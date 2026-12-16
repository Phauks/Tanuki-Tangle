import { describe, expect, it } from "vite-plus/test";
import { Player, createMatch, startMatch } from "./helpers";

/** Plays `count` steps, the players taking turns from `first`. Returns the move number reached. */
async function playSteps(first: Player, second: Player, count: number): Promise<number> {
  let moveNumber = 0;
  for (let i = 0; i < count; i++) {
    const player = i % 2 === 0 ? first : second;
    player.send({ type: "action", action: { type: "step" }, moveNumber });
    const expected = moveNumber + 1;
    moveNumber = (await player.next("state", (m) => m.moveNumber === expected)).moveNumber;
  }
  return moveNumber;
}

describe("going back", () => {
  it("goes back to any earlier position once the other player allows it", async () => {
    const { first, second } = await startMatch({ stepsToWin: 5 });
    await playSteps(first, second, 3);

    // The second player asks to go back to the start, taking back all three moves.
    second.send({ type: "undo-request", moveNumber: 3, to: 0 });
    const asked = await first.next("state", (m) => m.undo?.answer === "asked");
    expect(asked.undo).toMatchObject({ moveNumber: 3, to: 0, answer: "asked" });
    expect(asked.moveNumber).toBe(3);

    first.send({ type: "undo-reply", accept: true, moveNumber: 3 });
    const back = await second.next("state", (m) => m.undo?.answer === "accepted");
    expect(back.moveNumber).toBe(0);
    expect(back.view.steps).toEqual({ red: 0, blue: 0 });
    await first.next("state", (m) => m.undo?.answer === "accepted");

    // Play goes on from there, and the same moves may be asked about again.
    first.send({ type: "action", action: { type: "step" }, moveNumber: 0 });
    const replayed = await second.next("state", (m) => m.moveNumber === 1);
    expect(replayed.undo).toBeUndefined();
    first.send({ type: "undo-request", moveNumber: 1, to: 0 });
    await second.next("state", (m) => m.undo?.answer === "asked");
  });

  it("keeps the game when the other player refuses, and lets them ask again", async () => {
    const { first, second } = await startMatch();
    await playSteps(first, second, 2);
    first.send({ type: "undo-request", moveNumber: 2, to: 1 });
    await second.next("state", (m) => m.undo?.answer === "asked");

    second.send({ type: "undo-reply", accept: false, moveNumber: 2 });
    const declined = await first.next("state", (m) => m.undo?.answer === "declined");
    expect(declined.moveNumber).toBe(2);
    expect(declined.undo).toMatchObject({ to: 1 });

    first.send({ type: "undo-request", moveNumber: 2, to: 0 });
    expect((await second.next("state", (m) => m.undo?.answer === "asked")).undo).toMatchObject({ to: 0 });
  });

  it("lets the request lapse when the other player moves instead", async () => {
    const { first, second } = await startMatch();
    await playSteps(first, second, 1);
    first.send({ type: "undo-request", moveNumber: 1, to: 0 });
    await second.next("state", (m) => m.undo?.answer === "asked");

    second.send({ type: "action", action: { type: "step" }, moveNumber: 1 });
    const moved = await first.next("state", (m) => m.moveNumber === 2);
    expect(moved.undo).toBeUndefined();

    second.send({ type: "undo-reply", accept: true, moveNumber: 1 });
    expect(await second.next("rejected")).toMatchObject({ code: "no-undo" });
  });

  it("refuses positions that don't exist, a second request, and answering your own", async () => {
    const { first, second } = await startMatch();
    // Nothing played yet.
    first.send({ type: "undo-request", moveNumber: 0, to: 0 });
    expect(await first.next("rejected")).toMatchObject({ code: "bad-message" });

    await playSteps(first, second, 2);
    // Not the latest move number.
    first.send({ type: "undo-request", moveNumber: 1, to: 0 });
    expect(await first.next("rejected")).toMatchObject({ code: "stale" });
    // No answering without a request.
    second.send({ type: "undo-reply", accept: true, moveNumber: 2 });
    expect(await second.next("rejected")).toMatchObject({ code: "no-undo" });

    first.send({ type: "undo-request", moveNumber: 2, to: 1 });
    await first.next("state", (m) => m.undo?.answer === "asked");
    // Only one request at a time, and the asker can't answer it.
    second.send({ type: "undo-request", moveNumber: 2, to: 0 });
    expect(await second.next("rejected")).toMatchObject({ code: "no-undo" });
    first.send({ type: "undo-reply", accept: true, moveNumber: 2 });
    expect(await first.next("rejected")).toMatchObject({ code: "no-undo" });
  });

  it("can go back from a finished game, but not for spectators", async () => {
    const code = await createMatch({ stepsToWin: 1 });
    const red = await Player.connect(code);
    red.send({ type: "join" });
    await red.next("welcome");
    const blue = await Player.connect(code);
    blue.send({ type: "join" });
    await blue.next("welcome");
    const watcher = await Player.connect(code);
    watcher.send({ type: "join", spectate: true });
    await watcher.next("welcome");
    const start = await red.next("state", (m) => m.phase === "playing");
    const [mover, other] =
      start.status.kind === "playing" && start.status.toMove === "red" ? [red, blue] : [blue, red];

    mover.send({ type: "action", action: { type: "step" }, moveNumber: 0 });
    await other.next("state", (m) => m.phase === "finished");

    watcher.send({ type: "undo-request", moveNumber: 1, to: 0 });
    expect(await watcher.next("rejected")).toMatchObject({ code: "not-seated" });

    other.send({ type: "undo-request", moveNumber: 1, to: 0 });
    await mover.next("state", (m) => m.undo?.answer === "asked");
    mover.send({ type: "undo-reply", accept: true, moveNumber: 1 });
    const back = await other.next("state", (m) => m.undo?.answer === "accepted");
    expect(back.phase).toBe("playing");
    expect(back.moveNumber).toBe(0);
  });
});
