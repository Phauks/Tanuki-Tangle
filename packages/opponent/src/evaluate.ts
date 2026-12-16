import {
  MODULE_ORDER,
  RULE_MODULES,
  boardIndex,
  boardSeats,
  handOf,
  otherSeat,
  stepFrom,
  templesOf,
} from "@game/rules";
import type {
  BoardCell,
  BoardDefinition,
  CardDefinition,
  CellId,
  GameState,
  Piece,
  RuleModule,
  Seat,
} from "@game/rules";

/**
 * The position evaluation: a guess, in points, of how good a position is for one
 * side when the search stops looking ahead. A Student is worth 100 points.
 *
 * Every term is worked out from the board's cell graph and the cards as data,
 * so it needs no changes for hex boards, custom maps or new cards:
 *
 * - material: Students left on each side,
 * - the Master's distance to the other side's temple (the second way to win),
 * - how far Students have advanced,
 * - mobility: how many moves each side's two cards give it right now,
 * - danger: whether the other side's cards already reach your Master,
 * - extras from rule modules: Knowledge reserve cards and a still hidden Ninja.
 *
 * Rule modules that forbid some moves (such as the Terrain rules, where stone
 * and water block pieces) are asked about every move counted here, and about
 * every step of the Master's walk, so blocked cells are walked around.
 *
 * Mobility and material are the usual first terms of a hand-made evaluation
 * (https://www.chessprogramming.org/Evaluation); the Master's walk to the temple
 * is this game's own second win condition.
 */

export const WIN = 100_000;

const STUDENT = 100;
const MASTER_STEP = 9;
const STUDENT_STEP = 2;
const MOBILITY = 3;
const MASTER_IN_DANGER = 25;
const RESERVE_CARD = 12;
const HIDDEN_NINJA = 20;

const SQUARE_STEPS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];
const HEX_STEPS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, -1],
  [-1, 1],
];

export interface BoardFacts {
  index: Map<CellId, BoardCell>;
  /** Rule modules in play that can forbid a move. */
  gates: RuleModule[];
  /** Steps from each cell to each seat's temple, walking one cell at a time. */
  toTemple: Partial<Record<Seat, Map<CellId, number>>>;
  /** The longest such walk, so distances can be turned into "progress". */
  longest: number;
}

const factsCache = new WeakMap<BoardDefinition, Map<string, BoardFacts>>();

type Gate = (from: CellId, to: CellId) => boolean;

/**
 * Breadth-first walk out from one cell over neighbouring cells, following steps
 * a Master could take toward it. Holes and blocked cells are walked around.
 */
function distancesFrom(board: BoardDefinition, index: Map<CellId, BoardCell>, starts: CellId[], gate: Gate) {
  const steps = board.topology === "hex" ? HEX_STEPS : SQUARE_STEPS;
  const out = new Map<CellId, number>(starts.map((s) => [s, 0] as const));
  const queue = [...starts];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i] as CellId;
    const cell = index.get(id) as BoardCell;
    const d = out.get(id) as number;
    for (const [dx, dy] of steps) {
      const next = `${cell.x + dx},${cell.y + dy}`;
      if (!index.has(next) || out.has(next) || !gate(next, id)) continue;
      out.set(next, d + 1);
      queue.push(next);
    }
  }
  return out;
}

/** Facts about a board under the rules in play, worked out once per board and set of modules. */
export function boardFacts(state: GameState): BoardFacts {
  const board = state.board;
  const modules = state.config.modules ?? [];
  const cacheKey = modules.join(",");
  let byModules = factsCache.get(board);
  if (!byModules) {
    byModules = new Map();
    factsCache.set(board, byModules);
  }
  const cached = byModules.get(cacheKey);
  if (cached) return cached;
  const index = boardIndex(board);
  const gates = MODULE_ORDER.filter((id) => modules.includes(id))
    .map((id) => RULE_MODULES[id])
    .filter((m) => m.allowsMove);
  // These distances are kept for the whole game, so they leave out what lasts only
  // a few turns (a held piece, a closed sinkhole) and see the board as it always is.
  const lasting: GameState = { ...state, modules: { ...state.modules, terrain: undefined } };
  const walker = (seat: Seat): Gate => {
    const mover: Piece = { id: "walker", owner: seat, role: "master", cell: "" };
    return (from, to) =>
      gates.every((m) => m.allowsMove?.(lasting, { ...mover, cell: from }, from, to, undefined) ?? true);
  };
  // A seat's Master walks to the other seat's temple.
  const seats = boardSeats(board);
  const toTemple: BoardFacts["toTemple"] = {};
  for (const seat of seats) {
    // Walked by the player across the table (any other seat with more players).
    const walkerSeat = seats.includes(otherSeat(seat))
      ? otherSeat(seat)
      : (seats.find((s) => s !== seat) as Seat);
    toTemple[seat] = distancesFrom(board, index, templesOf(board, seat), walker(walkerSeat));
  }
  let longest = 1;
  for (const map of Object.values(toTemple)) for (const d of map.values()) longest = Math.max(longest, d);
  const facts: BoardFacts = { index, gates, toTemple, longest };
  byModules.set(cacheKey, facts);
  return facts;
}

export interface Reach {
  /** Moves this side's cards give it now (shuriken moves left out). */
  moves: number;
  /** True when one of those moves captures the other Master or puts this Master on the other temple. */
  winsNow: boolean;
}

/**
 * Counts the moves a side's hand gives it, with the same square rules as the
 * engine: no landing on your own pieces or the Wind Spirit, move-only squares
 * need an empty cell, capture-only squares need an enemy, and Master-only or
 * Student-only squares apply to those pieces.
 */
export function reach(state: GameState, seat: Seat, facts: BoardFacts, occupied: Map<CellId, Piece>): Reach {
  const enemyTemples = templesOf(state.board, otherSeat(seat));
  let moves = 0;
  let winsNow = false;
  const cards: CardDefinition[] = [];
  for (const id of handOf(state, seat)) {
    const card = state.cards[id];
    if (card) cards.push(card);
  }
  for (const piece of state.pieces) {
    if (piece.owner !== seat) continue;
    for (const card of cards) {
      for (const m of card.moves) {
        if (m.piece !== undefined && m.piece !== piece.role) continue;
        const to = stepFrom(state.board, piece.cell, m.offset, seat, facts.index);
        if (!to) continue;
        const occupant = occupied.get(to);
        if (occupant) {
          if (occupant.owner === seat || occupant.role === "spirit" || m.when === "move-only") continue;
        } else if (m.when === "capture-only") continue;
        if (
          facts.gates.length > 0 &&
          !facts.gates.every((g) => g.allowsMove?.(state, piece, piece.cell, to, occupant) ?? true)
        )
          continue;
        if (occupant?.role === "master" || (piece.role === "master" && enemyTemples.includes(to)))
          winsNow = true;
        moves++;
      }
    }
  }
  return { moves, winsNow };
}

export function occupancy(state: GameState): Map<CellId, Piece> {
  const map = new Map<CellId, Piece>();
  for (const p of state.pieces) map.set(p.cell, p);
  return map;
}

function sideScore(state: GameState, seat: Seat, facts: BoardFacts, own: Reach): number {
  const enemy = otherSeat(seat);
  let score = own.moves * MOBILITY;
  for (const p of state.pieces) {
    if (p.owner !== seat) continue;
    const toGoal = facts.toTemple[enemy]?.get(p.cell) ?? facts.longest;
    if (p.role === "student") score += STUDENT + (facts.longest - toGoal) * STUDENT_STEP;
    else if (p.role === "master") score += (facts.longest - toGoal) * MASTER_STEP;
  }
  score += (state.modules.knowledge?.reserve[seat]?.length ?? 0) * RESERVE_CARD;
  const ninja = state.modules.onikage;
  if (ninja && !ninja.revealed[seat] && state.pieces.some((p) => p.id === ninja.ninja[seat]))
    score += HIDDEN_NINJA;
  return score;
}

/**
 * Scores a position for the side about to move: positive is good for it.
 * Also says whether that side can win on this very move, which the search
 * uses to see one move past its horizon at almost no cost.
 */
export function evaluate(state: GameState, toMove: Seat): { score: number; winsNow: boolean } {
  const facts = boardFacts(state);
  const occupied = occupancy(state);
  const enemy = otherSeat(toMove);
  const mine = reach(state, toMove, facts, occupied);
  if (mine.winsNow) return { score: WIN, winsNow: true };
  const theirs = reach(state, enemy, facts, occupied);
  let score = sideScore(state, toMove, facts, mine) - sideScore(state, enemy, facts, theirs);
  // The other side's cards already reach our Master: we have to spend this move escaping.
  if (theirs.winsNow) score -= MASTER_IN_DANGER;
  return { score, winsNow: false };
}

/**
 * How much a card is worth to hold, for draft picks: more squares, and squares
 * that go forward, are worth more.
 */
export function cardValue(card: CardDefinition): number {
  let value = 0;
  for (const m of card.moves) {
    const forward = card.topology === "hex" ? -m.offset[1] : m.offset[1];
    value += 10 + Math.max(0, forward) * 4;
    if (m.when) value -= 4;
    if (m.piece) value -= 3;
  }
  return value + (card.spiritMoves?.length ?? 0) * 3;
}
