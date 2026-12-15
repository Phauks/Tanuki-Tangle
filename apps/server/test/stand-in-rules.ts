/**
 * A tiny stand-in game with the same interface as @game/rules, used by the
 * server's tests (and by local runs until packages/rules exists).
 *
 * Each turn a player "steps"; the first to 3 steps wins. A seat may also
 * resign. Each player has a secret number that only they can see, so tests
 * can check that each connection gets its own filtered view.
 */
import type { Seat, Viewer } from "@game/protocol";

export type Seat_ = Seat;

export interface MatchConfig {
  stepsToWin: number;
}

export interface GameState {
  rulesVersion: 1;
  stepsToWin: number;
  steps: Record<Seat, number>;
  secrets: Record<Seat, number>;
  toMove: Seat;
  winner: Seat | null;
  endReason: string | null;
}

export type Action = { type: "step" } | { type: "resign" };

export const defaultMatchConfig: MatchConfig = { stepsToWin: 3 };

export function createInitialState(config: MatchConfig, seed: string): GameState {
  if (
    typeof config !== "object" ||
    config === null ||
    !Number.isInteger(config.stepsToWin) ||
    config.stepsToWin < 1 ||
    config.stepsToWin > 20
  ) {
    throw new Error("stepsToWin must be a whole number from 1 to 20");
  }
  const hash = hashString(seed);
  return {
    rulesVersion: 1,
    stepsToWin: config.stepsToWin,
    steps: { red: 0, blue: 0 },
    secrets: { red: hash % 100, blue: (hash >>> 8) % 100 },
    toMove: hash % 2 === 0 ? "red" : "blue",
    winner: null,
    endReason: null,
  };
}

export function applyAction(
  state: GameState,
  seat: Seat,
  action: Action,
): { ok: true; state: GameState } | { ok: false; reason: string } {
  if (state.winner) return { ok: false, reason: "The game is over." };
  if (typeof action !== "object" || action === null) return { ok: false, reason: "Unknown action." };
  if (action.type === "resign") {
    return { ok: true, state: { ...state, winner: other(seat), endReason: "resigned" } };
  }
  if (action.type !== "step") return { ok: false, reason: "Unknown action." };
  if (seat !== state.toMove) return { ok: false, reason: "It is not your turn." };
  const steps = { ...state.steps, [seat]: state.steps[seat] + 1 };
  const won = steps[seat] >= state.stepsToWin;
  return {
    ok: true,
    state: {
      ...state,
      steps,
      toMove: other(seat),
      winner: won ? seat : null,
      endReason: won ? "reached the goal" : null,
    },
  };
}

export function viewFor(state: GameState, viewer: Viewer) {
  const { secrets, ...open } = state;
  return { ...open, mySecret: viewer === "spectator" ? null : secrets[viewer] };
}

export function getStatus(state: GameState) {
  return state.winner
    ? ({ kind: "finished", winner: state.winner, reason: state.endReason ?? "" } as const)
    : ({ kind: "playing", toMove: state.toMove } as const);
}

function other(seat: Seat): Seat {
  return seat === "red" ? "blue" : "red";
}

function hashString(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
