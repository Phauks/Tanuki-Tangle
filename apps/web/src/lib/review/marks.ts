import type { MoveClass } from "@game/opponent";

/**
 * The mark drawn in each label's badge. These are the usual game annotation
 * signs (!! brilliant, ! great, ?! dubious, ? mistake, ?? blunder, □ only move),
 * plus a few shapes, so they need no translating.
 */
export const KIND_MARK: Record<MoveClass, string> = {
  brilliant: "!!",
  great: "!",
  best: "★",
  excellent: "✓",
  good: "+",
  forced: "□",
  inaccuracy: "?!",
  mistake: "?",
  miss: "✗",
  blunder: "??",
};

/** The CSS colour token for a label. */
export function kindColor(kind: MoveClass): string {
  return `var(--review-${kind})`;
}
