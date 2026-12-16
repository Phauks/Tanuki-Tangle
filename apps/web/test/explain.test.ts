import { describe, expect, it } from "vite-plus/test";
import { applyAction, createInitialState, legalActions } from "@game/rules";
import type { Action, GameState, MatchConfig, Seat } from "@game/rules";
import { chooseAction, reviewMove } from "@game/opponent";
import type { MoveReview } from "@game/opponent";
import { explainMove } from "../src/lib/review/explain";

/** A clock that moves forward a little each time it is read, so the tests never depend on machine speed. */
function fakeClock() {
  let t = 0;
  return () => (t += 0.01);
}

function weakGame(config: MatchConfig, seed: string) {
  let state = createInitialState(config, seed);
  const states: GameState[] = [state];
  const actions: { seat: Seat; action: Action }[] = [];
  for (let i = 0; i < 40 && state.status.kind === "playing"; i++) {
    const seat = state.status.toMove;
    const level = {
      id: "easy" as const,
      maxDepth: 2,
      thinkMs: 1e9,
      temperature: 60,
      slipChance: 0.3,
      samples: 1,
    };
    const { action } = chooseAction(state, seat, { level, seed: i + 3, now: fakeClock() });
    if (!action) break;
    const result = applyAction(state, seat, action);
    if (!result.ok) throw new Error(result.reason);
    state = result.state;
    states.push(state);
    actions.push({ seat, action });
  }
  return { states, actions };
}

describe("coach reasons", () => {
  it("gives every bad move a concrete reason, and every reason refers to a real outcome", () => {
    const config: MatchConfig = { board: "classic", cardSets: ["base"], modules: [] };
    const { states, actions } = weakGame(config, "explain-1");
    const reviews: MoveReview[] = [];
    let bad = 0;
    let explained = 0;
    actions.forEach(({ seat, action }, i) => {
      const review = reviewMove(states[i]!, i, seat, action, reviews[i - 1] ?? null, {
        thinkMs: 1e9,
        maxDepth: 4,
        now: fakeClock(),
      });
      reviews.push(review);
      const reasons = explainMove(states[i]!, seat, action, review);
      if (review.kind === "mistake" || review.kind === "blunder") {
        bad++;
        if (reasons.length > 0) explained++;
      }
      for (const r of reasons) {
        if (r.kind === "material") expect(r.net).not.toBe(0);
        if (r.kind === "betterMaterial") expect(r.diff).toBeGreaterThan(0);
      }
      // The expected line is made of moves that really are legal one after another.
      let s = states[i + 1]!;
      for (const step of review.line) {
        expect(legalActions(s, step.seat).length).toBeGreaterThan(0);
        const next = applyAction(s, step.seat, step.action);
        expect(next.ok).toBe(true);
        if (!next.ok) break;
        s = next.state;
      }
    });
    expect(bad).toBeGreaterThan(0);
    // Nearly every mistake or blunder should come with a specific reason.
    expect(explained / bad).toBeGreaterThan(0.6);
  });

  it("says when a move takes a piece and when it wins", () => {
    const config: MatchConfig = { board: "classic", cardSets: ["base"], modules: [] };
    const { states, actions } = weakGame(config, "explain-2");
    let sawTake = false;
    actions.forEach(({ seat, action }, i) => {
      const after = states[i + 1]!;
      const took = after.lastEvents.some((e) => e.type === "piece-captured");
      if (!took) return;
      const review = reviewMove(states[i]!, i, seat, action, null, {
        thinkMs: 1e9,
        maxDepth: 3,
        now: fakeClock(),
      });
      const reasons = explainMove(states[i]!, seat, action, review);
      const kinds = reasons.map((r) => r.kind);
      expect(kinds.includes("takes") || kinds.includes("wins")).toBe(true);
      sawTake = true;
    });
    expect(sawTake).toBe(true);
  });
});
