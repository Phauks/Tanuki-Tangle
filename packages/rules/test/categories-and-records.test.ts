import { describe, expect, it } from "vite-plus/test";
import {
  ALL_CARDS,
  CARD_SETS,
  applyAction,
  cardKinds,
  chooseBotAction,
  createInitialState,
  newRecord,
  rectangleBoard,
  recordAction,
  replayRecord,
  validateConfig,
  validateCustomCard,
  handOf,
} from "../src";
import type { GameRecord, MatchConfig, Seat } from "../src";

describe("card categories", () => {
  it("gives every card at least one kind and sorts the special cards correctly", () => {
    for (const card of Object.values(ALL_CARDS)) expect(cardKinds(card).length).toBeGreaterThan(0);
    expect(cardKinds(ALL_CARDS["base/tiger"]!)).toEqual(["plain"]);
    expect(cardKinds(ALL_CARDS["forgotten-moves/wolf"]!)).toEqual(["conditional"]);
    expect(cardKinds(ALL_CARDS["forgotten-moves/koi"]!)).toEqual(["dual", "conditional"]);
    expect(cardKinds(ALL_CARDS["forgotten-moves/whale"]!)).toEqual(["wind-spirit", "conditional"]);
    expect(cardKinds(ALL_CARDS["onikage/tiger"]!)).toEqual(["shuriken"]);
    expect(Object.values(CARD_SETS).every((s) => s.description.length > 0)).toBe(true);
  });

  it("leaves switched-off cards out of the deck", () => {
    const excluded = CARD_SETS.base.cards.slice(0, 11).map((c) => c.id);
    const config: MatchConfig = {
      board: "classic",
      cardSets: ["base"],
      excludedCards: excluded,
      modules: [],
    };
    const s = createInitialState(config, "x");
    const dealt = [...handOf(s, "red"), ...handOf(s, "blue"), s.spare, ...s.deck];
    expect(dealt).toHaveLength(5);
    expect(dealt.some((c) => excluded.includes(c as string))).toBe(false);
    expect(
      validateConfig({ ...config, excludedCards: CARD_SETS.base.cards.slice(0, 12).map((c) => c.id) }),
    ).toEqual(["These card sets have fewer than 5 cards that fit this board and these rules."]);
  });
});

describe("game records", () => {
  it("replays a recorded game to exactly the same positions", () => {
    const config: MatchConfig = {
      board: "classic",
      cardSets: ["base", "senseis-path"],
      modules: ["knowledge"],
    };
    let record: GameRecord = newRecord(config, "replay-seed");
    let state = createInitialState(config, "replay-seed");
    const seen = [state];
    for (let turn = 0; turn < 60 && state.status.kind !== "finished"; turn++) {
      const seat = (state.status.kind === "playing" ? state.status.toMove : "red") as Seat;
      const action = chooseBotAction(state, seat, (turn * 0.37) % 1);
      if (!action) break;
      const result = applyAction(state, seat, action);
      if (!result.ok) throw new Error(result.reason);
      state = result.state;
      seen.push(state);
      record = recordAction(record, seat, action, state);
    }
    const stored = JSON.parse(JSON.stringify(record)) as GameRecord;
    const replay = replayRecord(stored);
    expect(replay.ok).toBe(true);
    expect(replay.states.map((s) => JSON.stringify(s))).toEqual(seen.map((s) => JSON.stringify(s)));
    expect(stored.status).toEqual(state.status);
  });

  it("keeps the positions before an action that no longer replays", () => {
    const record = newRecord({ board: "classic", cardSets: ["base"], modules: [] }, "bad");
    const broken: GameRecord = {
      ...record,
      actions: [{ seat: "red", action: { type: "pass", card: "base/tiger" } }],
    };
    const replay = replayRecord(broken);
    expect(replay.ok).toBe(false);
    expect(replay.states).toHaveLength(1);
  });
});

describe("custom cards", () => {
  const leap = {
    id: "custom/leap",
    name: "Leap",
    set: "custom" as const,
    topology: "square" as const,
    moves: [
      { offset: [0, 3] as [number, number] },
      { offset: [-1, -1] as [number, number], when: "move-only" as const },
    ],
  };

  it("deals custom cards carried in the match settings and replays them", () => {
    const config: MatchConfig = {
      board: "classic",
      cardSets: [],
      cards: ["custom/leap", "base/crab", "base/monkey", "base/ox", "base/boar"],
      customCards: [leap],
      modules: [],
      firstPlayer: "red",
    };
    const s = createInitialState(config, "c");
    expect(s.cards["custom/leap"]?.name).toBe("Leap");
    const after = applyAction(s, "red", { type: "move", card: "custom/leap", from: "2,0", to: "2,3" });
    expect(after.ok).toBe(true);
    let record = newRecord(config, "c");
    if (after.ok)
      record = recordAction(
        record,
        "red",
        { type: "move", card: "custom/leap", from: "2,0", to: "2,3" },
        after.state,
      );
    expect(replayRecord(record).ok).toBe(true);
  });

  it("gives the Master and the Students their own move sets on one custom card", () => {
    const split = {
      id: "custom/split",
      name: "Split",
      set: "custom" as const,
      topology: "square" as const,
      flavorText: "The teacher leaps; the pupils step.",
      glyph: "分",
      moves: [
        { offset: [0, 2] as [number, number], piece: "master" as const },
        { offset: [0, 1] as [number, number], piece: "student" as const },
      ],
    };
    expect(validateCustomCard(split)).toBeNull();
    const config: MatchConfig = {
      board: "classic",
      cardSets: [],
      cards: ["custom/split", "base/crab", "base/monkey", "base/ox", "base/boar"],
      customCards: [split],
      modules: [],
      firstPlayer: "red",
    };
    const s = createInitialState(config, "d");
    const play = (from: string, to: string) =>
      applyAction(s, "red", { type: "move", card: "custom/split", from, to }).ok;
    expect(play("2,0", "2,2")).toBe(true);
    expect(play("2,0", "2,1")).toBe(false);
    expect(play("0,0", "0,1")).toBe(true);
    expect(play("0,0", "0,2")).toBe(false);
  });

  it("checks a custom card's character", () => {
    expect(validateCustomCard({ ...leap, glyph: "虎" })).toBeNull();
    expect(validateCustomCard({ ...leap, glyph: "蟷螂" })).toBeNull();
    expect(validateCustomCard({ ...leap, glyph: "" })).not.toBeNull();
    expect(validateCustomCard({ ...leap, glyph: "一二三四五" })).not.toBeNull();
  });

  it("refuses broken or oversized custom cards", () => {
    const base: MatchConfig = { board: "classic", cardSets: ["base", "custom"], modules: [] };
    expect(validateConfig({ ...base, customCards: [leap] })).toEqual([]);
    expect(validateConfig({ ...base, customCards: [{ ...leap, id: "base/tiger" }] })).not.toEqual([]);
    expect(validateConfig({ ...base, customCards: [{ ...leap, moves: [] }] })).not.toEqual([]);
    expect(validateConfig({ ...base, customCards: [{ ...leap, moves: [{ offset: [0, 9] }] }] })).not.toEqual(
      [],
    );
    expect(validateConfig({ ...base, customCards: [{ ...leap, moves: [{ offset: [0, 0] }] }] })).not.toEqual(
      [],
    );
    expect(validateConfig({ ...base, customCards: [leap, leap] })).not.toEqual([]);
  });
});

describe("custom maps", () => {
  it("plays on an inline board with terrain and refuses unknown terrain", () => {
    const board = rectangleBoard(5, 6, "custom-long");
    board.cells = board.cells.map((c) => (c.y === 2 ? { ...c, terrain: "water" as const } : c));
    const config: MatchConfig = { board, cardSets: ["base"], modules: [] };
    expect(validateConfig(config)).toEqual([]);
    const s = createInitialState(config, "m");
    expect(s.board.cells.filter((c) => c.terrain === "water")).toHaveLength(5);
    const bad = {
      ...board,
      cells: board.cells.map((c, i) => (i === 0 ? { ...c, terrain: "lava" as never } : c)),
    };
    expect(validateConfig({ ...config, board: bad })).not.toEqual([]);
  });
});
