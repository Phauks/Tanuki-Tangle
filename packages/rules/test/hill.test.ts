import { describe, expect, it } from "vite-plus/test";
import {
  applyAction,
  cellId,
  createInitialState,
  hillsOf,
  rectangleBoard,
  validateConfig,
  validateCustomCard,
  handOf,
} from "../src";
import type { CardDefinition, GameState, MatchConfig } from "../src";

// Forward one, back one: a piece can step onto the hill and off again.
const cards: CardDefinition[] = ["a", "b", "c", "d", "e"].map((k) => ({
  id: `custom/rock-${k}`,
  name: `Rock ${k}`,
  set: "custom",
  topology: "square",
  moves: [{ offset: [0, 1] }, { offset: [0, -1] }],
}));

function game(hillTurns?: number, hills?: string[]): GameState {
  const board = rectangleBoard(5, 5, "hill-test");
  if (hills) board.hills = hills;
  const config: MatchConfig = {
    board,
    cardSets: [],
    cards: cards.map((c) => c.id),
    customCards: cards,
    modules: ["hill"],
    ...(hillTurns ? { hillTurns } : {}),
    firstPlayer: "red",
  };
  expect(validateConfig(config)).toEqual([]);
  return createInitialState(config, "hill");
}

function move(state: GameState, from: string, to: string): GameState {
  const seat = state.status.kind === "playing" ? state.status.toMove : "red";
  const card = handOf(state, seat)[0] as string;
  const result = applyAction(state, seat, { type: "move", card, from, to });
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

describe("hold the hill", () => {
  it("uses the center when a board marks no hills", () => {
    expect(hillsOf(game().board)).toEqual([cellId(2, 2)]);
    expect(hillsOf(game(2, ["0,2", "4,2"]).board)).toEqual(["0,2", "4,2"]);
  });

  it("wins after holding the hill for the set number of turns in a row", () => {
    let s = game(2);
    s = move(s, "0,0", "0,1"); // red
    s = move(s, "0,4", "0,3"); // blue
    s = move(s, "2,0", "2,1"); // red master toward the hill
    s = move(s, "0,3", "0,2"); // blue
    s = move(s, "2,1", "2,2"); // red on the hill: 1 of 2
    expect(s.lastEvents).toContainEqual({ type: "hill-held", seat: "red", count: 1, needed: 2 });
    s = move(s, "0,2", "0,3"); // blue steps back
    s = move(s, "0,1", "0,2"); // red student moves, master stays: 2 of 2
    expect(s.status).toEqual({ kind: "finished", winner: "red", reason: "held-hill" });
  });

  it("resets the count when you end a turn off the hill", () => {
    let s = game(2);
    s = move(s, "2,0", "2,1");
    s = move(s, "0,4", "0,3");
    s = move(s, "2,1", "2,2"); // 1 of 2
    s = move(s, "0,3", "0,2");
    s = move(s, "2,2", "2,1"); // off the hill: back to 0
    expect(s.modules.hill?.held.red).toBe(0);
    expect(s.status.kind).toBe("playing");
  });

  it("refuses a hill turn count out of range and checks card flavor text", () => {
    const board = rectangleBoard(5, 5);
    const config: MatchConfig = { board, cardSets: ["base"], modules: ["hill"], hillTurns: 0 };
    expect(() => createInitialState(config, "x")).toThrow();
    const card = { ...(cards[0] as CardDefinition), flavorText: "Stand firm." };
    expect(validateCustomCard(card)).toBeNull();
    expect(validateCustomCard({ ...card, flavorText: "x".repeat(201) })).not.toBeNull();
  });
});
