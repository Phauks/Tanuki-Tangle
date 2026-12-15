/**
 * What the match server needs from the shared rules engine (@game/rules).
 *
 * The rules engine is a pure reducer that the browser and the server both
 * run. The server treats its config, state, action and view as opaque JSON:
 * it stores them, passes them back to the rules, and sends views to players.
 * src/rules.ts checks at compile time that @game/rules fits this shape.
 */
import type { Seat, Viewer } from "@game/protocol";

export type ApplyResult<State> = { ok: true; state: State } | { ok: false; reason: string };

export type GameStatus =
  /**
   * Before play: for example OniKage's secret Ninja picks (either seat, any
   * order) or a card draft. The server passes actions from either seat to
   * applyAction, which decides who may act.
   */
  | { kind: "setup"; waitingFor: Seat[] }
  | { kind: "playing"; toMove: Seat }
  | { kind: "finished"; winner: Seat | null; reason: string };

export interface RulesContract<Config = unknown, State = unknown, Action = unknown, View = unknown> {
  /** A classic match, used when the creator sends no config. */
  defaultMatchConfig: Config;
  /**
   * Deals the cards and decides who moves first from the seed, so the result
   * is the same wherever it runs. Throws if the config is not valid.
   */
  createInitialState(config: Config, seed: string): State;
  /**
   * Plays one action for a seat. Must refuse an action from the seat whose
   * turn it isn't, and must treat the action as untrusted input from a
   * browser: anything malformed is refused, never thrown.
   */
  applyAction(state: State, seat: Seat, action: Action): ApplyResult<State>;
  /** The state as one seat or a spectator may see it, with hidden pieces removed. */
  viewFor(state: State, viewer: Viewer): View;
  getStatus(state: State): GameStatus;
}
