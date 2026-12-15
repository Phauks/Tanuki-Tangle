import { describe, expect, it } from "vite-plus/test";
import { ALL_CARDS, cellId, createInitialState, legalActions, rectangleBoard } from "../src";
import type { CardDefinition, GameState, MatchConfig, ModuleId, Piece, Terrain } from "../src";

// Five identical cards: one step forward, two steps forward, one step diagonally forward-right.
const cards: CardDefinition[] = ["a", "b", "c", "d", "e"].map((k) => ({
  id: `custom/step-${k}`,
  name: `Step ${k}`,
  set: "custom",
  topology: "square",
  moves: [{ offset: [0, 1] }, { offset: [0, 2] }, { offset: [1, 1] }],
}));

function game(terrain: Record<string, Terrain>, modules: ModuleId[], pieces: Piece[]): GameState {
  const board = rectangleBoard(5, 5, "terrain-test");
  board.cells = board.cells.map((c) => (terrain[c.id] ? { ...c, terrain: terrain[c.id] } : c));
  const config: MatchConfig = {
    board,
    cardSets: [],
    cards: cards.map((c) => c.id),
    customCards: cards,
    modules,
  };
  const state = createInitialState(config, "terrain");
  const spirit = state.pieces.filter((p) => p.role === "spirit");
  state.pieces = [...pieces, ...spirit];
  state.status = { kind: "playing", toMove: "red" };
  return state;
}

const red = (id: string, role: "master" | "student", x: number, y: number): Piece => ({
  id,
  owner: "red",
  role,
  cell: cellId(x, y),
});
const blue = (id: string, role: "master" | "student", x: number, y: number): Piece => ({
  id,
  owner: "blue",
  role,
  cell: cellId(x, y),
});

function targets(state: GameState, from: string): string[] {
  return [
    ...new Set(
      legalActions(state, "red").flatMap((a) => (a.type === "move" && a.from === from ? [a.to] : [])),
    ),
  ].sort();
}

describe("terrain rules", () => {
  const pieces = [red("rm", "master", 2, 0), red("rs", "student", 0, 0), blue("bm", "master", 4, 4)];

  it("does nothing when the rule is off", () => {
    const s = game({ "2,1": "water", "0,1": "stone" }, [], pieces);
    expect(targets(s, "2,0")).toEqual(["2,1", "2,2", "3,1"]);
    expect(targets(s, "0,0")).toEqual(["0,1", "0,2", "1,1"]);
  });

  it("keeps pieces off water and stone but lets them jump over", () => {
    const s = game({ "2,1": "water", "0,1": "stone" }, ["terrain"], pieces);
    expect(targets(s, "2,0")).toEqual(["2,2", "3,1"]);
    expect(targets(s, "0,0")).toEqual(["0,2", "1,1"]);
  });

  it("lets a piece on sand move only one step", () => {
    const s = game({ "0,0": "sand" }, ["terrain"], pieces);
    expect(targets(s, "0,0")).toEqual(["0,1", "1,1"]);
  });

  it("lets only a Master capture a piece in wood", () => {
    const s = game(
      { "0,2": "wood", "2,2": "wood" },
      ["terrain"],
      [...pieces, blue("b1", "student", 0, 2), blue("b2", "student", 2, 2)],
    );
    expect(targets(s, "0,0")).not.toContain("0,2");
    expect(targets(s, "2,0")).toContain("2,2");
  });

  it("lets the Wind Spirit cross water but not stone", () => {
    const s = game({ "2,3": "stone", "3,3": "water" }, ["terrain", "wind-spirit"], pieces);
    expect(s.pieces.find((p) => p.role === "spirit")?.cell).toBe("2,2");
    expect(targets(s, "2,2")).toEqual(["2,4", "3,3"]);
  });
});

describe("Way of the Wind", () => {
  it("has Scorpion as printed in the rulebook", () => {
    const scorpion = ALL_CARDS["way-of-the-wind/scorpion"];
    expect(scorpion?.moves.map((m) => m.offset)).toEqual([
      [1, 1],
      [1, -1],
    ]);
    expect(scorpion?.spiritMoves?.map((m) => m.offset)).toEqual([
      [-1, 2],
      [1, 2],
      [-2, 1],
      [2, 1],
    ]);
    expect(scorpion?.requires).toEqual(["wind-spirit"]);
  });
});
