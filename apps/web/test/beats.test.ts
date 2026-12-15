import { describe, expect, it } from "vite-plus/test";
import { applyAction, createInitialState, defaultMatchConfig, legalActions } from "@game/rules";
import type { GameEvent } from "@game/rules";
import { catchUpSpeed, planBeats } from "../src/lib/scene/beats";

describe("planBeats", () => {
  it("turns a move followed by a capture into one hop that catches", () => {
    const events: GameEvent[] = [
      { type: "piece-moved", piece: "red-student-1", from: "a1", to: "a3" },
      { type: "piece-captured", piece: "blue-student-2", at: "a3" },
      { type: "card-used", seat: "red", card: "base/tiger" },
    ];
    expect(planBeats(events)).toEqual([
      { kind: "hop", piece: "red-student-1", from: "a1", to: "a3", catches: "blue-student-2" },
    ]);
  });

  it("keeps a capture that no hop explains as its own beat", () => {
    const events: GameEvent[] = [{ type: "piece-captured", piece: "blue-student-2", at: "c3" }];
    expect(planBeats(events)).toEqual([{ kind: "caught", piece: "blue-student-2", at: "c3" }]);
  });

  it("ends a winning move with a victory beat", () => {
    const events: GameEvent[] = [
      { type: "piece-moved", piece: "red-master", from: "c4", to: "c5" },
      { type: "game-over", winner: "red", reason: "reached-temple" },
    ];
    expect(planBeats(events).map((b) => b.kind)).toEqual(["hop", "victory"]);
  });

  it("opens a new game with the coin flip", () => {
    const state = createInitialState(defaultMatchConfig, "seed-1");
    expect(planBeats(state.lastEvents)[0]).toEqual({ kind: "coin-flip", winner: state.firstPlayer });
  });

  it("gives every real move from the engine a hop", () => {
    const state = createInitialState(defaultMatchConfig, "seed-2");
    if (state.status.kind !== "playing") throw new Error("expected play to start");
    const seat = state.status.toMove;
    const move = legalActions(state, seat).find((a) => a.type === "move");
    if (!move) throw new Error("expected a legal move");
    const result = applyAction(state, seat, move);
    if (!result.ok) throw new Error(result.reason);
    expect(planBeats(result.events).filter((b) => b.kind === "hop")).toHaveLength(1);
  });
});

describe("catchUpSpeed", () => {
  it("plays at normal speed unless the scene has fallen behind", () => {
    expect(catchUpSpeed(0)).toBe(1);
    expect(catchUpSpeed(1)).toBe(1);
    expect(catchUpSpeed(3.6)).toBeCloseTo(3);
    expect(catchUpSpeed(60)).toBe(4);
  });
});
