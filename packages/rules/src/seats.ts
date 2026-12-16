import { TWO_PLAYER_SEATS } from "./types";
import type { CardId, GameState, Seat, Status } from "./types";

/**
 * Seat helpers for games of two, three or four players. A game's seats are in
 * turn order (clockwise around the table); seats that are out of the game keep
 * their place in that order but are skipped.
 */

/** Every seat in this game, out or not, in turn order. States from before three and four player games have no list: they are Red and Blue. */
export function seatsOf(state: Pick<GameState, "seats">): readonly Seat[] {
  return state.seats && state.seats.length > 0 ? state.seats : TWO_PLAYER_SEATS;
}

/** Seats that are out of the game (Master lost, temple taken, or resigned), in the order they went out. */
export function outSeats(state: Pick<GameState, "out">): readonly Seat[] {
  return state.out ?? [];
}

/** Whether a seat is still playing in this game. */
export function isInGame(state: Pick<GameState, "seats" | "out">, seat: Seat): boolean {
  return seatsOf(state).includes(seat) && !outSeats(state).includes(seat);
}

/** Seats still playing, in turn order. */
export function activeSeats(state: Pick<GameState, "seats" | "out">): Seat[] {
  const out = outSeats(state);
  return seatsOf(state).filter((s) => !out.includes(s));
}

/** The seats on a seat's side: its team, or just itself when it has no partners. */
export function sideOf(state: Pick<GameState, "config">, seat: Seat): Seat[] {
  const team = state.config.teams?.find((t) => t.includes(seat));
  return team ? [...team] : [seat];
}

/** Whether two seats are on the same side. Pieces on the same side never capture each other. */
export function sameSide(state: Pick<GameState, "config">, a: Seat, b: Seat): boolean {
  return a === b || sideOf(state, a).includes(b);
}

/** Seats still playing that are not on this seat's side. */
export function opponentsOf(state: Pick<GameState, "seats" | "out" | "config">, seat: Seat): Seat[] {
  return activeSeats(state).filter((s) => !sameSide(state, seat, s));
}

/**
 * The seat that plays after this one: the next seat still in the game, going
 * clockwise. In a two player game this is simply the other player.
 */
export function nextSeat(state: Pick<GameState, "seats" | "out">, seat: Seat): Seat {
  const seats = seatsOf(state);
  const out = outSeats(state);
  const start = seats.indexOf(seat);
  for (let i = 1; i <= seats.length; i++) {
    const s = seats[(start + i) % seats.length] as Seat;
    if (!out.includes(s)) return s;
  }
  return seat;
}

/**
 * How many turns from now (the current turn counting as 0) until `seat` plays
 * again, if `mover` is playing now. A seat's own next turn is a full round away.
 */
export function turnsUntil(state: Pick<GameState, "seats" | "out">, mover: Seat, seat: Seat): number {
  const players = activeSeats(state);
  const from = players.indexOf(mover);
  const to = players.indexOf(seat);
  if (from < 0 || to < 0) return players.length;
  const gap = (to - from + players.length) % players.length;
  return gap === 0 ? players.length : gap;
}

/** Every seat that won a finished game (the winner and its partners), or none. */
export function winnersOf(status: Status): Seat[] {
  if (status.kind !== "finished" || status.winner === null) return [];
  return status.winners && status.winners.length > 0 ? [...status.winners] : [status.winner];
}

/** A seat's hand, empty when the seat has none (out of the game, or not playing). */
export function handOf(state: Pick<GameState, "hands">, seat: Seat): CardId[] {
  return state.hands[seat] ?? [];
}
