import { activeSeats, handOf, sameSide, seatsOf } from "../seats";
import type { Action } from "../types";
import type { RuleModule } from "./module";

/**
 * OniKage (fan variant by HmmNess, version 1.1). Before play, each player secretly
 * picks one Student to be a disguised Ninja. Every OniKage card has a shuriken
 * square that only that Ninja may use: moving there reveals the Ninja, which then
 * plays as a normal Student. A player may reveal only once per game.
 * Played with the OniKage cards only.
 */
export const onikageModule: RuleModule = {
  id: "onikage",
  name: "OniKage",
  description:
    "Each player hides a Ninja among their Students. It alone may use a card's shuriken square, once.",
  setup(state) {
    const seats = seatsOf(state);
    state.modules.onikage = {
      ninja: Object.fromEntries(seats.map((s) => [s, null])),
      chosen: Object.fromEntries(seats.map((s) => [s, false])),
      revealed: Object.fromEntries(seats.map((s) => [s, false])),
    };
  },
  setupWaitingFor(state) {
    const o = state.modules.onikage;
    return o ? activeSeats(state).filter((s) => !o.chosen[s]) : [];
  },
  setupActions(state, seat) {
    const o = state.modules.onikage;
    if (!o || o.chosen[seat]) return [];
    return state.pieces
      .filter((p) => p.owner === seat && p.role === "student")
      .map((p): Action => ({ type: "choose-ninja", piece: p.id }));
  },
  applySetupAction(state, seat, action, events) {
    if (action.type !== "choose-ninja") return undefined;
    const o = state.modules.onikage;
    if (!o) return "OniKage is not in play.";
    if (o.chosen[seat]) return "You already chose your Ninja.";
    const piece = state.pieces.find((p) => p.id === action.piece);
    if (!piece || piece.owner !== seat || piece.role !== "student") return "Choose one of your own Students.";
    o.ninja[seat] = piece.id;
    o.chosen[seat] = true;
    events.push({ type: "ninja-chosen", seat });
    return null;
  },
  extraMoves(state, seat, helpers) {
    const o = state.modules.onikage;
    if (!o || o.revealed[seat]) return [];
    const ninja = state.pieces.find((p) => p.id === o.ninja[seat]);
    if (!ninja) return [];
    const out: Action[] = [];
    for (const cardId of handOf(state, seat)) {
      const shuriken = state.cards[cardId]?.shuriken;
      if (!shuriken) continue;
      const to = helpers.step(ninja.cell, shuriken);
      if (!to) continue;
      const occupant = helpers.pieceAt(to);
      if (
        occupant &&
        (occupant.role === "spirit" || (occupant.owner && sameSide(state, seat, occupant.owner)))
      )
        continue;
      out.push({ type: "move", card: cardId, from: ninja.cell, to, reveal: true });
    }
    return out;
  },
  afterMove(state, seat, action, events) {
    const o = state.modules.onikage;
    if (!o || !action.reveal) return;
    o.revealed[seat] = true;
    const piece = o.ninja[seat];
    if (piece) events.push({ type: "ninja-revealed", seat, piece });
  },
  redact(state, viewer) {
    const o = state.modules.onikage;
    if (!o) return;
    // Partners keep their Ninjas secret from each other too: each chose alone.
    for (const seat of seatsOf(state)) {
      if (seat !== viewer && !o.revealed[seat]) o.ninja[seat] = null;
    }
  },
};
