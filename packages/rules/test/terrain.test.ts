import { describe, expect, it } from "vite-plus/test";
import { ALL_CARDS, applyAction, cellId, createInitialState, legalActions, rectangleBoard } from "../src";
import type { CardDefinition, GameState, MatchConfig, ModuleId, Piece, Seat, Terrain } from "../src";

// Five identical cards: one step forward, two steps forward, one step diagonally forward-right.
const cards: CardDefinition[] = ["a", "b", "c", "d", "e"].map((k) => ({
  id: `custom/step-${k}`,
  name: `Step ${k}`,
  set: "custom",
  topology: "square",
  moves: [{ offset: [0, 1] }, { offset: [0, 2] }, { offset: [1, 1] }],
}));

function game(
  terrain: Record<string, Terrain>,
  modules: ModuleId[],
  pieces: Piece[],
  extra: Partial<MatchConfig> = {},
): GameState {
  const board = rectangleBoard(5, 5, "terrain-test");
  board.cells = board.cells.map((c) => (terrain[c.id] ? { ...c, terrain: terrain[c.id] } : c));
  const config: MatchConfig = {
    board,
    cardSets: [],
    cards: cards.map((c) => c.id),
    customCards: cards,
    modules,
    ...extra,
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

function targets(state: GameState, from: string, seat: Seat = "red"): string[] {
  return [
    ...new Set(
      legalActions(state, seat).flatMap((a) => (a.type === "move" && a.from === from ? [a.to] : [])),
    ),
  ].sort();
}

/** Plays the move from one cell to another with any card that allows it. */
function play(state: GameState, seat: Seat, from: string, to: string): GameState {
  const action = legalActions(state, seat).find((a) => a.type === "move" && a.from === from && a.to === to);
  if (!action) throw new Error(`No move from ${from} to ${to}.`);
  const result = applyAction(state, seat, action);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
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

describe("mire and sinkhole", () => {
  const pieces = [
    red("rm", "master", 2, 0),
    red("rs", "student", 0, 0),
    blue("bm", "master", 4, 4),
    blue("bs", "student", 0, 4),
  ];

  it("holds a piece that moves into a mire through its owner's next turn", () => {
    let s = game({ "0,1": "mire" }, ["terrain"], pieces);
    s = play(s, "red", "0,0", "0,1");
    expect(s.lastEvents).toContainEqual({ type: "piece-stuck", piece: "rs", at: "0,1", until: 2 });
    s = play(s, "blue", "4,4", "4,3");
    expect(targets(s, "0,1")).toEqual([]);
    expect(targets(s, "2,0").length).toBeGreaterThan(0);
    s = play(s, "red", "2,0", "2,1");
    s = play(s, "blue", "4,3", "4,2");
    expect(targets(s, "0,1")).toEqual(["0,2", "0,3", "1,2"]);
    expect(s.modules.terrain?.stuck).toEqual({});
  });

  it("does nothing to a mire when the rule is off", () => {
    let s = game({ "0,1": "mire" }, [], pieces);
    s = play(s, "red", "0,0", "0,1");
    s = play(s, "blue", "4,4", "4,3");
    expect(targets(s, "0,1")).toEqual(["0,2", "0,3", "1,2"]);
  });

  it("lets a held piece be captured", () => {
    let s = game({ "0,1": "mire" }, ["terrain"], [...pieces, blue("b2", "student", 0, 3)]);
    s = play(s, "red", "0,0", "0,1");
    s = play(s, "blue", "0,3", "0,1");
    expect(s.pieces.find((p) => p.id === "rs")).toBeUndefined();
    expect(s.modules.terrain?.stuck.rs).toBeUndefined();
    expect(s.modules.terrain?.stuck.b2).toBe(3);
  });

  it("closes a sinkhole for two turns after a piece leaves it", () => {
    let s = game({ "0,0": "sinkhole" }, ["terrain"], [...pieces, blue("b2", "student", 0, 2)]);
    s = play(s, "red", "0,0", "1,1");
    expect(s.lastEvents).toContainEqual({ type: "cell-closed", at: "0,0", until: 2 });
    expect(targets(s, "0,2", "blue")).toEqual(["0,1"]);
    s = play(s, "blue", "4,4", "4,3");
    s = play(s, "red", "2,0", "2,1");
    expect(targets(s, "0,2", "blue")).toEqual(["0,0", "0,1"]);
  });

  it("closes a sinkhole for the number of turns set for the match", () => {
    let s = game({ "0,0": "sinkhole" }, ["terrain"], [...pieces, blue("b2", "student", 0, 2)], {
      sinkholeTurns: 3,
    });
    s = play(s, "red", "0,0", "1,1");
    s = play(s, "blue", "4,4", "4,3");
    s = play(s, "red", "2,0", "2,1");
    expect(targets(s, "0,2", "blue")).toEqual(["0,1"]);
  });

  it("refuses a sinkhole turn count out of range", () => {
    expect(() => game({}, ["terrain"], pieces, { sinkholeTurns: 0 })).toThrow();
    expect(() => game({}, ["terrain"], pieces, { sinkholeTurns: 11 })).toThrow();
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
