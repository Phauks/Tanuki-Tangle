import { describe, expect, it } from "vite-plus/test";
import {
  applyAction,
  createInitialState,
  defaultMatchConfig,
  legalActions,
  newRecord,
  recordAction,
} from "@game/rules";
import type { GameRecord, GameState } from "@game/rules";
import { decodeGame, encodeGame, shareLink } from "../src/lib/share";

/** Plays the first legal action each turn until the game ends. */
function playedGame(): GameRecord {
  const seed = "share-test";
  let record = newRecord(defaultMatchConfig, seed, "2026-12-15T00:00:00.000Z");
  let state: GameState = createInitialState(defaultMatchConfig, seed);
  for (let i = 0; i < 400 && state.status.kind !== "finished"; i++) {
    const seat = state.status.kind === "playing" ? state.status.toMove : state.status.waitingFor[0]!;
    const action = i === 30 ? ({ type: "resign" } as const) : legalActions(state, seat)[0]!;
    const result = applyAction(state, seat, action);
    if (!result.ok) throw new Error(result.reason);
    record = recordAction(record, seat, action, result.state, "2026-12-15T00:10:00.000Z");
    state = result.state;
  }
  return record;
}

describe("shared game links", () => {
  it("carries a whole game and its players' names, and gives it back exactly", async () => {
    const record = playedGame();
    expect(record.status.kind).toBe("finished");
    const text = await encodeGame({ record, names: { red: "Kitsune" } });
    expect(text).toMatch(/^g1\.[A-Za-z0-9_-]+$/);
    const back = await decodeGame(`#${text}`);
    expect(back?.record).toEqual(record);
    expect(back?.names).toEqual({ red: "Kitsune" });
  });

  it("stays short enough to paste into a chat", async () => {
    const link = await shareLink({ record: playedGame() }, "https://example.com");
    expect(link.startsWith("https://example.com/replay#g1.")).toBe(true);
    expect(link.length).toBeLessThan(2000);
  });

  it("refuses links that were cut, edited or made by something else", async () => {
    const text = await encodeGame({ record: playedGame() });
    expect(await decodeGame(text.slice(0, text.length - 12))).toBeNull();
    expect(await decodeGame("g2." + text.slice(3))).toBeNull();
    expect(await decodeGame("hello")).toBeNull();
    expect(await decodeGame("g1.!!!")).toBeNull();
    expect(await decodeGame("")).toBeNull();
  });

  it("refuses a record whose rules can't set up a game", async () => {
    const record = { ...playedGame(), config: { ...defaultMatchConfig, board: "no-such-board" } };
    expect(await decodeGame(await encodeGame({ record }))).toBeNull();
  });

  it("refuses a link that unpacks to something huge", async () => {
    const record = { ...playedGame(), seed: "x".repeat(2_000_000) };
    expect(await decodeGame(await encodeGame({ record }))).toBeNull();
  });
});
