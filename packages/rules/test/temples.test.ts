import { describe, expect, it } from "vite-plus/test";
import {
  applyAction,
  cellId,
  createInitialState,
  handOf,
  rectangleBoard,
  templesOf,
  validateConfig,
} from "../src";
import type { CardDefinition, GameState, MatchConfig } from "../src";

const cards: CardDefinition[] = ["a", "b", "c", "d", "e"].map((k) => ({
  id: `custom/forward-${k}`,
  name: `Forward ${k}`,
  set: "custom",
  topology: "square",
  moves: [{ offset: [0, 1] }],
}));

function game(): GameState {
  // An even-width board with two temples per side.
  const board = rectangleBoard(5, 4, "two-temples");
  board.start.red = { master: cellId(1, 0), students: [cellId(3, 0)] };
  board.start.blue = { master: cellId(3, 3), students: [cellId(1, 3)] };
  board.temples = { red: cellId(1, 0), blue: cellId(3, 3) };
  board.extraTemples = { red: [cellId(4, 0)], blue: [cellId(0, 3)] };
  const config: MatchConfig = {
    board,
    cardSets: [],
    cards: cards.map((c) => c.id),
    customCards: cards,
    modules: [],
  };
  expect(validateConfig(config)).toEqual([]);
  const state = createInitialState(config, "temples");
  state.status = { kind: "playing", toMove: "red" };
  return state;
}

describe("several temples", () => {
  it("lists every temple a seat defends", () => {
    const s = game();
    expect(templesOf(s.board, "red")).toEqual(["1,0", "4,0"]);
    expect(templesOf(s.board, "blue")).toEqual(["3,3", "0,3"]);
  });

  it("wins when the Master reaches any of the other side's temples", () => {
    const s = game();
    const master = s.pieces.find((p) => p.owner === "red" && p.role === "master");
    if (!master) throw new Error("no master");
    master.cell = cellId(0, 2);
    const card = handOf(s, "red")[0] as string;
    const result = applyAction(s, "red", { type: "move", card, from: "0,2", to: "0,3" });
    expect(result.ok && result.state.status).toEqual({
      kind: "finished",
      winner: "red",
      reason: "reached-temple",
    });
  });

  it("refuses an extra temple that is not on the board", () => {
    const s = game();
    const bad = { ...s.board, extraTemples: { red: ["9,9"] } };
    expect(validateConfig({ ...s.config, board: bad })).not.toEqual([]);
  });
});
