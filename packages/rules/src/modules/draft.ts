import { otherSeat } from "../types";
import type { Action } from "../types";
import type { RuleModule } from "./module";

/**
 * Draft setup (from Forgotten Moves). Five cards are drawn face up. The second
 * player picks first, then the players alternate; the last card left becomes the
 * waiting card beside the board. The coin flip still decides the first player.
 */
export const draftModule: RuleModule = {
  id: "draft",
  name: "Draft",
  description: "Five cards are laid out and the players take turns picking their hands.",
  replacesDeal: true,
  setup(state) {
    const pool = state.deck.splice(0, 5);
    state.deckSize = state.deck.length;
    const second = otherSeat(state.firstPlayer);
    state.modules.draft = { pool, order: [second, state.firstPlayer, second, state.firstPlayer] };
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
    state.hands[seat].push(action.card);
    events.push({ type: "draft-picked", seat, card: action.card });
    if (d.order.length === 0) {
      state.spare = d.pool.shift() ?? null;
    }
    return null;
  },
};
