import { describe, expect, it } from "vite-plus/test";
import {
  activeSeats,
  applyAction,
  boardIndex,
  chooseBotAction,
  createInitialState,
  fourSidedBoard,
  handOf,
  legalActions,
  nextSeat,
  rotateOffset,
  stepFrom,
  threeSidedHexBoard,
  turnsUntil,
  validateBoard,
  validateConfig,
  viewFor,
  winnersOf,
} from "../src";
import type { Action, CardDefinition, GameState, MatchConfig, Piece, Seat } from "../src";

/** Nine plain cards that step one square any way, so every seat can always move. */
const KINGS: CardDefinition[] = Array.from({ length: 9 }, (_, i) => ({
  id: `custom/king-${i + 1}`,
  name: `King ${i + 1}`,
  set: "custom",
  topology: "square",
  moves: [
    [-1, 1],
    [0, 1],
    [1, 1],
    [-1, 0],
    [1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
  ].map(([x, y]) => ({ offset: [x, y] as [number, number] })),
}));

const four = (extra: Partial<MatchConfig> = {}): GameState =>
  createInitialState(
    {
      board: "four-sided",
      cardSets: [],
      cards: KINGS.map((c) => c.id),
      customCards: KINGS,
      modules: [],
      firstPlayer: "red",
      ...extra,
    },
    "four",
  );

function place(state: GameState, pieces: Array<[string, Seat | null, Piece["role"], string]>): GameState {
  return { ...state, pieces: pieces.map(([id, owner, role, cell]) => ({ id, owner, role, cell })) };
}

function mustApply(state: GameState, seat: Seat, action: Action): GameState {
  const result = applyAction(state, seat, action);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

/** Plays the first card in hand from one cell to another. */
function move(state: GameState, from: string, to: string): GameState {
  if (state.status.kind !== "playing") throw new Error("not playing");
  const seat = state.status.toMove;
  return mustApply(state, seat, { type: "move", card: handOf(state, seat)[0] as string, from, to });
}

describe("boards for more players", () => {
  it("builds a four sided board with a side for each seat", () => {
    const board = fourSidedBoard();
    expect(validateBoard(board)).toBeNull();
    expect(board.cells).toHaveLength(45);
    expect(board.seats).toEqual(["red", "green", "blue", "gold"]);
    expect(board.start.red?.master).toBe("3,0");
    expect(board.start.green?.master).toBe("0,3");
    expect(board.start.blue?.master).toBe("3,6");
    expect(board.start.gold?.master).toBe("6,3");
  });

  it("builds a three sided hex board with no shared start cells", () => {
    const board = threeSidedHexBoard();
    expect(validateBoard(board)).toBeNull();
    expect(board.cells).toHaveLength(37);
    const starts = (["red", "green", "blue"] as const).flatMap((s) => [
      board.start[s]?.master,
      ...(board.start[s]?.students ?? []),
    ]);
    expect(new Set(starts).size).toBe(15);
  });

  it("reads a card turned the way each seat faces, so forward always leads to the middle", () => {
    for (const board of [fourSidedBoard(), threeSidedHexBoard()]) {
      const index = boardIndex(board);
      const forward: [number, number] = board.topology === "hex" ? [0, -1] : [0, 1];
      const center = index.get(board.center);
      for (const seat of board.seats ?? []) {
        const master = board.start[seat]?.master as string;
        const to = stepFrom(board, master, forward, seat, index);
        const dist = (id: string) => {
          const c = index.get(id);
          const dx = (c?.x ?? 0) - (center?.x ?? 0);
          const dy = (c?.y ?? 0) - (center?.y ?? 0);
          return board.topology === "hex"
            ? (Math.abs(dx) + Math.abs(dy) + Math.abs(dx + dy)) / 2
            : Math.abs(dx) + Math.abs(dy);
        };
        expect(to, `${board.id} ${seat}`).not.toBeNull();
        expect(dist(to as string)).toBe(dist(master) - 1);
      }
    }
  });

  it("turns offsets a full circle back to where they started", () => {
    expect(rotateOffset("square", [1, 2], 4)).toEqual([1, 2]);
    expect(rotateOffset("square", [1, 2], 2)).toEqual([-1, -2]);
    expect(rotateOffset("hex", [1, -2], 6)).toEqual([1, -2]);
    expect(rotateOffset("hex", [1, -2], 3)).toEqual([-1, 2]);
  });

  it("refuses boards that put a seat where it has no place", () => {
    const board = fourSidedBoard();
    expect(validateBoard({ ...board, seats: ["red"] })).toMatch(/from 2 to 4 seats/);
    expect(validateBoard({ ...board, seats: ["red", "green", "blue"] })).toMatch(/gold/);
    expect(validateBoard({ ...board, facing: { ...board.facing, red: 4 } })).toMatch(/Facing for red/);
  });
});

describe("setting up three and four players", () => {
  it("deals two cards to each player and one waiting card", () => {
    const s = four();
    expect(s.seats).toEqual(["red", "green", "blue", "gold"]);
    for (const seat of ["red", "green", "blue", "gold"] as const) expect(handOf(s, seat)).toHaveLength(2);
    expect(s.spare).not.toBeNull();
    expect(s.pieces).toHaveLength(20);
  });

  it("plays three on a four sided board when fewer seats are picked", () => {
    const s = four({ seats: ["gold", "red", "green"] });
    expect(s.seats).toEqual(["red", "green", "gold"]);
    expect(s.pieces.some((p) => p.owner === "blue")).toBe(false);
    expect(handOf(s, "blue")).toEqual([]);
  });

  it("rolls for the first player among every seat", () => {
    const firsts = new Set<Seat>();
    for (let i = 0; i < 60; i++) {
      const s = createInitialState(
        { board: "four-sided", cardSets: ["custom"], customCards: KINGS, modules: [] },
        `roll-${i}`,
      );
      firsts.add(s.firstPlayer);
    }
    expect([...firsts].sort()).toEqual(["blue", "gold", "green", "red"]);
  });

  it("checks seats, teams, the ending and the number of cards", () => {
    const base = { board: "four-sided", cardSets: ["custom" as const], customCards: KINGS, modules: [] };
    expect(validateConfig(base)).toEqual([]);
    expect(validateConfig({ ...base, seats: ["red"] })[0]).toMatch(/at least 2 players/);
    expect(validateConfig({ ...base, seats: ["red", "red", "blue"] })[0]).toMatch(/twice/);
    expect(
      validateConfig({ board: "classic", cardSets: ["base"], modules: [], seats: ["red", "green"] })[0],
    ).toMatch(/no seat "green"/);
    expect(validateConfig({ ...base, firstPlayer: "gold", seats: ["red", "blue"] })[0]).toMatch(
      /first player/,
    );
    expect(
      validateConfig({
        ...base,
        teams: [
          ["red", "blue"],
          ["blue", "gold"],
        ],
      })[0],
    ).toMatch(/two teams/);
    expect(validateConfig({ ...base, teams: [["red", "blue", "green", "gold"]] })[0]).toMatch(/two sides/);
    expect(validateConfig({ ...base, ending: "sudden" as never })[0]).toMatch(/Unknown ending/);
    expect(validateConfig({ ...base, cardSets: [], cards: KINGS.slice(0, 5).map((c) => c.id) })[0]).toMatch(
      /At least 9 cards/,
    );
  });

  it("drafts with three players backwards from the last to move, twice", () => {
    const s = createInitialState(
      {
        board: "four-sided",
        seats: ["red", "green", "blue"],
        cardSets: ["custom"],
        customCards: KINGS,
        modules: ["draft"],
        firstPlayer: "green",
      },
      "draft",
    );
    expect(s.modules.draft?.pool).toHaveLength(7);
    expect(s.modules.draft?.order).toEqual(["red", "blue", "green", "red", "blue", "green"]);
    let state = s;
    while (state.status.kind === "setup") {
      const seat = state.status.waitingFor[0] as Seat;
      state = mustApply(state, seat, legalActions(state, seat)[0] as Action);
    }
    expect(state.status).toEqual({ kind: "playing", toMove: "green" });
    for (const seat of ["red", "green", "blue"] as const) expect(handOf(state, seat)).toHaveLength(2);
    expect(state.spare).not.toBeNull();
  });
});

describe("turns with more players", () => {
  it("goes clockwise and hands each used card to the next player", () => {
    let s = four();
    const used = handOf(s, "red")[0];
    s = move(s, "3,0", "3,1");
    expect(s.status).toEqual({ kind: "playing", toMove: "green" });
    expect(s.spare).toBe(used);
    const greenUsed = handOf(s, "green")[0];
    s = move(s, "0,3", "1,3");
    expect(handOf(s, "green")).toContain(used);
    expect(s.spare).toBe(greenUsed);
    s = move(s, "3,6", "3,5");
    expect(s.status).toEqual({ kind: "playing", toMove: "gold" });
    s = move(s, "6,3", "5,3");
    expect(s.status).toEqual({ kind: "playing", toMove: "red" });
  });

  it("lets everyone see every hand but keeps the deck hidden", () => {
    const s = four({ cards: undefined, cardSets: ["custom"] });
    const v = viewFor(s, "green");
    expect(v.deck).toEqual([]);
    for (const seat of ["red", "green", "blue", "gold"] as const)
      for (const id of handOf(v, seat)) expect(v.cards[id]).toBeDefined();
  });
});

describe("going out and winning", () => {
  // Red's Master next to Green's; everyone else's Master far away.
  const near = (extra: Partial<MatchConfig> = {}): GameState =>
    place(four(extra), [
      ["red-master", "red", "master", "1,1"],
      ["red-student-1", "red", "student", "4,0"],
      ["green-master", "green", "master", "1,2"],
      ["green-student-1", "green", "student", "0,5"],
      ["blue-master", "blue", "master", "3,6"],
      ["gold-master", "gold", "master", "6,3"],
    ]);

  it("puts a player out when its Master is captured, and the rest play on", () => {
    const s = move(near(), "1,1", "1,2");
    expect(s.out).toEqual(["green"]);
    expect(s.pieces.some((p) => p.owner === "green")).toBe(false);
    expect(handOf(s, "green")).toEqual([]);
    expect(s.status).toEqual({ kind: "playing", toMove: "blue" });
    expect(s.lastEvents).toContainEqual({
      type: "seat-out",
      seat: "green",
      reason: "captured-master",
      by: "red",
      pieces: ["green-student-1"],
    });
    expect(activeSeats(s)).toEqual(["red", "blue", "gold"]);
    expect(nextSeat(s, "gold")).toBe("red");
    expect(legalActions(s, "green")).toEqual([]);
    const late = applyAction(s, "green", { type: "resign" });
    expect(late.ok).toBe(false);
  });

  it("puts a player out when a Master reaches its temple", () => {
    const s = place(four(), [
      ["red-master", "red", "master", "1,2"],
      ["green-master", "green", "master", "2,4"],
      ["blue-master", "blue", "master", "3,6"],
      ["gold-master", "gold", "master", "6,3"],
    ]);
    const after = move(s, "1,2", "0,3");
    expect(after.out).toEqual(["green"]);
    expect(after.lastEvents.find((e) => e.type === "seat-out")).toMatchObject({ reason: "reached-temple" });
  });

  it("ends when one player is left", () => {
    let s = place(four({ seats: ["red", "green", "blue"] }), [
      ["red-master", "red", "master", "1,1"],
      ["green-master", "green", "master", "1,2"],
      ["blue-master", "blue", "master", "3,5"],
    ]);
    s = move(s, "1,1", "1,2"); // Green is out.
    s = move(s, "3,5", "3,4"); // Blue
    s = move(s, "1,2", "2,3"); // Red
    s = move(s, "3,4", "3,3"); // Blue
    s = move(s, "2,3", "3,3"); // Red captures Blue's Master.
    expect(s.status).toEqual({
      kind: "finished",
      winner: "red",
      reason: "captured-master",
      winners: ["red"],
    });
    expect(winnersOf(s.status)).toEqual(["red"]);
  });

  it("ends at the first capture when the game is set to first-win", () => {
    const s = move(near({ ending: "first-win" }), "1,1", "1,2");
    expect(s.status).toEqual({
      kind: "finished",
      winner: "red",
      reason: "captured-master",
      winners: ["red"],
    });
    expect(s.out).toBeUndefined();
  });

  it("puts a player out when it resigns, passing the turn on", () => {
    const s = four();
    const r = applyAction(s, "red", { type: "resign" });
    expect(r.ok && r.state.out).toEqual(["red"]);
    expect(r.ok && r.state.status).toEqual({ kind: "playing", toMove: "green" });
    const g = applyAction(s, "blue", { type: "resign" });
    expect(g.ok && g.state.status).toEqual({ kind: "playing", toMove: "red" });
  });

  it("gives the game to the last player when the second to last resigns", () => {
    let s = four({ seats: ["red", "green", "blue"] });
    s = mustApply(s, "green", { type: "resign" });
    s = mustApply(s, "blue", { type: "resign" });
    expect(s.status).toEqual({ kind: "finished", winner: "red", reason: "resigned", winners: ["red"] });
  });
});

describe("teams", () => {
  const teams: Seat[][] = [
    ["red", "blue"],
    ["green", "gold"],
  ];

  it("never lets partners capture each other", () => {
    const s = place(four({ teams }), [
      ["red-master", "red", "master", "3,3"],
      ["blue-student-1", "blue", "student", "3,4"],
      ["blue-master", "blue", "master", "3,6"],
      ["green-master", "green", "master", "0,3"],
      ["gold-master", "gold", "master", "6,3"],
    ]);
    const targets = legalActions(s, "red").map((a) => (a.type === "move" ? a.to : ""));
    expect(targets).not.toContain("3,4");
  });

  it("wins together when the other team is out", () => {
    let s = place(four({ teams }), [
      ["red-master", "red", "master", "1,1"],
      ["green-master", "green", "master", "1,2"],
      ["blue-master", "blue", "master", "5,4"],
      ["gold-master", "gold", "master", "5,5"],
    ]);
    s = move(s, "1,1", "1,2"); // Red takes Green.
    expect(s.status).toEqual({ kind: "playing", toMove: "blue" });
    s = move(s, "5,4", "5,5"); // Blue takes Gold: the other team is gone.
    expect(s.status).toEqual({
      kind: "finished",
      winner: "blue",
      reason: "captured-master",
      winners: ["red", "blue"],
    });
  });

  it("does not count a partner's temple", () => {
    const s = place(four({ teams }), [
      ["red-master", "red", "master", "3,5"],
      ["blue-master", "blue", "master", "1,5"],
      ["green-master", "green", "master", "0,3"],
      ["gold-master", "gold", "master", "6,3"],
    ]);
    const after = move(s, "3,5", "3,6");
    expect(after.status).toEqual({ kind: "playing", toMove: "green" });
    expect(after.out).toBeUndefined();
  });
});

describe("rule modules with more players", () => {
  it("holds a mire piece through its owner's next turn, counted around the table", () => {
    const s = four({ seats: ["red", "green", "blue"] });
    expect(turnsUntil(s, "red", "red")).toBe(3);
    expect(turnsUntil(s, "red", "green")).toBe(1);
    expect(turnsUntil(s, "red", "blue")).toBe(2);
  });

  it("plays random games of three and four players with every module to the end", () => {
    const configs: MatchConfig[] = [
      { board: "four-sided", cardSets: ["base", "senseis-path"], modules: ["knowledge", "hill"] },
      { board: "four-sided", cardSets: ["base"], modules: ["draft"], seats: ["red", "green", "gold"] },
      {
        board: "four-sided",
        cardSets: ["onikage"],
        modules: ["onikage", "terrain"],
        teams: [
          ["red", "blue"],
          ["green", "gold"],
        ],
      },
      {
        board: "four-sided",
        cardSets: ["base", "forgotten-moves"],
        modules: ["wind-spirit"],
        ending: "first-win",
      },
      { board: "three-sided-hex", cardSets: ["hexitama"], modules: [] },
      { board: "three-sided-hex", cardSets: ["hexitama"], modules: ["knowledge", "draft"] },
    ];
    let finished = 0;
    for (const [ci, config] of configs.entries()) {
      expect(validateConfig(config)).toEqual([]);
      for (let g = 0; g < 6; g++) {
        let s = createInitialState(config, `multi-${ci}-${g}`);
        let roll = ci * 31 + g;
        for (let turn = 0; turn < 300 && s.status.kind !== "finished"; turn++) {
          const seat = s.status.kind === "setup" ? (s.status.waitingFor[0] as Seat) : s.status.toMove;
          roll = (roll * 1103515245 + 12345) % 2147483648;
          const action = turn % 3 === 0 ? chooseBotAction(s, seat, roll / 2147483648) : null;
          const options = legalActions(s, seat);
          s = mustApply(s, seat, action ?? (options[roll % options.length] as Action));
          // Every player still in has two cards, and one waits beside the board.
          if (s.status.kind === "playing") {
            for (const p of activeSeats(s)) expect(handOf(s, p)).toHaveLength(2);
            expect(s.spare).not.toBeNull();
            for (const p of s.out ?? []) expect(s.pieces.some((piece) => piece.owner === p)).toBe(false);
          }
          for (const viewer of [...(s.seats ?? []), "spectator" as const]) viewFor(s, viewer);
        }
        if (s.status.kind === "finished") finished++;
      }
    }
    expect(finished).toBeGreaterThan(0);
  }, 60000);
});
