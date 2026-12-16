import { turnsUntil } from "../seats";
import type { CellId, GameEvent, GameState, Piece, Seat, Terrain, TerrainState } from "../types";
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
  /**
   * A Student or Master that moves in is held: it cannot move on its owner's
   * next turn, and the Wind Spirit cannot swap it out. It is free again after that.
   */
  holdsPiece?: boolean;
  /** When a piece leaves, the cell caves in: nothing may enter it for a few turns. */
  closesWhenLeft?: boolean;
}

export const DEFAULT_SINKHOLE_TURNS = 2;

export const TERRAIN_RULES: Record<Terrain, TerrainRule> = {
  grass: {},
  stone: { blocksPieces: true, blocksSpirit: true },
  water: { blocksPieces: true },
  wood: { onlyMasterCaptures: true },
  sand: { maxStep: 1 },
  mire: { holdsPiece: true },
  sinkhole: { closesWhenLeft: true },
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

/** Whether a piece is held by a mire on the turn being played. */
export function isStuck(state: GameState, pieceId: string): boolean {
  const until = state.modules.terrain?.stuck[pieceId];
  return until !== undefined && state.moveNumber <= until;
}

/** Whether a sinkhole has caved in on the turn being played. */
export function isClosed(state: GameState, cell: CellId): boolean {
  const until = state.modules.terrain?.closed[cell];
  return until !== undefined && state.moveNumber <= until;
}

function terrainState(state: GameState): TerrainState {
  if (!state.modules.terrain) state.modules.terrain = { stuck: {}, closed: {} };
  return state.modules.terrain;
}

export const terrainModule: RuleModule = {
  id: "terrain",
  name: "Terrain rules",
  description:
    "Terrain changes play: stone blocks everything, water blocks pieces but not the Wind Spirit, a piece on sand moves only one step, a piece in wood can only be captured by a Master, a piece that moves into a mire is held there through its owner's next turn, and a sinkhole caves in for a few turns after a piece leaves it.",
  setup(state) {
    const turns = state.config.sinkholeTurns ?? DEFAULT_SINKHOLE_TURNS;
    if (!Number.isInteger(turns) || turns < 1 || turns > 10)
      throw new Error("Sinkhole turns must be a whole number from 1 to 10.");
    state.modules.terrain = { stuck: {}, closed: {} };
  },
  allowsMove(state, mover: Piece, from, to, occupant) {
    if (isClosed(state, to)) return false;
    if (isStuck(state, mover.id)) return false;
    const target = ruleAt(state, to);
    if (mover.role === "spirit") return !target.blocksSpirit && !(occupant && isStuck(state, occupant.id));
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

/**
 * After a move: pieces that came into a mire are held, and sinkholes left empty
 * cave in. Turn numbers are state.moveNumber, which counts every player's turn.
 */
function afterMove(state: GameState, seat: Seat, events: GameEvent[]): void {
  const turn = state.moveNumber;
  const arrived: { piece: string; at: CellId }[] = [];
  const left = new Set<CellId>();
  for (const e of events) {
    if (e.type === "piece-moved") {
      arrived.push({ piece: e.piece, at: e.to });
      left.add(e.from);
    } else if (e.type === "spirit-swapped") {
      arrived.push({ piece: e.student, at: e.studentTo });
      left.add(e.spiritTo);
      left.add(e.studentTo);
    }
  }
  const pieces = new Map(state.pieces.map((p) => [p.id, p] as const));
  const occupied = new Set(state.pieces.map((p) => p.cell));
  const terrain = terrainState(state);
  for (const { piece, at } of arrived) {
    const p = pieces.get(piece);
    // Only a piece still standing where it arrived is held (a later step may have moved it on).
    if (!p || p.role === "spirit" || p.cell !== at || !ruleAt(state, at).holdsPiece) continue;
    // Held through its owner's next turn: a full round away for the mover (two
    // turns with two players), fewer for the others, by their place in turn order.
    const until = turn + (p.owner ? turnsUntil(state, seat, p.owner) : 1);
    terrain.stuck[piece] = until;
    events.push({ type: "piece-stuck", piece, at, until });
  }
  const turns = state.config.sinkholeTurns ?? DEFAULT_SINKHOLE_TURNS;
  for (const cell of left) {
    if (occupied.has(cell) || !ruleAt(state, cell).closesWhenLeft) continue;
    const until = turn + turns;
    terrain.closed[cell] = until;
    events.push({ type: "cell-closed", at: cell, until });
  }
}

terrainModule.afterMove = (state, seat, _action, events) => afterMove(state, seat, events);

/** Forgets holds and cave-ins that are over, so finished ones do not linger in the state. */
terrainModule.endTurn = (state) => {
  const terrain = state.modules.terrain;
  if (!terrain) return null;
  // The turn just ended; state.moveNumber is already the next turn's number.
  for (const [id, until] of Object.entries(terrain.stuck))
    if (until < state.moveNumber) delete terrain.stuck[id];
  for (const [id, until] of Object.entries(terrain.closed))
    if (until < state.moveNumber) delete terrain.closed[id];
  return null;
};

terrainModule.onCapture = (state, piece) => {
  if (state.modules.terrain) delete state.modules.terrain.stuck[piece.id];
};
