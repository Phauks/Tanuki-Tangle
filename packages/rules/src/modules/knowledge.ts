import { seatsOf } from "../seats";
import type { RuleModule } from "./module";

/**
 * Knowledge (fan variant). Each time you lose a Student you draw a card from the
 * deck into a face-up reserve beside you. From then on, when you take a card after
 * playing one, you may take the waiting card or any reserve card; the cards you
 * pass over stay in your reserve. You still play from the two cards in your hand.
 */
export const knowledgeModule: RuleModule = {
  id: "knowledge",
  name: "Knowledge",
  description:
    "Lose a Student, draw a reserve card. Later you may take a reserve card instead of the waiting card.",
  setup(state) {
    state.modules.knowledge = { reserve: Object.fromEntries(seatsOf(state).map((s) => [s, []])) };
  },
  onCapture(state, piece, events) {
    const k = state.modules.knowledge;
    if (!k || piece.role !== "student" || !piece.owner) return;
    const card = state.deck.shift();
    state.deckSize = state.deck.length;
    if (!card) return;
    k.reserve[piece.owner] = [...(k.reserve[piece.owner] ?? []), card];
    events.push({ type: "reserve-drawn", seat: piece.owner, card });
  },
  takeChoices(state, seat) {
    return state.modules.knowledge?.reserve[seat] ?? [];
  },
  onTakeFromReserve(state, seat, taken, waiting) {
    const k = state.modules.knowledge;
    if (!k) return;
    const reserve = (k.reserve[seat] ?? []).filter((c) => c !== taken);
    if (waiting) reserve.push(waiting);
    k.reserve[seat] = reserve;
  },
  onSeatOut(state, seat) {
    // A player who is out keeps no reserve: those cards leave play with their hand.
    const k = state.modules.knowledge;
    if (k) k.reserve[seat] = [];
  },
};
