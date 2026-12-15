import type { CardDefinition } from "../types";

/**
 * Way of the Wind (official expansion, Arcane Wonders 2018). Its rulebook shows
 * one Wind Spirit card in full, Scorpion, on the "How to play" page: the top
 * grid moves your Student or Master, then the bottom grid moves the Wind
 * Spirit. The other seven Wind Spirit cards and the two Move cards are not
 * printed in the rulebook, so they are left out until a source for their grids
 * turns up. Offsets are [right, forward].
 */
export const WAY_OF_THE_WIND_CARDS: CardDefinition[] = [
  {
    id: "way-of-the-wind/scorpion",
    name: "Scorpion",
    set: "way-of-the-wind",
    topology: "square",
    moves: [{ offset: [1, 1] }, { offset: [1, -1] }],
    spiritMoves: [{ offset: [-1, 2] }, { offset: [1, 2] }, { offset: [-2, 1] }, { offset: [2, 1] }],
    requires: ["wind-spirit"],
  },
];
