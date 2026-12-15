import type { GameState, Piece, Terrain } from "../types";
import type { RuleModule } from "./module";

/**
 * What each terrain does when the Terrain rule is on. Without the rule,
 * terrain only changes how the board looks. Kept as data so the effects are
 * easy to tune.
 */
export interface TerrainRule {
  /** Students and Masters may not move onto it. */
  blocksPieces?: boolean;
  /** The Wind Spirit may not move onto it. */
  blocksSpirit?: boolean;
  /** A piece standing here moves at most this many steps. */
  maxStep?: number;
  /** A piece standing here can be captured only by a Master. */
  onlyMasterCaptures?: boolean;
}

export const TERRAIN_RULES: Record<Terrain, TerrainRule> = {
  grass: {},
  stone: { blocksPieces: true, blocksSpirit: true },
  water: { blocksPieces: true },
  wood: { onlyMasterCaptures: true },
  sand: { maxStep: 1 },
};

/** Steps between two cells: king steps on squares, hex steps on hexes. */
function distance(state: GameState, from: string, to: string): number {
  const a = cellOf(state, from);
  const b = cellOf(state, to);
  if (!a || !b) return Infinity;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (state.board.topology === "hex") return Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dx + dy));
  return Math.max(Math.abs(dx), Math.abs(dy));
}

const cellCache = new WeakMap<object, Map<string, { x: number; y: number; terrain?: Terrain }>>();
function cellOf(state: GameState, id: string) {
  let map = cellCache.get(state.board);
  if (!map) {
    map = new Map(state.board.cells.map((c) => [c.id, c] as const));
    cellCache.set(state.board, map);
  }
  return map.get(id);
}

function ruleAt(state: GameState, id: string): TerrainRule {
  const terrain = cellOf(state, id)?.terrain;
  return terrain ? TERRAIN_RULES[terrain] : {};
}

export const terrainModule: RuleModule = {
  id: "terrain",
  name: "Terrain rules",
  description:
    "Terrain changes play: stone blocks everything, water blocks pieces but not the Wind Spirit, a piece on sand moves only one step, and a piece in wood can only be captured by a Master.",
  allowsMove(state, mover: Piece, from, to, occupant) {
    const target = ruleAt(state, to);
    if (mover.role === "spirit") return !target.blocksSpirit;
    if (target.blocksPieces) return false;
    const start = ruleAt(state, from);
    if (start.maxStep !== undefined && distance(state, from, to) > start.maxStep) return false;
    if (
      occupant &&
      occupant.owner &&
      occupant.owner !== mover.owner &&
      target.onlyMasterCaptures &&
      mover.role !== "master"
    )
      return false;
    return true;
  },
};
