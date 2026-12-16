import { activeSeats, seatsOf } from "../seats";
import type { Action, GameState, Seat } from "../types";
import type { RuleModule } from "./module";

/**
 * Draft setup (from Forgotten Moves). Five cards are drawn face up. The second
 * player picks first, then the players alternate; the last card left becomes the
 * waiting card beside the board. The coin flip still decides the first player.
 * With more players, two cards each and one more are drawn, and the picks go
 * around the table backwards from the last player to move, twice.
 */
export const draftModule: RuleModule = {
  id: "draft",
  name: "Draft",
  description: "Five cards are laid out and the players take turns picking their hands.",
  replacesDeal: true,
  setup(state) {
    const seats = seatsOf(state);
    const pool = state.deck.splice(0, seats.length * 2 + 1);
    state.deckSize = state.deck.length;
    const round = pickRound(seats, state.firstPlayer);
    state.modules.draft = { pool, order: [...round, ...round] };
  },
  setupWaitingFor(state) {
    const next = state.modules.draft?.order[0];
    return next ? [next] : [];
  },
  setupActions(state, seat) {
    const d = state.modules.draft;
    if (!d || d.order[0] !== seat) return [];
    return d.pool.map((card): Action => ({ type: "draft-pick", card }));
  },
  applySetupAction(state, seat, action, events) {
    if (action.type !== "draft-pick") return undefined;
    const d = state.modules.draft;
    if (!d || d.order.length === 0) return "The draft is over.";
    if (d.order[0] !== seat) return "It is not your pick.";
    if (!d.pool.includes(action.card)) return "That card is not in the draft.";
    d.pool = d.pool.filter((c) => c !== action.card);
    d.order.shift();
    state.hands[seat] = [...(state.hands[seat] ?? []), action.card];
    events.push({ type: "draft-picked", seat, card: action.card });
    endDraftIfDone(state);
    return null;
  },
  onSeatOut(state, seat) {
    const d = state.modules.draft;
    if (!d || d.order.length === 0) return;
    // The cards it would have picked go back to the pool; it is skipped from now on.
    d.order = d.order.filter((s) => s !== seat);
    if (activeSeats(state).length < 2) d.order = [];
    endDraftIfDone(state);
  },
};

/** One round of picks: every seat once, backwards from the last to move, so the first player picks last. */
function pickRound(seats: readonly Seat[], first: Seat): Seat[] {
  const start = seats.indexOf(first);
  const turnOrder = seats.map((_, i) => seats[(start + i) % seats.length] as Seat);
  return turnOrder.reverse();
}

/** When every pick is made, one card is left over to wait beside the board; the rest go back into the deck. */
function endDraftIfDone(state: GameState): void {
  const d = state.modules.draft;
  if (!d || d.order.length > 0 || d.pool.length === 0) return;
  state.spare = d.pool.shift() ?? null;
  state.deck.push(...d.pool);
  d.pool = [];
  state.deckSize = state.deck.length;
}
