/**
 * Difficulty levels. Strength comes from three dials:
 *
 * - how far ahead the search looks (`maxDepth`) and how long it may think (`thinkMs`),
 * - how loosely it picks among the moves it found (`temperature`: 0 always takes
 *   the best; higher numbers let worse moves through, weighted by how much worse),
 * - how often it plays a careless move without looking at all (`slipChance`).
 *
 * Shallow search plus noise is the classic way to weaken a game-tree player;
 * AlphaDDA does the same for AlphaZero by cutting its simulation count
 * (Fujita, https://arxiv.org/abs/2111.06266).
 */
export type LevelId = "beginner" | "easy" | "medium" | "hard" | "expert";

export interface Level {
  id: LevelId;
  /** Deepest search, in single moves (plies). */
  maxDepth: number;
  /** Thinking time per move, in milliseconds. The search stops at whichever limit comes first. */
  thinkMs: number;
  /** Softmax temperature over move scores, in evaluation points. 0 means always the best move. */
  temperature: number;
  /** Chance of playing any legal move without searching. */
  slipChance: number;
  /** How many guesses at hidden information (such as the other side's Ninja) to search. */
  samples: number;
}

export const LEVELS: Record<LevelId, Level> = {
  beginner: { id: "beginner", maxDepth: 1, thinkMs: 200, temperature: 120, slipChance: 0.25, samples: 1 },
  easy: { id: "easy", maxDepth: 2, thinkMs: 300, temperature: 45, slipChance: 0.08, samples: 1 },
  medium: { id: "medium", maxDepth: 4, thinkMs: 600, temperature: 12, slipChance: 0, samples: 2 },
  hard: { id: "hard", maxDepth: 64, thinkMs: 1500, temperature: 0, slipChance: 0, samples: 3 },
  expert: { id: "expert", maxDepth: 64, thinkMs: 4000, temperature: 0, slipChance: 0, samples: 4 },
};

export const LEVEL_ORDER: readonly LevelId[] = ["beginner", "easy", "medium", "hard", "expert"];

export function isLevelId(value: unknown): value is LevelId {
  return typeof value === "string" && value in LEVELS;
}
