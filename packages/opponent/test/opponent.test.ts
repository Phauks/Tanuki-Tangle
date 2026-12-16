import { describe, expect, it } from "vite-plus/test";
import {
  applyAction,
  createInitialState,
  legalActions,
  otherSeat,
  rectangleBoard,
  viewFor,
} from "@game/rules";
import type { Action, GameState, MatchConfig, Piece, Seat } from "@game/rules";
import { LEVELS, LEVEL_ORDER, WIN, chooseAction, evaluate } from "../src";
import type { Level, LevelId } from "../src";

const CONFIGS: Record<string, MatchConfig> = {
  classic: { board: "classic", cardSets: ["base"], modules: [] },
  "every square card": {
    board: "classic",
    cardSets: ["base", "senseis-path", "promo", "forgotten-moves"],
    modules: [],
  },
  hexitama: { board: "hexitama", cardSets: ["hexitama"], modules: [] },
  knowledge: { board: "classic", cardSets: ["base", "senseis-path"], modules: ["knowledge"] },
  onikage: { board: "classic", cardSets: ["onikage"], modules: ["onikage", "knowledge"] },
  "draft and wind": {
    board: "classic",
    cardSets: ["base", "forgotten-moves"],
    modules: ["draft", "wind-spirit"],
  },
  "hex wind": { board: "hexitama", cardSets: ["hexitama"], modules: ["wind-spirit", "draft"] },
  "terrain rules": {
    board: {
      ...rectangleBoard(5, 5, "terrain-test"),
      cells: rectangleBoard(5, 5).cells.map((c) => ({
        ...c,
        terrain: ["1,2", "3,2"].includes(c.id)
          ? "stone"
          : c.id === "2,2"
            ? "water"
            : c.y === 1
              ? "sand"
              : c.y === 3
                ? "wood"
                : "grass",
      })),
    },
    cardSets: ["base"],
    modules: ["terrain"],
  },
  "7 by 7": { board: rectangleBoard(7, 7), cardSets: ["base", "senseis-path"], modules: ["knowledge"] },
};

/** A level with its randomness switched off, to test what it sees. */
const sharp = (id: LevelId): Level => ({ ...LEVELS[id], slipChance: 0, temperature: 0 });

function classic(cards: string[]): GameState {
  return createInitialState({ board: "classic", cardSets: [], cards, modules: [], firstPlayer: "red" }, "t");
}

function place(state: GameState, pieces: Array<[string, Seat, Piece["role"], string]>): GameState {
  return { ...state, pieces: pieces.map(([id, owner, role, cell]) => ({ id, owner, role, cell })) };
}

function mustApply(state: GameState, seat: Seat, action: Action): GameState {
  const result = applyAction(state, seat, action);
  if (!result.ok) throw new Error(`${result.reason} ${JSON.stringify(action)}`);
  return result.state;
}

/** Plays one game between two levels, each seeing only its own view. Returns the winner, or null at the move cap. */
function playGame(
  config: MatchConfig,
  seed: string,
  levels: Partial<Record<Seat, Level>>,
  timeScale: number,
  maxTurns = 160,
): Seat | null {
  let state = createInitialState(config, seed);
  let roll = 1;
  for (let turn = 0; turn < maxTurns; turn++) {
    const status = state.status;
    if (status.kind === "finished") return status.winner;
    const seat: Seat = status.kind === "setup" ? (status.waitingFor[0] as Seat) : status.toMove;
    const choice = chooseAction(viewFor(state, seat), seat, {
      level: levels[seat] as Level,
      seed: roll++,
      timeScale,
    });
    expect(choice.action).not.toBeNull();
    state = mustApply(state, seat, choice.action as Action);
  }
  return state.status.kind === "finished" ? state.status.winner : null;
}

describe("tactics", () => {
  // Red: Tiger and Dragon. Blue: Frog and Rabbit. Waiting: Crab.
  const cards = ["base/tiger", "base/dragon", "base/frog", "base/rabbit", "base/crab"];

  it("takes a win on the spot at every level that does not slip", () => {
    const state = place(classic(cards), [
      ["red-master", "red", "master", "0,0"],
      ["red-student-1", "red", "student", "2,2"],
      ["blue-master", "blue", "master", "2,4"],
      ["blue-student-1", "blue", "student", "4,4"],
    ]);
    for (const id of LEVEL_ORDER) {
      const choice = chooseAction(state, "red", { level: sharp(id), seed: 1, timeScale: 0.2 });
      const after = mustApply(state, "red", choice.action as Action);
      expect(after.status, id).toMatchObject({ kind: "finished", winner: "red" });
    }
  });

  it("gets its Master out of danger from the second level up", () => {
    // Blue's Tiger reaches two squares forward: the Student on 2,3 threatens the Red Master on 2,1.
    const state = place(classic(["base/frog", "base/rabbit", "base/tiger", "base/ox", "base/crab"]), [
      ["red-master", "red", "master", "2,1"],
      ["red-student-1", "red", "student", "0,0"],
      ["red-student-2", "red", "student", "4,0"],
      ["blue-master", "blue", "master", "4,4"],
      ["blue-student-1", "blue", "student", "2,3"],
      ["blue-student-2", "blue", "student", "0,4"],
    ]);
    expect(evaluate(state, "blue").winsNow).toBe(true);
    for (const id of LEVEL_ORDER.slice(1)) {
      for (let seed = 1; seed <= 3; seed++) {
        const choice = chooseAction(state, "red", {
          level: { ...LEVELS[id], slipChance: 0 },
          seed,
          timeScale: 0.2,
        });
        const after = mustApply(state, "red", choice.action as Action);
        const blueWins = legalActions(after, "blue").some(
          (a) => mustApply(after, "blue", a).status.kind === "finished",
        );
        expect(blueWins, `${id} seed ${seed}`).toBe(false);
      }
    }
  });

  it("follows the Terrain rules: no capturing a Master in wood with a Student", () => {
    const base = createInitialState(
      { board: "classic", cardSets: [], cards, modules: ["terrain"], firstPlayer: "red" },
      "t",
    );
    const board = {
      ...base.board,
      cells: base.board.cells.map((c) => (c.id === "2,3" ? { ...c, terrain: "wood" as const } : c)),
    };
    const state = place({ ...base, board }, [
      ["red-master", "red", "master", "0,0"],
      ["red-student-1", "red", "student", "2,1"],
      ["blue-master", "blue", "master", "2,3"],
      ["blue-student-1", "blue", "student", "4,4"],
    ]);
    // Without the rule the Tiger's two steps would capture the Blue Master.
    expect(evaluate(state, "red").winsNow).toBe(false);
    const choice = chooseAction(state, "red", { level: sharp("medium"), seed: 1, timeScale: 0.2 });
    expect(mustApply(state, "red", choice.action as Action).status.kind).toBe("playing");
  });

  it("finds a forced win a few moves ahead and plays it out", () => {
    // A lone Blue Master cannot stop the Red Master and Student for long.
    let state = place(classic(cards), [
      ["red-master", "red", "master", "2,1"],
      ["red-student-1", "red", "student", "0,2"],
      ["blue-master", "blue", "master", "4,4"],
    ]);
    const first = chooseAction(state, "red", { level: sharp("hard"), seed: 1, timeScale: 0.3 });
    expect(first.score).toBeGreaterThan(WIN - 1000);
    for (let ply = 0; ply < 8 && state.status.kind === "playing"; ply++) {
      const seat = state.status.toMove;
      const choice = chooseAction(state, seat, { level: sharp("hard"), seed: ply, timeScale: 0.3 });
      state = mustApply(state, seat, choice.action as Action);
    }
    expect(state.status).toMatchObject({ kind: "finished", winner: "red" });
  });
});

describe("every variant", () => {
  for (const [name, config] of Object.entries(CONFIGS)) {
    it(`plays legal games of ${name} from a player's view`, () => {
      playGame(config, `${name}-a`, { red: LEVELS.beginner, blue: LEVELS.easy }, 0.05);
      playGame(config, `${name}-b`, { red: LEVELS.medium, blue: LEVELS.hard }, 0.02, 60);
    });
  }
});

describe("strength", () => {
  it("the hard level beats the beginner level", () => {
    let hardWins = 0;
    for (let game = 0; game < 4; game++) {
      const hardSeat: Seat = game % 2 === 0 ? "red" : "blue";
      const levels = { [hardSeat]: LEVELS.hard, [otherSeat(hardSeat)]: LEVELS.beginner } as Partial<
        Record<Seat, Level>
      >;
      if (playGame(CONFIGS.classic as MatchConfig, `strength-${game}`, levels, 0.03) === hardSeat) hardWins++;
    }
    expect(hardWins).toBeGreaterThanOrEqual(3);
  });

  it("keeps to its thinking time", () => {
    const state = createInitialState({ board: "hexitama", cardSets: ["hexitama"], modules: [] }, "clock");
    const seat = state.status.kind === "playing" ? state.status.toMove : "red";
    const started = performance.now();
    const choice = chooseAction(viewFor(state, seat), seat, { level: "expert", seed: 3, timeScale: 0.05 });
    const took = performance.now() - started;
    expect(choice.action).not.toBeNull();
    // Expert thinks 4 seconds; scaled by 0.05 that is 200 ms, plus the move it was in the middle of.
    expect(took).toBeLessThan(800);
  });

  it("is repeatable for a given seed when not cut short by the clock", () => {
    const state = createInitialState(CONFIGS.classic as MatchConfig, "same");
    const seat = state.status.kind === "playing" ? state.status.toMove : "red";
    const a = chooseAction(state, seat, { level: { ...LEVELS.easy, thinkMs: 60_000 }, seed: 9 });
    const b = chooseAction(state, seat, { level: { ...LEVELS.easy, thinkMs: 60_000 }, seed: 9 });
    expect(a.action).toEqual(b.action);
  });
});

describe("three and four players", () => {
  it("picks a legal move in a four player game", () => {
    let state = createInitialState({ board: "four-sided", cardSets: ["base"], modules: [] }, "four-players");
    for (let ply = 0; ply < 12 && state.status.kind === "playing"; ply++) {
      const seat = state.status.toMove;
      const choice = chooseAction(viewFor(state, seat), seat, {
        level: "medium",
        seed: ply,
        timeScale: 0.05,
      });
      expect(choice.action).not.toBeNull();
      state = mustApply(state, seat, choice.action as Action);
    }
  });
});
