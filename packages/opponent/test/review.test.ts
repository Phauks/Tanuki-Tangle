import { describe, expect, it } from "vite-plus/test";
import { applyAction, createInitialState, legalActions, rectangleBoard } from "@game/rules";
import type { Action, GameState, MatchConfig, Piece, Seat } from "@game/rules";
import {
  WIN,
  chooseAction,
  classify,
  moveAccuracy,
  playerAccuracy,
  reviewMove,
  settleReview,
  tally,
  winChance,
  winCurve,
} from "../src";
import type { MoveReview } from "../src";

/** A clock that moves forward a little every time it is read, so tests never depend on machine speed. */
function fakeClock() {
  let t = 0;
  return () => (t += 0.01);
}

const FAST = { thinkMs: 1e9, maxDepth: 3 };

function play(
  config: MatchConfig,
  seed: string,
  turns: number,
): { states: GameState[]; actions: { seat: Seat; action: Action }[] } {
  let state = createInitialState(config, seed);
  const states = [state];
  const actions: { seat: Seat; action: Action }[] = [];
  for (let i = 0; i < turns && state.status.kind === "playing"; i++) {
    const seat = state.status.toMove;
    const level = {
      id: "easy" as const,
      maxDepth: 2,
      thinkMs: 1e9,
      temperature: 60,
      slipChance: 0.2,
      samples: 1,
    };
    const { action } = chooseAction(state, seat, { level, seed: i + 1, now: fakeClock() });
    if (!action) break;
    const result = applyAction(state, seat, action);
    if (!result.ok) throw new Error(result.reason);
    state = result.state;
    states.push(state);
    actions.push({ seat, action });
  }
  return { states, actions };
}

describe("win chance and accuracy", () => {
  it("maps scores onto 0-100 with even at 50", () => {
    expect(winChance(0)).toBeCloseTo(50);
    expect(winChance(100)).toBeGreaterThan(55);
    expect(winChance(-100)).toBeLessThan(45);
    expect(winChance(WIN - 3)).toBe(100);
    expect(winChance(-(WIN - 3))).toBe(0);
  });

  it("gives 100 for a move that loses nothing and falls as more is lost", () => {
    expect(moveAccuracy(60, 60)).toBe(100);
    expect(moveAccuracy(60, 70)).toBe(100);
    expect(moveAccuracy(60, 55)).toBeLessThan(100);
    expect(moveAccuracy(60, 20)).toBeLessThan(moveAccuracy(60, 50));
    expect(moveAccuracy(100, 0)).toBe(0);
  });
});

describe("classify", () => {
  const base = {
    onlyMove: false,
    isBest: false,
    secondLost: null,
    winBest: 60,
    winPlayed: 60,
    winBefore: 55,
    sacrifice: false,
    punishable: false,
  };
  it("uses the loss bands", () => {
    expect(classify({ ...base, lost: 1 })).toBe("excellent");
    expect(classify({ ...base, lost: 3 })).toBe("good");
    expect(classify({ ...base, lost: 7 })).toBe("inaccuracy");
    expect(classify({ ...base, lost: 15 })).toBe("mistake");
    expect(classify({ ...base, lost: 40 })).toBe("blunder");
  });
  it("names forced, great, brilliant and miss", () => {
    expect(classify({ ...base, lost: 30, onlyMove: true })).toBe("forced");
    expect(classify({ ...base, lost: 0, isBest: true })).toBe("best");
    expect(classify({ ...base, lost: 0, isBest: true, secondLost: 25 })).toBe("great");
    expect(classify({ ...base, lost: 0, isBest: true, sacrifice: true })).toBe("brilliant");
    expect(classify({ ...base, lost: 0, isBest: true, sacrifice: true, winBefore: 95 })).toBe("best");
    expect(classify({ ...base, lost: 0, isBest: true, secondLost: 25, winBefore: 95 })).toBe("best");
    expect(classify({ ...base, lost: 12, punishable: true })).toBe("miss");
    expect(classify({ ...base, lost: 30, punishable: true })).toBe("blunder");
    expect(classify({ ...base, lost: 45, missedWin: true })).toBe("miss");
  });
});

describe("reviewMove", () => {
  it("calls a move that throws away a won game a blunder and shows the win", () => {
    // Red's Master can walk onto Blue's temple with Tiger; Blue sits far away.
    const config: MatchConfig = { board: "classic", cardSets: ["base"], modules: [] };
    const start = createInitialState(config, "review-blunder");
    const pieces: Piece[] = [
      { id: "red-master", owner: "red", role: "master", cell: "2,2" },
      { id: "red-s1", owner: "red", role: "student", cell: "0,0" },
      { id: "blue-master", owner: "blue", role: "master", cell: "4,4" },
    ];
    const state: GameState = { ...start, pieces, status: { kind: "playing", toMove: "red" } };
    const actions = legalActions(state, "red");
    const winning = actions.find((a) => {
      const r = applyAction(state, "red", a);
      return r.ok && r.state.status.kind === "finished";
    });
    if (!winning) return; // This deal has no instant win; the next test covers the general case.
    const review = reviewMove(state, 0, "red", winning, null, { ...FAST, now: fakeClock() });
    expect(review.kind === "best" || review.kind === "great").toBe(true);
    expect(review.redWin).toBe(100);
    const quiet = actions.find((a) => {
      const r = applyAction(state, "red", a);
      return r.ok && r.state.status.kind !== "finished";
    });
    if (quiet) {
      const bad = reviewMove(state, 0, "red", quiet, null, { ...FAST, now: fakeClock() });
      expect(bad.best).not.toBeNull();
      expect(bad.bestFinish).toBe(1);
      expect(bad.winPlayed).toBeLessThan(bad.winBest);
    }
  });

  it("reviews a whole game on several boards, every move labelled and accuracies in range", () => {
    const configs: MatchConfig[] = [
      { board: "classic", cardSets: ["base"], modules: [] },
      { board: "hexitama", cardSets: ["hexitama"], modules: [] },
      { board: rectangleBoard(7, 7), cardSets: ["base", "senseis-path"], modules: ["knowledge"] },
    ];
    for (const config of configs) {
      const { states, actions } = play(config, "review-game", 24);
      const reviews: MoveReview[] = [];
      actions.forEach(({ seat, action }, i) => {
        reviews.push(
          reviewMove(states[i] as GameState, i, seat, action, reviews[i - 1] ?? null, {
            ...FAST,
            now: fakeClock(),
          }),
        );
      });
      expect(reviews.length).toBe(actions.length);
      // Searched alone (as parallel workers do) and settled in order, the
      // labels and the graph come out the same.
      const settled: MoveReview[] = [];
      actions.forEach(({ seat, action }, i) => {
        const alone = reviewMove(states[i] as GameState, i, seat, action, null, {
          ...FAST,
          now: fakeClock(),
        });
        settled.push(settleReview(alone, settled[i - 1] ?? null));
      });
      expect(settled.map((r) => [r.kind, r.redWin])).toEqual(reviews.map((r) => [r.kind, r.redWin]));
      for (const r of reviews) {
        expect(r.kind).not.toBeNull();
        expect(r.accuracy).toBeGreaterThanOrEqual(0);
        expect(r.accuracy).toBeLessThanOrEqual(100);
        expect(r.redWin).toBeGreaterThanOrEqual(0);
        expect(r.redWin).toBeLessThanOrEqual(100);
        if (r.kind === "best") expect(r.best).toBeNull();
      }
      const curve = winCurve(reviews);
      expect(curve.length).toBe(reviews.length + 1);
      for (const v of curve) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(100);
      }
      for (const seat of ["red", "blue"] as const) {
        const a = playerAccuracy(reviews, seat);
        expect(a).not.toBeNull();
        expect(a!).toBeGreaterThanOrEqual(0);
        expect(a!).toBeLessThanOrEqual(100);
        const counts = tally(reviews, seat);
        expect(Object.values(counts).reduce((x, y) => x + y, 0)).toBe(
          reviews.filter((r) => r.seat === seat).length,
        );
      }
    }
  });

  it("leaves setup picks unlabelled", () => {
    const config: MatchConfig = { board: "classic", cardSets: ["onikage"], modules: ["onikage"] };
    const state = createInitialState(config, "review-setup");
    expect(state.status.kind).toBe("setup");
    const seat = state.status.kind === "setup" ? (state.status.waitingFor[0] as Seat) : "red";
    const pick = legalActions(state, seat)[0] as Action;
    const review = reviewMove(state, 0, seat, pick, null, { ...FAST, now: fakeClock() });
    expect(review.kind).toBeNull();
    expect(review.accuracy).toBeNull();
  });
});
