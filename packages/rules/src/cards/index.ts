import type { CardDefinition, CardId, CardSetId } from "../types";
import { BASE_CARDS } from "./base";
import { FORGOTTEN_MOVES_CARDS } from "./forgotten-moves";
import { HEXITAMA_CARDS } from "./hexitama";
import { ONIKAGE_CARDS } from "./onikage";
import { PROMO_CARDS, SENSEIS_PATH_CARDS } from "./senseis-path";
import { WAY_OF_THE_WIND_CARDS } from "./way-of-the-wind";

export interface CardSetInfo {
  name: string;
  /** Where the set comes from, in a sentence. */
  description: string;
  cards: CardDefinition[];
}

export const CARD_SETS: Record<Exclude<CardSetId, "custom">, CardSetInfo> = {
  base: { name: "Base game", description: "The 16 cards in the Onitama box.", cards: BASE_CARDS },
  "senseis-path": {
    name: "Sensei's Path",
    description: "The official expansion of 16 new move cards.",
    cards: SENSEIS_PATH_CARDS,
  },
  promo: {
    name: "Promo cards",
    description: "The 14 official promo cards, most first given to Dice Tower Kickstarter backers.",
    cards: PROMO_CARDS,
  },
  "way-of-the-wind": {
    name: "Way of the Wind",
    description: "The official Wind Spirit expansion. Only Scorpion is printed in its rulebook so far.",
    cards: WAY_OF_THE_WIND_CARDS,
  },
  "forgotten-moves": {
    name: "Forgotten Moves",
    description:
      "A fan expansion: squares limited to empty targets or captures, dual cards and Wind Spirit cards.",
    cards: FORGOTTEN_MOVES_CARDS,
  },
  onikage: {
    name: "OniKage",
    description: "A fan variant's 48 cards, each with a shuriken square for the hidden Ninja.",
    cards: ONIKAGE_CARDS,
  },
  hexitama: {
    name: "Hexitama",
    description: "A fan variant's 25 cards for the hex board.",
    cards: HEXITAMA_CARDS,
  },
};

export const ALL_CARDS: Record<CardId, CardDefinition> = Object.fromEntries(
  Object.values(CARD_SETS).flatMap((s) => s.cards.map((c) => [c.id, c] as const)),
);

export { CARD_KINDS, cardKinds } from "./categories";
export type { CardKind } from "./categories";

export {
  BASE_CARDS,
  FORGOTTEN_MOVES_CARDS,
  HEXITAMA_CARDS,
  ONIKAGE_CARDS,
  PROMO_CARDS,
  SENSEIS_PATH_CARDS,
  WAY_OF_THE_WIND_CARDS,
};
