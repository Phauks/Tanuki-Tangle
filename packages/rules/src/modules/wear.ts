import { shuffle } from "../random";
import type { RuleModule } from "./module";

export const DEFAULT_WEAR_LIMIT = 3;
export const MAX_WEAR_LIMIT = 20;
export const MAX_WEAR_PILE = 100;

/**
 * Worn-out cards. Every time a card is played (or passed with), it gets one
 * more use. When a card reaches the number of uses set for the match, it is
 * worn out: it goes to the worn-out pile, and the top card of the replacement
 * pile takes its place as the waiting card. The replacement pile is either
 * every card left over after the deal, or a smaller bonus pile of a set size
 * drawn from them. When the replacement pile runs out, the worn-out cards are
 * shuffled into a new one; with nothing to shuffle, the card stays in play.
 */
export const wearModule: RuleModule = {
  id: "wear",
  name: "Worn-out cards",
  description:
    "A card played a set number of times wears out and leaves the game. A new card from the draw pile replaces it.",
  setup(state) {
    const limit = state.config.wearLimit ?? DEFAULT_WEAR_LIMIT;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_WEAR_LIMIT)
      throw new Error(`Plays before a card wears out must be a whole number from 1 to ${MAX_WEAR_LIMIT}.`);
    const pile = state.config.wearPile;
    if (pile !== undefined) {
      if (!Number.isInteger(pile) || pile < 1 || pile > MAX_WEAR_PILE)
        throw new Error(`The bonus pile must hold a whole number of cards from 1 to ${MAX_WEAR_PILE}.`);
      // Only the bonus pile is used; the other leftover cards sit out this game.
      state.deck = state.deck.slice(0, pile);
      state.deckSize = state.deck.length;
    }
    state.modules.wear = { limit, uses: {}, worn: [] };
  },
  endTurn(state, seat, events) {
    const wear = state.modules.wear;
    // After the card exchange, the waiting card is the one just played.
    const used = state.spare;
    if (!wear || !used) return null;
    const uses = (wear.uses[used] ?? 0) + 1;
    wear.uses[used] = uses;
    if (uses < wear.limit) return null;
    // A player's view does not know the draw pile, so it cannot say what replaces the card.
    if (state.redacted) return null;
    if (state.deck.length === 0 && wear.worn.length > 0) {
      const [pile, random] = shuffle(wear.worn, state.random);
      state.random = random;
      state.deck = pile;
      wear.worn = [];
      events.push({ type: "worn-reshuffled", count: pile.length });
    }
    const replacement = state.deck.shift();
    state.deckSize = state.deck.length;
    if (!replacement) return null;
    wear.worn.push(used);
    delete wear.uses[used];
    state.spare = replacement;
    events.push({ type: "card-worn", seat, card: used, replacement, uses });
    return null;
  },
};
