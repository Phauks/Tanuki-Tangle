import type { Action, CardId, GameEvent, GameState, ModuleId, Piece, Seat } from "../types";

/**
 * A rule module changes one part of the game through these hooks. Base Onitama
 * needs no module; each variant switches one or more of them on. Hooks receive
 * a private copy of the state that they may change in place.
 */
export interface RuleModule {
  id: ModuleId;
  name: string;
  description: string;
  /** True when this module deals the opening cards itself (the draft). */
  replacesDeal?: boolean;
  /** Runs once while the match is created, after pieces are placed. */
  setup?(state: GameState, events: GameEvent[]): void;
  /** Seats this module is still waiting on before play can start. */
  setupWaitingFor?(state: GameState): Seat[];
  /** Setup actions a seat may take now. */
  setupActions?(state: GameState, seat: Seat): Action[];
  /**
   * Applies a setup action. Returns a reason when it is refused, null when it
   * was applied, or undefined when the action belongs to another module.
   */
  applySetupAction?(
    state: GameState,
    seat: Seat,
    action: Action,
    events: GameEvent[],
  ): string | null | undefined;
  /** Extra moves this module allows on a turn (OniKage's shuriken move). */
  extraMoves?(state: GameState, seat: Seat, helpers: MoveHelpers): Action[];
  /** Runs after a move action is applied, before the card exchange. */
  afterMove?(
    state: GameState,
    seat: Seat,
    action: Extract<Action, { type: "move" }>,
    events: GameEvent[],
  ): void;
  /** Runs when a piece is captured. */
  onCapture?(state: GameState, piece: Piece, events: GameEvent[]): void;
  /** Cards a seat may take instead of the waiting card (Knowledge). */
  takeChoices?(state: GameState, seat: Seat): CardId[];
  /** Runs when a seat takes a card other than the waiting card. */
  onTakeFromReserve?(state: GameState, seat: Seat, taken: CardId, waiting: CardId | null): void;
  /** Hides this module's secrets from a viewer. */
  redact?(state: GameState, viewer: Seat | "spectator"): void;
}

export interface MoveHelpers {
  /** Where an offset lands from a cell for this seat, or null when off the board. */
  step(from: string, offset: [number, number]): string | null;
  pieceAt(cell: string): Piece | undefined;
}
