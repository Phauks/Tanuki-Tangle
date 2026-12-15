import type { CardDefinition, CardMove } from "./types";

/** How far a custom card square may reach from the piece. */
export const CUSTOM_CARD_REACH = 3;

/** How many characters a custom card's seal character may have. */
export const CUSTOM_CARD_GLYPH_LENGTH = 4;

function validMove(m: CardMove, topology: CardDefinition["topology"]): string | null {
  if (!m || !Array.isArray(m.offset) || m.offset.length !== 2)
    return "Each square needs an offset of two numbers.";
  const [a, b] = m.offset;
  if (!Number.isInteger(a) || !Number.isInteger(b)) return "Offsets must be whole numbers.";
  if (a === 0 && b === 0) return "A card cannot move a piece onto its own square.";
  const reach =
    topology === "hex"
      ? Math.max(Math.abs(a), Math.abs(b), Math.abs(a + b))
      : Math.max(Math.abs(a), Math.abs(b));
  if (reach > CUSTOM_CARD_REACH) return `Squares may be at most ${CUSTOM_CARD_REACH} steps away.`;
  if (m.when !== undefined && m.when !== "move-only" && m.when !== "capture-only")
    return "Unknown square condition.";
  if (m.piece !== undefined && m.piece !== "master" && m.piece !== "student") return "Unknown piece limit.";
  return null;
}

/**
 * Checks a card made by a player, which may arrive from any browser.
 * Returns a reason when it cannot be used.
 */
export function validateCustomCard(card: CardDefinition): string | null {
  if (!card || typeof card !== "object") return "A custom card is missing.";
  if (typeof card.id !== "string" || !/^custom\/[a-z0-9-]{1,40}$/.test(card.id))
    return 'Custom card ids must look like "custom/my-card".';
  if (typeof card.name !== "string" || card.name.trim().length === 0 || card.name.length > 40)
    return "Custom cards need a name of 1 to 40 characters.";
  if (card.flavorText !== undefined && (typeof card.flavorText !== "string" || card.flavorText.length > 200))
    return "Card flavor text must be text of at most 200 characters.";
  if (card.glyph !== undefined) {
    if (typeof card.glyph !== "string") return "A card's character must be text.";
    const length = Array.from(card.glyph.trim()).length;
    if (length === 0 || length > CUSTOM_CARD_GLYPH_LENGTH)
      return `A card's character must be 1 to ${CUSTOM_CARD_GLYPH_LENGTH} characters.`;
  }
  if (card.set !== "custom") return 'Custom cards belong to the "custom" set.';
  if (card.topology !== "square" && card.topology !== "hex")
    return "Custom cards are for square or hex boards.";
  if (!Array.isArray(card.moves) || card.moves.length === 0) return `"${card.name}" has no squares.`;
  if (card.moves.length > 48) return `"${card.name}" has too many squares.`;
  const seen = new Set<string>();
  for (const m of card.moves) {
    const problem = validMove(m, card.topology);
    if (problem) return `"${card.name}": ${problem}`;
    const key = `${m.offset[0]},${m.offset[1]},${m.piece ?? ""}`;
    if (seen.has(key)) return `"${card.name}" lists a square twice.`;
    seen.add(key);
  }
  if (card.spiritMoves !== undefined) {
    if (!Array.isArray(card.spiritMoves) || card.spiritMoves.length === 0 || card.spiritMoves.length > 48)
      return `"${card.name}" has an empty Wind Spirit grid.`;
    for (const m of card.spiritMoves) {
      const problem = validMove(m, card.topology);
      if (problem) return `"${card.name}": ${problem}`;
    }
  }
  if (card.shuriken !== undefined) {
    const problem = validMove({ offset: card.shuriken }, card.topology);
    if (problem) return `"${card.name}" shuriken square: ${problem}`;
  }
  const requires = card.requires ?? [];
  if (!Array.isArray(requires)) return "Card requirements must be a list.";
  const needsWind = card.spiritMoves !== undefined;
  if (needsWind && !requires.includes("wind-spirit"))
    return `"${card.name}" moves the Wind Spirit, so it must require the Wind Spirit rule.`;
  return null;
}
