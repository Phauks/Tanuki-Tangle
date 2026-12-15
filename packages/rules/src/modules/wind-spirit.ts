import type { RuleModule } from "./module";

/**
 * Way of the Wind (official expansion), the Wind Spirit only. A neutral Wind
 * Spirit starts in the center. With a normal card you may move it instead of one
 * of your pieces. It never lands on a Master, swaps places with any Student it
 * lands on, and cannot capture or be captured. No piece may land on it.
 * Wind Spirit cards (Whale and Owl from Forgotten Moves) move your piece and
 * then the Spirit; a part with no legal move is skipped.
 * The movement itself lives in the engine, which checks whether this module is on.
 * The eight official Wind Spirit cards are not included yet: their grids are
 * not in any source we have.
 */
export const windSpiritModule: RuleModule = {
  id: "wind-spirit",
  name: "Wind Spirit",
  description: "A neutral spirit both players can move. It blocks squares and swaps places with Students.",
  setup(state) {
    if (state.pieces.some((p) => p.cell === state.board.center)) {
      throw new Error("The board's center cell must be empty for the Wind Spirit.");
    }
    state.pieces.push({ id: "spirit", owner: null, role: "spirit", cell: state.board.center });
  },
};
