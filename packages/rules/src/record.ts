import { RULES_VERSION, applyAction, createInitialState } from "./engine";
import type { Action, GameState, MatchConfig, Seat, Status } from "./types";

/**
 * Everything needed to replay a game exactly: the rules are deterministic, so
 * the configuration, the seed and the list of actions rebuild every position.
 * Records are small plain JSON, fit for local storage or the server's database.
 */
export interface GameRecord {
  rulesVersion: number;
  config: MatchConfig;
  seed: string;
  actions: RecordedAction[];
  /** The status after the last action, so a list of games needs no replay. */
  status: Status;
  startedAt: string;
  updatedAt: string;
}

export interface RecordedAction {
  seat: Seat;
  action: Action;
  /** When the action was played (ISO time). Missing in records made before moves were timed. */
  at?: string;
}

export function newRecord(config: MatchConfig, seed: string, now = new Date().toISOString()): GameRecord {
  const state = createInitialState(config, seed);
  return {
    rulesVersion: RULES_VERSION,
    config,
    seed,
    actions: [],
    status: state.status,
    startedAt: now,
    updatedAt: now,
  };
}

/** Adds an action that was accepted, with the status it led to. */
export function recordAction(
  record: GameRecord,
  seat: Seat,
  action: Action,
  after: GameState,
  now = new Date().toISOString(),
): GameRecord {
  return {
    ...record,
    actions: [...record.actions, { seat, action, at: now }],
    status: after.status,
    updatedAt: now,
  };
}

export type ReplayResult =
  | { ok: true; states: GameState[] }
  | { ok: false; reason: string; states: GameState[] };

/**
 * Rebuilds every position of a recorded game. `states[0]` is the opening
 * position and `states[i]` the position after action i. If an action is
 * refused (a record from older rules, say), the positions up to it are kept.
 */
export function replayRecord(record: GameRecord): ReplayResult {
  let state: GameState;
  try {
    state = createInitialState(record.config, record.seed);
  } catch (error) {
    return { ok: false, reason: (error as Error).message, states: [] };
  }
  const states = [state];
  for (const [i, { seat, action }] of record.actions.entries()) {
    const result = applyAction(state, seat, action);
    if (!result.ok) {
      const note = record.rulesVersion !== RULES_VERSION ? " The game was recorded with older rules." : "";
      return { ok: false, reason: `Action ${i + 1} could not be replayed: ${result.reason}.${note}`, states };
    }
    state = result.state;
    states.push(state);
  }
  return { ok: true, states };
}
