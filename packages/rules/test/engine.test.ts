import { describe, expect, it } from "vite-plus/test";
import {
  ALL_CARDS,
  CARD_SETS,
  applyAction,
  createInitialState,
  defaultMatchConfig,
  hexitamaBoard,
  rectangleBoard,
  legalActions,
  validateConfig,
  viewFor,
  handOf,
} from "../src";
import type { Action, GameState, MatchConfig, Piece, Seat } from "../src";

const classic = (cards: string[], extra: Partial<MatchConfig> = {}): GameState =>
  createInitialState(
    { board: "classic", cardSets: [], cards, modules: [], firstPlayer: "red", ...extra },
    "test",
  );

/** Replace the pieces on the board, keeping everything else. */
function place(state: GameState, pieces: Array<[string, Seat | null, Piece["role"], string]>): GameState {
  return { ...state, pieces: pieces.map(([id, owner, role, cell]) => ({ id, owner, role, cell })) };
}

function mustApply(state: GameState, seat: Seat, action: Action): GameState {
  const result = applyAction(state, seat, action);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

describe("card data", () => {
  it("has the expected number of cards in each set", () => {
    expect(CARD_SETS.base.cards).toHaveLength(16);
    expect(CARD_SETS["senseis-path"].cards).toHaveLength(16);
    expect(CARD_SETS.promo.cards).toHaveLength(14);
    expect(CARD_SETS.hexitama.cards).toHaveLength(25);
    expect(CARD_SETS["forgotten-moves"].cards).toHaveLength(14);
    expect(CARD_SETS.onikage.cards).toHaveLength(48);
  });

  it("never lists the piece's own square and keeps hex cards within two hexes", () => {
    for (const card of Object.values(ALL_CARDS)) {
      expect(card.moves.length).toBeGreaterThan(0);
      for (const m of card.moves) {
        expect(m.offset[0] === 0 && m.offset[1] === 0).toBe(false);
        if (card.topology === "hex") {
          const [q, r] = m.offset;
          expect(Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r))).toBeLessThanOrEqual(2);
        }
      }
    }
  });

  it("gives every OniKage card a shuriken square and a base-game twin with the same moves where one exists", () => {
    const key = (c: { moves: { offset: number[] }[] }) =>
      c.moves
        .map((m) => m.offset.join(","))
        .sort()
        .join(" ");
    for (const card of CARD_SETS.onikage.cards) {
      expect(card.shuriken).toBeDefined();
      const twin = [
        ...CARD_SETS.base.cards,
        ...CARD_SETS["senseis-path"].cards,
        ...CARD_SETS.promo.cards,
      ].find((c) => c.name === card.name);
      if (twin) expect(key(card)).toBe(key(twin));
    }
  });
});

describe("setup", () => {
  it("places five pieces each, deals two cards each and one waiting card", () => {
    const s = createInitialState(defaultMatchConfig, "seed-1");
    expect(s.pieces).toHaveLength(10);
    expect(s.hands.red).toHaveLength(2);
    expect(s.hands.blue).toHaveLength(2);
    expect(s.spare).not.toBeNull();
    expect(s.deckSize).toBe(11);
    expect(s.status).toEqual({ kind: "playing", toMove: s.firstPlayer });
    expect(s.lastEvents[0]).toEqual({ type: "coin-flip", winner: s.firstPlayer });
  });

  it("flips a fair coin from the seed: same seed, same result; both sides win sometimes", () => {
    expect(createInitialState(defaultMatchConfig, "abc").firstPlayer).toBe(
      createInitialState(defaultMatchConfig, "abc").firstPlayer,
    );
    const winners = new Set(
      Array.from({ length: 40 }, (_, i) => createInitialState(defaultMatchConfig, `s${i}`).firstPlayer),
    );
    expect(winners).toEqual(new Set(["red", "blue"]));
  });

  it("rejects unknown boards, card sets and mismatched cards", () => {
    expect(validateConfig({ ...defaultMatchConfig, board: "moon" })).not.toEqual([]);
    expect(validateConfig({ ...defaultMatchConfig, cardSets: ["hexitama"] })).not.toEqual([]);
    expect(validateConfig({ ...defaultMatchConfig, modules: ["onikage"] })).not.toEqual([]);
    expect(validateConfig({ board: "hexitama", cardSets: ["hexitama"], modules: [] })).toEqual([]);
  });

  it("builds the Hexitama board with columns of 5, 6, 7, 6 and 5", () => {
    const board = hexitamaBoard();
    expect(board.cells).toHaveLength(29);
    const counts = [-2, -1, 0, 1, 2].map((q) => board.cells.filter((c) => c.x === q).length);
    expect(counts).toEqual([5, 6, 7, 6, 5]);
    expect(board.start.red?.master).toBe("0,3");
    expect(board.start.blue?.master).toBe("0,-3");
  });
});

describe("base rules", () => {
  const cards = ["base/tiger", "base/crab", "base/monkey", "base/ox", "base/boar"];

  it("moves by the card, mirrored for Blue, and passes the used card", () => {
    let s = classic(cards);
    const tiger = legalActions(s, "red").filter((a) => a.type === "move" && a.card === "base/tiger");
    expect(tiger).toContainEqual({ type: "move", card: "base/tiger", from: "2,0", to: "2,2" });
    s = mustApply(s, "red", { type: "move", card: "base/tiger", from: "2,0", to: "2,2" });
    expect(s.hands.red).toEqual(["base/crab", "base/boar"]);
    expect(s.spare).toBe("base/tiger");
    expect(s.status).toEqual({ kind: "playing", toMove: "blue" });
    // Blue's Ox moves "forward" down the board: from row 4 to row 3.
    expect(legalActions(s, "blue")).toContainEqual({ type: "move", card: "base/ox", from: "0,4", to: "0,3" });
  });

  it("refuses moves out of turn, onto your own piece, or with a card you do not hold", () => {
    const s = classic(cards);
    expect(applyAction(s, "blue", { type: "move", card: "base/monkey", from: "1,4", to: "0,3" }).ok).toBe(
      false,
    );
    expect(applyAction(s, "red", { type: "move", card: "base/crab", from: "0,0", to: "2,0" }).ok).toBe(false);
    expect(applyAction(s, "red", { type: "move", card: "base/ox", from: "0,0", to: "0,1" }).ok).toBe(false);
    expect(applyAction(s, "red", { type: "fly" } as unknown as Action).ok).toBe(false);
  });

  it("never changes the state it was given", () => {
    const s = classic(cards);
    const before = JSON.stringify(s);
    mustApply(s, "red", { type: "move", card: "base/tiger", from: "2,0", to: "2,2" });
    expect(JSON.stringify(s)).toBe(before);
  });

  it("wins by capturing the Master", () => {
    const s = place(classic(cards), [
      ["red-master", "red", "master", "2,0"],
      ["red-student-1", "red", "student", "2,2"],
      ["blue-master", "blue", "master", "2,4"],
    ]);
    const after = mustApply(s, "red", { type: "move", card: "base/tiger", from: "2,2", to: "2,4" });
    expect(after.status).toEqual({ kind: "finished", winner: "red", reason: "captured-master" });
    expect(after.captured.map((p) => p.id)).toEqual(["blue-master"]);
  });

  it("wins by walking the Master into the other temple", () => {
    const s = place(classic(cards), [
      ["red-master", "red", "master", "2,2"],
      ["blue-master", "blue", "master", "0,4"],
    ]);
    const after = mustApply(s, "red", { type: "move", card: "base/tiger", from: "2,2", to: "2,4" });
    expect(after.status).toEqual({ kind: "finished", winner: "red", reason: "reached-temple" });
  });

  it("passes, still swapping a card, only when no move exists", () => {
    // A one-column board where Monkey and Dragon (all sideways moves) have nowhere to go.
    const board = rectangleBoard(1, 3, "column");
    let s = createInitialState(
      {
        board,
        cardSets: [],
        cards: ["base/monkey", "base/dragon", "base/tiger", "base/ox", "base/boar"],
        modules: [],
        firstPlayer: "red",
      },
      "p",
    );
    expect(legalActions(s, "red")).toEqual([
      { type: "pass", card: "base/monkey" },
      { type: "pass", card: "base/dragon" },
    ]);
    s = mustApply(s, "red", { type: "pass", card: "base/dragon" });
    expect(s.hands.red).toEqual(["base/monkey", "base/boar"]);
    expect(s.spare).toBe("base/dragon");
    expect(s.lastEvents[0]).toEqual({ type: "passed", seat: "red" });
    // Blue has moves, so Blue may not pass.
    expect(applyAction(s, "blue", { type: "pass", card: "base/tiger" }).ok).toBe(false);
  });
});

describe("Forgotten Moves", () => {
  it("applies move-only and capture-only squares", () => {
    const s = place(classic(["forgotten-moves/wolf", "base/crab", "base/monkey", "base/ox", "base/boar"]), [
      ["red-master", "red", "master", "0,0"],
      ["red-student-1", "red", "student", "2,2"],
      ["blue-student-1", "blue", "student", "3,2"],
      ["blue-student-2", "blue", "student", "1,2"],
      ["blue-master", "blue", "master", "4,4"],
    ]);
    const wolf = legalActions(s, "red").filter(
      (a) => a.type === "move" && a.card === "forgotten-moves/wolf" && a.from === "2,2",
    );
    const targets = wolf.map((a) => (a.type === "move" ? a.to : "")).sort();
    // Right column is capture-only (only 3,2 holds an enemy); left column is move-only (1,2 is taken).
    expect(targets).toEqual(["1,1", "1,3", "3,2"]);
  });

  it("moves the Master and Students differently on dual cards", () => {
    const s = place(classic(["forgotten-moves/koala", "base/crab", "base/monkey", "base/ox", "base/boar"]), [
      ["red-master", "red", "master", "2,1"],
      ["red-student-1", "red", "student", "2,3"],
      ["blue-master", "blue", "master", "4,4"],
    ]);
    const koala = legalActions(s, "red").filter(
      (a) => a.type === "move" && a.card === "forgotten-moves/koala",
    );
    const from = (cell: string) =>
      koala
        .filter((a) => a.type === "move" && a.from === cell)
        .map((a) => (a.type === "move" ? a.to : ""))
        .sort();
    expect(from("2,1")).toEqual(["1,2", "3,2"]);
    expect(from("2,3")).toEqual(["0,2", "1,2", "3,2", "4,2"]);
  });
});

describe("Knowledge", () => {
  it("draws a reserve card when a Student is lost and lets that player take it later", () => {
    let s = createInitialState(
      {
        board: "classic",
        cardSets: [],
        cards: ["base/tiger", "base/crab", "base/monkey", "base/ox", "base/boar", "base/frog", "base/eel"],
        modules: ["knowledge"],
        firstPlayer: "red",
      },
      "k",
    );
    s = place(s, [
      ["red-master", "red", "master", "0,0"],
      ["red-student-1", "red", "student", "2,1"],
      ["blue-student-1", "blue", "student", "2,3"],
      ["blue-master", "blue", "master", "4,4"],
    ]);
    s = mustApply(s, "red", { type: "move", card: "base/tiger", from: "2,1", to: "2,3" });
    expect(s.modules.knowledge?.reserve.blue).toEqual(["base/frog"]);
    expect(s.lastEvents).toContainEqual({ type: "reserve-drawn", seat: "blue", card: "base/frog" });
    // Blue may now take the reserve Frog instead of the waiting Tiger; Tiger goes to the reserve.
    s = mustApply(s, "blue", { type: "move", card: "base/ox", from: "4,4", to: "4,3", take: "base/frog" });
    expect(handOf(s, "blue").sort()).toEqual(["base/frog", "base/monkey"]);
    expect(s.modules.knowledge?.reserve.blue).toEqual(["base/tiger"]);
    expect(s.spare).toBe("base/ox");
  });
});

describe("OniKage", () => {
  const config: MatchConfig = {
    board: "classic",
    cardSets: [],
    cards: ["onikage/tiger", "onikage/boar", "onikage/monkey", "onikage/ox", "onikage/crab"],
    modules: ["onikage"],
    firstPlayer: "red",
  };

  it("waits for both secret Ninja choices and hides them from the other side", () => {
    let s = createInitialState(config, "o");
    expect(s.status).toEqual({ kind: "setup", waitingFor: ["red", "blue"] });
    expect(applyAction(s, "red", { type: "move", card: "onikage/tiger", from: "2,0", to: "2,2" }).ok).toBe(
      false,
    );
    s = mustApply(s, "red", { type: "choose-ninja", piece: "red-student-2" });
    expect(applyAction(s, "red", { type: "choose-ninja", piece: "red-student-1" }).ok).toBe(false);
    expect(applyAction(s, "blue", { type: "choose-ninja", piece: "red-student-1" }).ok).toBe(false);
    s = mustApply(s, "blue", { type: "choose-ninja", piece: "blue-student-1" });
    expect(s.status).toEqual({ kind: "playing", toMove: "red" });
    expect(viewFor(s, "blue").modules.onikage?.ninja).toEqual({ red: null, blue: "blue-student-1" });
    expect(viewFor(s, "spectator").modules.onikage?.ninja).toEqual({ red: null, blue: null });
  });

  it("lets only the Ninja use the shuriken square, once, and reveals it", () => {
    let s = createInitialState(config, "o");
    s = mustApply(s, "red", { type: "choose-ninja", piece: "red-student-2" });
    s = mustApply(s, "blue", { type: "choose-ninja", piece: "blue-student-1" });
    // Red holds Tiger (shuriken one forward-left) and Boar (shuriken two forward). Ninja is on 1,0.
    const reveals = legalActions(s, "red").filter((a) => a.type === "move" && a.reveal);
    expect(reveals.map((a) => (a.type === "move" ? `${a.card} ${a.from}>${a.to}` : ""))).toEqual([
      "onikage/tiger 1,0>0,1",
      "onikage/boar 1,0>1,2",
    ]);
    s = mustApply(s, "red", { type: "move", card: "onikage/boar", from: "1,0", to: "1,2", reveal: true });
    expect(s.lastEvents).toContainEqual({ type: "ninja-revealed", seat: "red", piece: "red-student-2" });
    expect(viewFor(s, "blue").modules.onikage?.ninja.red).toBe("red-student-2");
    s = mustApply(s, "blue", legalActions(s, "blue")[0] as Action);
    expect(legalActions(s, "red").some((a) => a.type === "move" && a.reveal)).toBe(false);
  });
});

describe("Draft", () => {
  it("lets the second player pick first and leaves the last card waiting", () => {
    let s = createInitialState(
      { board: "classic", cardSets: ["base"], modules: ["draft"], firstPlayer: "red" },
      "d",
    );
    expect(s.status).toEqual({ kind: "setup", waitingFor: ["blue"] });
    const pool = s.modules.draft?.pool ?? [];
    expect(pool).toHaveLength(5);
    const order: Seat[] = ["blue", "red", "blue", "red"];
    for (const seat of order) {
      expect(
        applyAction(s, seat === "red" ? "blue" : "red", {
          type: "draft-pick",
          card: s.modules.draft?.pool[0] as string,
        }).ok,
      ).toBe(false);
      s = mustApply(s, seat, { type: "draft-pick", card: s.modules.draft?.pool[0] as string });
    }
    expect(s.hands.blue).toEqual([pool[0], pool[2]]);
    expect(s.hands.red).toEqual([pool[1], pool[3]]);
    expect(s.spare).toBe(pool[4]);
    expect(s.status).toEqual({ kind: "playing", toMove: "red" });
  });
});

describe("Wind Spirit", () => {
  const config: MatchConfig = {
    board: "classic",
    cardSets: [],
    cards: ["base/tiger", "forgotten-moves/whale", "base/monkey", "base/ox", "base/boar"],
    modules: ["wind-spirit"],
    firstPlayer: "red",
  };

  it("starts in the center, blocks pieces and can be moved with a normal card", () => {
    const s = createInitialState(config, "w");
    expect(s.pieces.find((p) => p.role === "spirit")?.cell).toBe("2,2");
    const actions = legalActions(s, "red");
    expect(actions).not.toContainEqual({ type: "move", card: "base/tiger", from: "2,0", to: "2,2" });
    expect(actions).toContainEqual({ type: "move", card: "base/tiger", from: "2,2", to: "2,1" });
  });

  it("never lands on a Master and swaps places with a Student", () => {
    const s = createInitialState(config, "w");
    // Tiger moves the Spirit forward 2 onto Blue's Master square: not allowed. Back 1 is empty.
    const spiritMoves = legalActions(s, "red").filter(
      (a) => a.type === "move" && a.from === "2,2" && a.card === "base/tiger",
    );
    expect(spiritMoves.map((a) => (a.type === "move" ? a.to : ""))).toEqual(["2,1"]);
    const placed = place(s, [
      ["red-master", "red", "master", "0,0"],
      ["blue-student-1", "blue", "student", "2,4"],
      ["blue-master", "blue", "master", "4,4"],
      ["spirit", null, "spirit", "2,2"],
    ]);
    const after = mustApply(placed, "red", { type: "move", card: "base/tiger", from: "2,2", to: "2,4" });
    expect(after.pieces.find((p) => p.id === "spirit")?.cell).toBe("2,4");
    expect(after.pieces.find((p) => p.id === "blue-student-1")?.cell).toBe("2,2");
    expect(after.captured).toEqual([]);
  });

  it("moves your piece and then the Spirit with a Wind Spirit card", () => {
    const s = createInitialState(config, "w");
    const whale = legalActions(s, "red").filter(
      (a) => a.type === "move" && a.card === "forgotten-moves/whale",
    );
    expect(whale.every((a) => a.type === "move" && a.spiritTo !== undefined)).toBe(true);
    const pick = whale.find(
      (a) => a.type === "move" && a.from === "0,0" && a.to === "0,1" && a.spiritTo === "1,3",
    ) as Action;
    expect(pick).toBeDefined();
    const after = mustApply(s, "red", pick);
    expect(after.pieces.find((p) => p.id === "spirit")?.cell).toBe("1,3");
    expect(after.pieces.find((p) => p.id === "red-student-1")?.cell).toBe("0,1");
  });
});

describe("views", () => {
  it("hides the deck, the generator and undealt card definitions", () => {
    const s = createInitialState(defaultMatchConfig, "v");
    const v = viewFor(s, "red");
    expect(v.deck).toEqual([]);
    expect(v.deckSize).toBe(11);
    expect(v.random).toBe(0);
    expect(Object.keys(v.cards).sort()).toEqual([...handOf(s, "red"), ...handOf(s, "blue"), s.spare].sort());
    // A view still answers legal moves for the browser.
    expect(legalActions(v, s.firstPlayer)).toEqual(legalActions(s, s.firstPlayer));
  });
});
