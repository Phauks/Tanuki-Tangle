import type { CardDefinition, CardId, CardSetId } from "../types";
import { BASE_CARDS } from "./base";
import { FORGOTTEN_MOVES_CARDS } from "./forgotten-moves";
import { HEXITAMA_CARDS } from "./hexitama";
import { ONIKAGE_CARDS } from "./onikage";
import { PROMO_CARDS, SENSEIS_PATH_CARDS } from "./senseis-path";

export const CARD_SETS: Record<CardSetId, { name: string; cards: CardDefinition[] }> = {
  base: { name: "Base game", cards: BASE_CARDS },
  "senseis-path": { name: "Sensei's Path", cards: SENSEIS_PATH_CARDS },
  promo: { name: "Promo cards", cards: PROMO_CARDS },
  hexitama: { name: "Hexitama", cards: HEXITAMA_CARDS },
  "forgotten-moves": { name: "Forgotten Moves", cards: FORGOTTEN_MOVES_CARDS },
  onikage: { name: "OniKage", cards: ONIKAGE_CARDS },
};

export const ALL_CARDS: Record<CardId, CardDefinition> = Object.fromEntries(
  Object.values(CARD_SETS).flatMap((s) => s.cards.map((c) => [c.id, c] as const)),
);

export { BASE_CARDS, FORGOTTEN_MOVES_CARDS, HEXITAMA_CARDS, ONIKAGE_CARDS, PROMO_CARDS, SENSEIS_PATH_CARDS };
