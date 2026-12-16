/**
 * A tiny stand-in game with the same interface as @game/rules, used by the
 * server's tests (and by local runs until packages/rules exists).
 *
 * Each turn a player "steps"; the first to 3 steps wins. A seat may also
 * resign. Each player has a secret number that only they can see, so tests
 * can check that each connection gets its own filtered view. With
 * `setupPicks`, both seats must first "pick" once, in either order, like
 * OniKage's secret Ninja picks.
 */
import { SEATS, type Seat, type Viewer } from "@game/protocol";
import type { GameStatus } from "../src/rules-contract";

export interface MatchConfig {
  stepsToWin: number;
  setupPicks?: boolean;
}

export interface GameState {
  rulesVersion: 1;
  stepsToWin: number;
  steps: Record<Seat, number>;
  secrets: Record<Seat, number>;
  toMove: Seat;
  /** Which seats have made their setup pick; null when the match has no setup. */
  picked: Record<Seat, boolean> | null;
  winner: Seat | null;
  endReason: string | null;
}

export type Action = { type: "step" } | { type: "pick" } | { type: "resign" };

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
  // The two secrets always differ, so a test can tell the two players' views apart.
  const redSecret = hash % 100;
  const blueSecret = (redSecret + 1 + ((hash >>> 8) % 99)) % 100;
  return {
    rulesVersion: 1,
    stepsToWin: config.stepsToWin,
    steps: { red: 0, blue: 0 },
    secrets: { red: redSecret, blue: blueSecret },
    toMove: hash % 2 === 0 ? "red" : "blue",
    picked: config.setupPicks ? { red: false, blue: false } : null,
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
  if (action.type === "pick") {
    if (!state.picked) return { ok: false, reason: "There is nothing to pick." };
    if (state.picked[seat]) return { ok: false, reason: "You have already picked." };
    return { ok: true, state: { ...state, picked: { ...state.picked, [seat]: true } } };
  }
  if (action.type !== "step") return { ok: false, reason: "Unknown action." };
  if (state.picked && !(state.picked.red && state.picked.blue)) {
    return { ok: false, reason: "Both players must pick first." };
  }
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

export function getStatus(state: GameState): GameStatus {
  if (state.winner) return { kind: "finished", winner: state.winner, reason: state.endReason ?? "" };
  if (state.picked && !(state.picked.red && state.picked.blue)) {
    return { kind: "setup", waitingFor: SEATS.filter((seat) => !state.picked![seat]) };
  }
  return { kind: "playing", toMove: state.toMove };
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
