import type { CardDefinition } from "../types";

/** What kind of rules a card uses, for sorting and filtering cards. */
export type CardKind = "plain" | "conditional" | "dual" | "wind-spirit" | "shuriken";

export const CARD_KINDS: Record<CardKind, { name: string; description: string }> = {
  plain: {
    name: "Plain moves",
    description: "Every square works for any piece, onto an empty square or a capture.",
  },
  conditional: {
    name: "Empty or capture only",
    description: "Some squares work only onto an empty square, or only to capture.",
  },
  dual: { name: "Master and Students differ", description: "The Master and the Students move differently." },
  "wind-spirit": {
    name: "Wind Spirit",
    description: "Move your piece, then the Wind Spirit. Needs the Wind Spirit rule.",
  },
  shuriken: {
    name: "Shuriken square",
    description: "One extra square only the hidden Ninja may use, once. Used by the OniKage rule.",
  },
};

/** Every kind that applies to a card. A card with none of the special kinds is plain. */
export function cardKinds(card: CardDefinition): CardKind[] {
  const kinds: CardKind[] = [];
  if (card.spiritMoves) kinds.push("wind-spirit");
  const pieces = new Set(card.moves.map((m) => m.piece).filter(Boolean));
  if (pieces.size > 0) kinds.push("dual");
  if (card.moves.some((m) => m.when)) kinds.push("conditional");
  if (card.shuriken) kinds.push("shuriken");
  if (kinds.length === 0) kinds.push("plain");
  return kinds;
}
