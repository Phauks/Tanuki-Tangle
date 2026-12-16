/**
 * The computer opponent. Give it what one seat may see (a view from `viewFor`)
 * and a difficulty level, and it returns an action for that seat.
 *
 *   const view = viewFor(state, "blue");
 *   const { action } = chooseAction(view, "blue", { level: "hard", seed: 42 });
 *
 * It is plain synchronous TypeScript with a time limit, so the browser runs it
 * in a Web Worker and the match server could run it in a Durable Object.
 */
import { chooseBotAction, otherSeat, seatsOf } from "@game/rules";
import type { Action, GameState, Seat } from "@game/rules";
import { cardValue } from "./evaluate";
import { LEVELS } from "./levels";
import type { Level, LevelId } from "./levels";
import { Searcher, playableActions } from "./search";
import type { RootScore } from "./search";

export { LEVELS, LEVEL_ORDER, isLevelId } from "./levels";
export type { Level, LevelId } from "./levels";
export { evaluate, boardFacts, cardValue, WIN } from "./evaluate";
export { Searcher, actionKey, playableActions, positionKey } from "./search";

export interface ChooseOptions {
  level: LevelId | Level;
  /** Seed for the level's randomness. The same seed, position and level give the same choice when time allows. */
  seed?: number;
  /** Clock in milliseconds. Defaults to performance.now, or Date.now where that is missing. */
  now?: () => number;
  /** Multiplies the level's thinking time; tests use small values. */
  timeScale?: number;
}

export interface Choice {
  action: Action | null;
  /** How the choice was made, for logs and tests. */
  reason: "only-move" | "search" | "slip" | "setup" | "simple" | "none";
  depth: number;
  nodes: number;
  score: number;
}

function defaultNow(): number {
  const perf = (globalThis as { performance?: { now(): number } }).performance;
  return perf ? perf.now() : Date.now();
}

/** mulberry32: a small seeded random generator. */
function randomFrom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(items: T[], random: () => number): T {
  return items[Math.min(items.length - 1, Math.floor(random() * items.length))] as T;
}

/** Setup choices: which Student hides the Ninja, and draft picks. */
function setupChoice(view: GameState, seat: Seat, actions: Action[], random: () => number): Action {
  const picks = actions.filter((a): a is Extract<Action, { type: "draft-pick" }> => a.type === "draft-pick");
  if (picks.length > 0) {
    // Take the card that moves best; on a tie, the first one.
    let best = picks[0] as Action;
    let bestValue = -Infinity;
    for (const a of picks) {
      const card = view.cards[a.card];
      const value = card ? cardValue(card) + random() : -Infinity;
      if (value > bestValue) {
        bestValue = value;
        best = a;
      }
    }
    return best;
  }
  // A hidden Ninja is best chosen at random, so the other player can't guess it.
  return pick(actions, random);
}

/**
 * Hidden information. In OniKage the other side's Ninja is secret until it is
 * revealed, so the view has no Ninja for it. The opponent guesses: it fills the
 * secret in with a few different Students, searches each guess as if it were
 * the truth, and lets the guesses vote. This is perfect-information Monte Carlo
 * sampling (Long and others, AAAI 2010,
 * https://ojs.aaai.org/index.php/AAAI/article/view/7562), with the votes combined
 * as in ensemble determinization (Cowling, Ward and Powley 2012,
 * https://eprints.whiterose.ac.uk/75050/).
 */
function guesses(view: GameState, seat: Seat, count: number, random: () => number): GameState[] {
  const o = view.modules.onikage;
  const enemy = otherSeat(seat);
  if (!o || o.revealed[enemy] || o.ninja[enemy] !== null) return [view];
  const students = view.pieces.filter((p) => p.owner === enemy && p.role === "student").map((p) => p.id);
  if (students.length === 0) return [view];
  const chosen: string[] = [];
  const pool = students.slice();
  while (chosen.length < count && pool.length > 0) {
    chosen.push(pool.splice(Math.floor(random() * pool.length), 1)[0] as string);
  }
  return chosen.map((id) => ({
    ...view,
    modules: { ...view.modules, onikage: { ...o, ninja: { ...o.ninja, [enemy]: id } } },
  }));
}

/** Picks among scored moves: the best at temperature 0, otherwise weighted by a softmax of the scores. */
function pickScored(moves: RootScore[], temperature: number, random: () => number): RootScore {
  const best = moves[0] as RootScore;
  if (temperature <= 0 || moves.length === 1) return best;
  const weights = moves.map((m) => Math.exp((m.score - best.score) / temperature));
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = random() * total;
  for (let i = 0; i < moves.length; i++) {
    roll -= weights[i] as number;
    if (roll <= 0) return moves[i] as RootScore;
  }
  return best;
}

/**
 * Chooses an action for `seat`. Pass a view (`viewFor(state, seat)`) so the
 * opponent sees no more than a person in that seat would. Returns a null action
 * when the seat has nothing to do. It never resigns.
 */
export function chooseAction(view: GameState, seat: Seat, options: ChooseOptions): Choice {
  const level: Level = typeof options.level === "string" ? LEVELS[options.level] : options.level;
  const random = randomFrom(options.seed ?? Math.floor(Math.random() * 2 ** 32));
  const now = options.now ?? defaultNow;
  const actions = playableActions(view, seat);
  const none: Choice = { action: null, reason: "none", depth: 0, nodes: 0, score: 0 };
  if (actions.length === 0) return none;
  if (view.status.kind === "setup")
    return { ...none, action: setupChoice(view, seat, actions, random), reason: "setup" };
  if (actions.length === 1) return { ...none, action: actions[0] as Action, reason: "only-move" };
  if (level.slipChance > 0 && random() < level.slipChance)
    return { ...none, action: pick(actions, random), reason: "slip" };
  // The search reads the game as two sides taking turns. Until it learns games
  // of three or four players, those get the simple player from the rules
  // package: take a win, dodge a loss on the next turn, prefer captures.
  if (seatsOf(view).length > 2)
    return {
      ...none,
      action: chooseBotAction(view, seat, random()) ?? pick(actions, random),
      reason: "simple",
    };

  const worlds = guesses(view, seat, level.samples, random);
  const budget = (level.thinkMs * (options.timeScale ?? 1)) / worlds.length;
  const scoreAll = level.temperature > 0;
  const votes = new Map<string, { move: RootScore; votes: number; total: number }>();
  let depth = Infinity;
  let nodes = 0;
  let chosen: RootScore | null = null;
  for (const world of worlds) {
    const result = new Searcher().search(world, seat, {
      maxDepth: level.maxDepth,
      deadline: now() + budget,
      now,
      scoreAll,
    });
    depth = Math.min(depth, result.depth);
    nodes += result.nodes;
    if (worlds.length === 1) {
      chosen = pickScored(result.moves, level.temperature, random);
      break;
    }
    // Each guess votes for the move it would pick; scores break ties.
    const pickHere = pickScored(result.moves, level.temperature, random);
    for (const m of result.moves) {
      const v = votes.get(m.key) ?? { move: m, votes: 0, total: 0 };
      v.total += m.score;
      if (m.key === pickHere.key) v.votes++;
      votes.set(m.key, v);
    }
  }
  if (!chosen) {
    let best: { move: RootScore; votes: number; total: number } | null = null;
    for (const v of votes.values())
      if (!best || v.votes > best.votes || (v.votes === best.votes && v.total > best.total)) best = v;
    chosen = best?.move ?? null;
  }
  if (!chosen) return { ...none, action: pick(actions, random), reason: "slip" };
  return {
    action: chosen.action,
    reason: "search",
    depth: Number.isFinite(depth) ? depth : 0,
    nodes,
    score: chosen.score,
  };
}
export {
  KEY_CLASSES,
  MOVE_CLASSES,
  classify,
  moveAccuracy,
  playerAccuracy,
  reviewMove,
  settleReview,
  tally,
  winChance,
  winCurve,
} from "./review";
export type { ClassifyBasis, MoveClass, MoveReview, ReviewOptions } from "./review";
