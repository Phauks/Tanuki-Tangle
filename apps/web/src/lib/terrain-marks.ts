import { isClosed, isStuck } from "@game/rules";
import type { CellId, GameState } from "@game/rules";

/** What the Terrain rules are doing on the board right now, for marking it. */
export interface TerrainMarks {
  /** Cells of pieces stuck in a mire. */
  held: Set<CellId>;
  /** Caved-in sinkholes, with how many more turns (counting the one being played) they stay closed. */
  closed: Map<CellId, number>;
}

export const NO_TERRAIN_MARKS: TerrainMarks = { held: new Set(), closed: new Map() };

export function terrainMarks(state: GameState | null | undefined): TerrainMarks {
  const terrain = state?.modules.terrain;
  if (!state || !terrain) return NO_TERRAIN_MARKS;
  const held = new Set(state.pieces.filter((p) => isStuck(state, p.id)).map((p) => p.cell));
  const closed = new Map<CellId, number>();
  for (const [cell, until] of Object.entries(terrain.closed))
    if (isClosed(state, cell)) closed.set(cell, until - state.moveNumber + 1);
  return { held, closed };
}
