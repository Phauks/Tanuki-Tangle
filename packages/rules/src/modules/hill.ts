import { hillsOf } from "../boards";
import { seatsOf } from "../seats";
import type { RuleModule } from "./module";

export const DEFAULT_HILL_TURNS = 3;

/**
 * Hold the hill (king of the hill). Ending your turn with any of your pieces on
 * a hill cell counts one turn; ending a turn off every hill resets your count.
 * Reach the number of turns set for the match and you win. Capturing the
 * Master and reaching the temple still win as usual.
 */
export const hillModule: RuleModule = {
  id: "hill",
  name: "Hold the hill",
  description:
    "Hold a hill cell with any of your pieces at the end of several of your turns in a row to win. Without marked hills, the center is the hill.",
  setup(state) {
    const turns = state.config.hillTurns ?? DEFAULT_HILL_TURNS;
    if (!Number.isInteger(turns) || turns < 1 || turns > 20)
      throw new Error("Hill turns must be a whole number from 1 to 20.");
    state.modules.hill = {
      held: Object.fromEntries(seatsOf(state).map((s) => [s, 0])),
      needed: turns,
    };
  },
  endTurn(state, seat, events) {
    const hill = state.modules.hill;
    if (!hill) return null;
    const hills = hillsOf(state.board);
    const onHill = state.pieces.some((p) => p.owner === seat && hills.includes(p.cell));
    const held = onHill ? (hill.held[seat] ?? 0) + 1 : 0;
    hill.held[seat] = held;
    if (!onHill) return null;
    events.push({ type: "hill-held", seat, count: held, needed: hill.needed });
    return held >= hill.needed ? { winner: seat, reason: "held-hill" } : null;
  },
};
