import { applyAction, handOf, legalActions, otherSeat, takeChoices, templesOf } from "@game/rules";
import type { Action, GameState, Seat } from "@game/rules";
import { WIN, evaluate, occupancy } from "./evaluate";

/**
 * Negamax alpha-beta search with iterative deepening, a transposition table,
 * killer moves and the history heuristic, the standard toolkit of two-player
 * perfect-information game programs (https://www.chessprogramming.org/Alpha-Beta,
 * https://www.chessprogramming.org/Iterative_Deepening). It plays through the
 * real rules engine, so every board shape, card and rule module, the Terrain rules
 * included, is searched with exactly the rules the game uses.
 */

const ABORT = Symbol("out of time");

type Bound = "exact" | "lower" | "upper";

interface Entry {
  depth: number;
  score: number;
  bound: Bound;
  best: string | null;
}

export interface RootScore {
  action: Action;
  key: string;
  score: number;
}

export interface SearchResult {
  /** Root moves with their scores from the deepest finished search, best first. */
  moves: RootScore[];
  /** Deepest search that finished. */
  depth: number;
  nodes: number;
}

export interface SearchLimits {
  maxDepth: number;
  /** Time on the clock after which the search stops. */
  deadline: number;
  now: () => number;
  /** Score every root move exactly, for levels that pick among several moves. */
  scoreAll: boolean;
}

export function actionKey(a: Action): string {
  switch (a.type) {
    case "move":
      return `m|${a.card}|${a.from}|${a.to}|${a.spiritTo ?? ""}|${a.take ?? ""}|${a.reveal ? 1 : 0}`;
    case "pass":
      return `p|${a.card}|${a.take ?? ""}`;
    default:
      return JSON.stringify(a);
  }
}

/** Every distinct choice a seat has this turn, including which card to take when Knowledge offers several. */
export function playableActions(state: GameState, seat: Seat): Action[] {
  const base = legalActions(state, seat);
  const choices = state.status.kind === "playing" ? takeChoices(state, seat) : [];
  if (choices.length <= 1) return base;
  const out: Action[] = [];
  for (const a of base) {
    if (a.type === "move" || a.type === "pass") for (const take of choices) out.push({ ...a, take });
    else out.push(a);
  }
  return out;
}

/**
 * A key for a position. Pieces are listed by what they are rather than by id,
 * so the same position reached by different move orders shares one entry.
 */
export function positionKey(state: GameState, toMove: Seat): string {
  const pieces = state.pieces.map((p) => `${p.owner ?? "n"}${p.role[0]}${p.cell}`).sort();
  const parts = [
    toMove,
    pieces.join(";"),
    [...handOf(state, "red")].sort().join(","),
    [...handOf(state, "blue")].sort().join(","),
    state.spare ?? "",
  ];
  const k = state.modules.knowledge;
  if (k)
    parts.push([...(k.reserve.red ?? [])].sort().join(","), [...(k.reserve.blue ?? [])].sort().join(","));
  const o = state.modules.onikage;
  if (o) {
    const cellOf = (id: string | null) => state.pieces.find((p) => p.id === id)?.cell ?? "-";
    parts.push(
      `${o.revealed.red ? 1 : 0}${o.revealed.blue ? 1 : 0}${cellOf(o.ninja.red ?? null)}/${cellOf(o.ninja.blue ?? null)}`,
    );
  }
  const terrain = state.modules.terrain;
  if (terrain) {
    // Held pieces and closed sinkholes, as turns still to go, so the same hold reached later matches.
    const left = (until: number) => until - state.moveNumber;
    const stuck = state.pieces
      .filter((p) => (terrain.stuck[p.id] ?? -1) >= state.moveNumber)
      .map((p) => `${p.cell}:${left(terrain.stuck[p.id] as number)}`)
      .sort();
    const closed = Object.entries(terrain.closed)
      .filter(([, until]) => until >= state.moveNumber)
      .map(([cell, until]) => `${cell}:${left(until)}`)
      .sort();
    if (stuck.length || closed.length) parts.push(stuck.join(","), closed.join(","));
  }
  return parts.join("|");
}

export class Searcher {
  private table = new Map<string, Entry>();
  private killers: string[][] = [];
  private history = new Map<string, number>();
  private path = new Set<string>();
  private nodes = 0;
  private limits: SearchLimits = { maxDepth: 1, deadline: Infinity, now: () => 0, scoreAll: false };

  /** Orders moves so the likely best come first, which is what makes alpha-beta prune well. */
  private order(state: GameState, seat: Seat, actions: Action[], ttBest: string | null, ply: number) {
    const occupied = occupancy(state);
    const enemyTemples = templesOf(state.board, otherSeat(seat));
    const killers = this.killers[ply] ?? [];
    const scored = actions.map((action) => {
      const key = actionKey(action);
      let rank = this.history.get(key) ?? 0;
      if (key === ttBest) rank += 1e9;
      if (action.type === "move") {
        const target = occupied.get(action.to);
        const mover = occupied.get(action.from);
        if (target && target.owner && target.owner !== seat) rank += target.role === "master" ? 1e8 : 1e6;
        if (mover?.role === "master" && enemyTemples.includes(action.to)) rank += 1e8;
        if (action.reveal) rank += 1e4;
      }
      if (killers.includes(key)) rank += 1e5;
      return { action, key, rank };
    });
    scored.sort((a, b) => b.rank - a.rank);
    return scored;
  }

  private tick(): void {
    this.nodes++;
    if ((this.nodes & 255) === 0 && this.limits.now() > this.limits.deadline) throw ABORT;
  }

  private negamax(
    state: GameState,
    seat: Seat,
    depth: number,
    alpha: number,
    beta: number,
    ply: number,
  ): number {
    this.tick();
    const status = state.status;
    if (status.kind === "finished") {
      if (status.winner === null) return 0;
      return status.winner === seat ? WIN - ply : -(WIN - ply);
    }
    const key = positionKey(state, seat);
    // A position repeating along the line being searched goes round in a circle: call it even.
    if (this.path.has(key)) return 0;

    if (depth <= 0) {
      const { score, winsNow } = evaluate(state, seat);
      return winsNow ? WIN - ply - 1 : score;
    }

    const entry = this.table.get(key);
    if (entry && entry.depth >= depth) {
      if (entry.bound === "exact") return entry.score;
      if (entry.bound === "lower" && entry.score >= beta) return entry.score;
      if (entry.bound === "upper" && entry.score <= alpha) return entry.score;
    }

    const actions = playableActions(state, seat);
    if (actions.length === 0) return evaluate(state, seat).score;

    const startAlpha = alpha;
    let best = -Infinity;
    let bestKey: string | null = null;
    this.path.add(key);
    try {
      for (const { action, key: moveKey } of this.order(state, seat, actions, entry?.best ?? null, ply)) {
        const result = applyAction(state, seat, action);
        if (!result.ok) continue;
        const score = -this.negamax(result.state, otherSeat(seat), depth - 1, -beta, -alpha, ply + 1);
        if (score > best) {
          best = score;
          bestKey = moveKey;
        }
        if (score > alpha) alpha = score;
        if (alpha >= beta) {
          const killers = (this.killers[ply] ??= []);
          if (!killers.includes(moveKey)) {
            killers.unshift(moveKey);
            killers.length = Math.min(killers.length, 2);
          }
          this.history.set(moveKey, (this.history.get(moveKey) ?? 0) + depth * depth);
          break;
        }
      }
    } finally {
      this.path.delete(key);
    }
    if (best === -Infinity) return evaluate(state, seat).score;
    if (this.table.size > 400_000) this.table.clear();
    const bound: Bound = best <= startAlpha ? "upper" : best >= beta ? "lower" : "exact";
    this.table.set(key, { depth, score: best, bound, best: bestKey });
    return best;
  }

  /** One full search of the root to a fixed depth. Throws ABORT when time runs out. */
  private root(state: GameState, seat: Seat, depth: number, ordered: RootScore[]): RootScore[] {
    const out: RootScore[] = [];
    let alpha = -Infinity;
    this.path.add(positionKey(state, seat));
    try {
      for (const { action, key } of ordered) {
        const result = applyAction(state, seat, action);
        if (!result.ok) continue;
        const window = this.limits.scoreAll ? -Infinity : alpha;
        const score = -this.negamax(result.state, otherSeat(seat), depth - 1, -Infinity, -window, 1);
        out.push({ action, key, score });
        if (score > alpha) alpha = score;
      }
    } finally {
      this.path.clear();
    }
    // A stable sort keeps the earlier (previously better) move first among equal scores.
    return out.sort((a, b) => b.score - a.score);
  }

  /**
   * The line of play the last search expects from `state`: each side's best
   * move in turn, read back from the transposition table. Stops where the
   * table has no best move, the game ends, or after `plies` moves.
   */
  line(state: GameState, seat: Seat, plies: number): { seat: Seat; action: Action }[] {
    const out: { seat: Seat; action: Action }[] = [];
    let current = state;
    let toMove = seat;
    const seen = new Set<string>();
    for (let i = 0; i < plies && current.status.kind === "playing"; i++) {
      const key = positionKey(current, toMove);
      if (seen.has(key)) break;
      seen.add(key);
      const best = this.table.get(key)?.best;
      if (!best) break;
      const action = playableActions(current, toMove).find((a) => actionKey(a) === best);
      if (!action) break;
      const result = applyAction(current, toMove, action);
      if (!result.ok) break;
      out.push({ seat: toMove, action });
      current = result.state;
      toMove = current.status.kind === "playing" ? current.status.toMove : otherSeat(toMove);
    }
    // The search's last step only checks for a win on the spot without storing it: add that winning move.
    if (out.length < plies && current.status.kind === "playing") {
      const seat = current.status.toMove;
      for (const action of playableActions(current, seat)) {
        const result = applyAction(current, seat, action);
        if (result.ok && result.state.status.kind === "finished" && result.state.status.winner === seat) {
          out.push({ seat, action });
          break;
        }
      }
    }
    return out;
  }

  /**
   * Searches deeper and deeper until the time or depth limit, and returns the
   * root moves scored by the deepest search that finished.
   */
  search(state: GameState, seat: Seat, limits: SearchLimits): SearchResult {
    this.limits = limits;
    this.nodes = 0;
    this.killers = [];
    let ordered: RootScore[] = this.order(state, seat, playableActions(state, seat), null, 0).map((m) => ({
      action: m.action,
      key: m.key,
      score: 0,
    }));
    let finished: RootScore[] = [];
    let depth = 0;
    if (ordered.length <= 1) return { moves: ordered, depth: 0, nodes: 0 };
    for (let d = 1; d <= limits.maxDepth; d++) {
      try {
        finished = this.root(state, seat, d, ordered);
      } catch (error) {
        if (error !== ABORT) throw error;
        break;
      }
      depth = d;
      ordered = finished;
      const top = finished[0]?.score ?? 0;
      // A forced win or loss is already certain: looking further changes nothing.
      if (Math.abs(top) > WIN - 1000) break;
      if (limits.now() > limits.deadline) break;
    }
    return { moves: finished.length > 0 ? finished : ordered, depth, nodes: this.nodes };
  }
}
