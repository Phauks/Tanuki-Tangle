import { applyAction, legalActions, otherSeat } from "@game/rules";
import type { Action, CellId, GameState, Seat } from "@game/rules";
import { WIN } from "./evaluate";
import { Searcher, actionKey, playableActions } from "./search";
import type { RootScore } from "./search";

/**
 * Game review: after a game, look at every move with the search and say how
 * good it was, the way chess sites do it.
 *
 * - Each position is searched with every move scored exactly, so the move that
 *   was played can be compared with the best one.
 * - Scores (in evaluation points, a Student is worth 100) become a win chance
 *   with the logistic curve Lichess publishes for centipawns
 *   (https://lichess.org/page/accuracy): Win% = 50 + 50 * (2 / (1 + exp(-0.00368208 * points)) - 1).
 * - How much win chance a move gave away picks its label. The bands are Chess.com's
 *   "expected points lost" table (0.02 / 0.05 / 0.10 / 0.20, here on a 0-100 scale), from
 *   https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc.
 * - Each move's accuracy, and each player's accuracy over the game, use Lichess's
 *   published accuracy formula and its mix of a volatility-weighted mean and a
 *   harmonic mean (same Lichess page; window and weight bounds from its source,
 *   lila modules/analyse AccuracyPercent.scala).
 *
 * Great, Brilliant and Miss have no published formula; the rules for them here
 * are this project's own reading of Chess.com's descriptions, written out on
 * `classify`.
 *
 * The review looks at the full game state, hidden Ninjas and the deck included:
 * it judges with hindsight, which a player at the table could not have.
 */

export type MoveClass =
  | "brilliant"
  | "great"
  | "best"
  | "excellent"
  | "good"
  | "inaccuracy"
  | "mistake"
  | "miss"
  | "blunder"
  | "forced";

/** Every label, best first, for legends and tallies. */
export const MOVE_CLASSES: readonly MoveClass[] = [
  "brilliant",
  "great",
  "best",
  "excellent",
  "good",
  "forced",
  "inaccuracy",
  "mistake",
  "miss",
  "blunder",
];

/** Labels that mark a turning point worth stopping at. */
export const KEY_CLASSES: readonly MoveClass[] = [
  "brilliant",
  "great",
  "inaccuracy",
  "mistake",
  "miss",
  "blunder",
];

export interface MoveReview {
  /** Which recorded action this is, counted from 0. */
  index: number;
  seat: Seat;
  /** Null for actions that are not moves: setup picks and resigning. */
  kind: MoveClass | null;
  /** The move the search liked best, when it differs from the one played. */
  best: Action | null;
  /** Scores for the player who moved: the best move's and the played move's. */
  bestScore: number;
  playedScore: number;
  /** The mover's win chance (0-100) with the best move, and with the move played. */
  winBest: number;
  winPlayed: number;
  /** Red's win chance (0-100) after this action, for the game graph. */
  redWin: number;
  /** 0-100. Null for non-moves. */
  accuracy: number | null;
  /**
   * A forced finish the search found after the played move, in the mover's own
   * turns (positive: the mover wins) or the other side's turns (negative: the mover loses).
   */
  finish: number | null;
  /** The same for the best move, so a missed forced win can be pointed out. */
  bestFinish: number | null;
  /** How many single moves ahead the search looked. */
  depth: number;
  /**
   * The play the search expects after the move that was played: each side's
   * best reply in turn, a few moves long. The coach notes read it to say what
   * the move leads to.
   */
  line: { seat: Seat; action: Action }[];
  /** The better move followed by the play expected after it. Empty when the played move was as good. */
  bestLine: { seat: Seat; action: Action }[];
  /** The mover's win chance with the next best move, when this one was the best. */
  winSecond: number | null;
  /**
   * What the label was worked out from, apart from the move before. Kept so
   * moves can be searched out of order (several at once) and labelled in order
   * afterwards with `settleReview`. Null for actions that are not moves.
   */
  basis: ClassifyBasis | null;
  /** True for a non-move that does not end the game: it keeps the chance from the move before. */
  carries: boolean;
}

/** The parts of a label that come from this move's own search. */
export interface ClassifyBasis {
  lost: number;
  onlyMove: boolean;
  isBest: boolean;
  secondLost: number | null;
  winBest: number;
  winPlayed: number;
  sacrifice: boolean;
  /** The best move forced a win and the played one did not. */
  missedWin?: boolean;
}

/** How many moves of expected play a review keeps. */
const LINE_PLIES = 6;

export interface ReviewOptions {
  /** Most thinking time per move, in milliseconds (default 1500). */
  thinkMs?: number;
  /** How many single moves ahead to look (default 5). The same depth everywhere gives the same review on every device. */
  maxDepth?: number;
  now?: () => number;
}

const SLOPE = 0.00368208;

function defaultNow(): number {
  const perf = (globalThis as { performance?: { now(): number } }).performance;
  return perf ? perf.now() : Date.now();
}

/** A forced result? Then the number of plies until it, otherwise null. */
function pliesToFinish(score: number): number | null {
  if (Math.abs(score) < WIN - 1000) return null;
  return WIN - Math.abs(score);
}

/** A score for the side it belongs to, as a win chance from 0 to 100. */
export function winChance(score: number): number {
  if (score >= WIN - 1000) return 100;
  if (score <= -(WIN - 1000)) return 0;
  return 50 + 50 * (2 / (1 + Math.exp(-SLOPE * score)) - 1);
}

/** Lichess's move accuracy from the mover's win chance before and after the move. */
export function moveAccuracy(winBefore: number, winAfter: number): number {
  if (winAfter >= winBefore) return 100;
  const lost = winBefore - winAfter;
  const raw = 103.1668 * Math.exp(-0.04354 * lost) - 3.1669;
  // Lichess adds 1 as an allowance for imperfect analysis.
  return Math.max(0, Math.min(100, raw + 1));
}

/**
 * Forced finishes in the mover's terms: from the root of a search, a win found
 * at ply p takes ceil(p / 2) of the mover's turns; a loss at ply p takes p / 2
 * of the other side's turns.
 */
function finishTurns(score: number): number | null {
  const plies = pliesToFinish(score);
  if (plies === null) return null;
  return score > 0 ? Math.ceil(plies / 2) : -Math.max(1, Math.floor(plies / 2));
}

interface Scored {
  moves: RootScore[];
  depth: number;
  searcher: Searcher | null;
}

function scoreRoot(state: GameState, seat: Seat, options: Required<ReviewOptions>): Scored {
  const now = options.now;
  const searcher = new Searcher();
  const result = searcher.search(state, seat, {
    maxDepth: options.maxDepth,
    deadline: now() + options.thinkMs,
    now,
    scoreAll: true,
  });
  if (result.moves.length > 1 || result.moves.length === 0) return { ...result, searcher };
  // One move only: the search does not score it, so score it through the reply.
  const only = result.moves[0] as RootScore;
  return {
    moves: [{ ...only, score: scoreAfter(state, seat, only.action, options) }],
    depth: 1,
    searcher: null,
  };
}

/** The score, for `seat`, of playing `action`: search the position after it from the other side. */
function scoreAfter(state: GameState, seat: Seat, action: Action, options: Required<ReviewOptions>): number {
  const result = applyAction(state, seat, action);
  if (!result.ok) return -WIN;
  const after = result.state;
  if (after.status.kind === "finished") {
    if (after.status.winner === null) return 0;
    return after.status.winner === seat ? WIN - 1 : -(WIN - 1);
  }
  const next = after.status.kind === "playing" ? after.status.toMove : otherSeat(seat);
  const reply = new Searcher().search(after, next, {
    maxDepth: Math.max(1, options.maxDepth - 1),
    deadline: options.now() + options.thinkMs / 2,
    now: options.now,
    scoreAll: false,
  });
  const top = reply.moves[0]?.score ?? 0;
  // A mate score seen one ply deeper is one ply further away from the root.
  const adjusted = Math.abs(top) >= WIN - 1000 ? top - Math.sign(top) : top;
  return next === seat ? adjusted : -adjusted;
}

/**
 * True when the piece the move put down can be taken on the very next turn and
 * cannot be taken back: a real offer of material, not a defended piece.
 */
function leftHanging(after: GameState, seat: Seat, landed: CellId): boolean {
  if (after.status.kind !== "playing") return false;
  const enemy = otherSeat(seat);
  for (const take of legalActions(after, enemy)) {
    if (take.type !== "move" || take.to !== landed) continue;
    const taken = applyAction(after, enemy, take);
    if (!taken.ok) continue;
    const back = taken.state;
    if (back.status.kind !== "playing") continue;
    const recapture = legalActions(back, seat).some((a) => a.type === "move" && a.to === landed);
    if (!recapture) return true;
  }
  return false;
}

/**
 * Puts a label on a move from how much win chance it gave away (`lost`, 0-100):
 *
 * - forced: the only legal move.
 * - best: the search's top choice, or as good as it.
 * - excellent / good / inaccuracy / mistake / blunder: under 2, 5, 10, 20 and 20 or more
 *   points lost, Chess.com's bands.
 * - great: the best move when every other move would have lost 20 points or more
 *   and left the mover short of a clear win (under 70): finding the only good move.
 * - brilliant: a best move that leaves a Student where it can be taken next turn
 *   and not taken back, without taking anything itself (a sacrifice), and still stands at least even
 *   (45 or more) after it.
 * - Neither great nor brilliant goes to a player already winning easily: 90 or more
 *   before the move, as Chess.com also withholds them then.
 * - miss: a forced win was there and the move let it go, or the other side's last
 *   move was a mistake or worse and this one gave away 5 points or more of that
 *   chance without being a blunder.
 */
export function classify(
  input: ClassifyBasis & {
    /** The mover's chance before this move, as the review of the move before saw it. */
    winBefore: number;
    punishable: boolean;
  },
): MoveClass {
  const { lost } = input;
  if (input.onlyMove) return "forced";
  if (input.isBest || lost <= 0.5) {
    // Neither label goes to a player who was already winning easily.
    const decided = input.winBefore >= 90 || (input.winBest >= 99.5 && input.winBefore >= 75);
    if (input.sacrifice && !decided && input.winPlayed >= 45) return "brilliant";
    if (
      !decided &&
      input.isBest &&
      input.secondLost !== null &&
      input.secondLost >= 20 &&
      input.winBest - input.secondLost < 70 &&
      input.winPlayed >= 25
    )
      return "great";
    return "best";
  }
  if (lost < 2) return "excellent";
  if (lost < 5) return "good";
  if (input.missedWin || (input.punishable && lost < 20)) return "miss";
  if (lost < 10) return "inaccuracy";
  if (lost < 20) return "mistake";
  return "blunder";
}

/**
 * Reviews one action: `before` is the full state it was played in. Pass the
 * review of the action just before, so a failure to punish it can be noticed.
 */
export function reviewMove(
  before: GameState,
  index: number,
  seat: Seat,
  played: Action,
  previous: MoveReview | null,
  options: ReviewOptions = {},
): MoveReview {
  const opts: Required<ReviewOptions> = {
    thinkMs: options.thinkMs ?? 1500,
    maxDepth: options.maxDepth ?? 5,
    now: options.now ?? defaultNow,
  };
  const after = applyAction(before, seat, played);
  const afterState = after.ok ? after.state : before;
  const redAfter = (moverWin: number): number => (seat === "red" ? moverWin : 100 - moverWin);
  const finished = (): number | null => {
    if (afterState.status.kind !== "finished") return null;
    if (afterState.status.winner === null) return 50;
    return afterState.status.winner === "red" ? 100 : 0;
  };

  const isMove = (played.type === "move" || played.type === "pass") && before.status.kind === "playing";
  if (!isMove) {
    const carried = previous?.redWin ?? 50;
    return {
      index,
      seat,
      kind: null,
      best: null,
      bestScore: 0,
      playedScore: 0,
      winBest: 50,
      winPlayed: 50,
      redWin: finished() ?? carried,
      accuracy: null,
      finish: null,
      bestFinish: null,
      depth: 0,
      line: [],
      bestLine: [],
      winSecond: null,
      basis: null,
      carries: finished() === null,
    };
  }

  const { moves, depth, searcher } = scoreRoot(before, seat, opts);
  const key = actionKey(played);
  const top = moves[0];
  const found = moves.find((m) => m.key === key);
  const playedScore = found ? found.score : scoreAfter(before, seat, played, opts);
  const bestScore = top ? Math.max(top.score, playedScore) : playedScore;
  const winBest = winChance(bestScore);
  const winPlayed = winChance(playedScore);
  const lost = Math.max(0, winBest - winPlayed);
  const isBest = !top || top.key === key || playedScore >= bestScore;
  const second = moves.find((m) => m.key !== key);
  const secondLost = isBest && second ? Math.max(0, winBest - winChance(second.score)) : null;

  let sacrifice = false;
  if (after.ok && played.type === "move") {
    const took = after.events.some((e) => e.type === "piece-captured");
    const mover = before.pieces.find((p) => p.cell === played.from);
    sacrifice = !took && mover?.role === "student" && leftHanging(afterState, seat, played.to);
  }
  const onlyMove = playableActions(before, seat).length <= 1;
  const missedWin =
    lost >= 5 && pliesToFinish(bestScore) !== null && bestScore > 0 && playedScore < bestScore;
  const basis: ClassifyBasis = {
    lost,
    onlyMove,
    isBest,
    secondLost,
    winBest,
    winPlayed,
    sacrifice,
    missedWin,
  };
  const best = isBest || lost <= 0.5 || !top ? null : top.action;
  /** The expected play after `action`, read from this search. */
  const lineAfter = (action: Action): { seat: Seat; action: Action }[] => {
    const result = applyAction(before, seat, action);
    if (!result.ok || !searcher || result.state.status.kind !== "playing") return [];
    return searcher.line(result.state, result.state.status.toMove, LINE_PLIES);
  };
  return settleReview(
    {
      index,
      seat,
      kind: null,
      basis,
      carries: false,
      best,
      line: lineAfter(played),
      bestLine: best ? [{ seat, action: best }, ...lineAfter(best).slice(0, LINE_PLIES - 1)] : [],
      winSecond: isBest && second ? winChance(second.score) : null,
      bestScore,
      playedScore,
      winBest,
      winPlayed,
      redWin: finished() ?? redAfter(winPlayed),
      accuracy: moveAccuracy(winBest, winPlayed),
      finish: finishTurns(playedScore),
      bestFinish: isBest || lost <= 0.5 ? null : finishTurns(bestScore),
      depth,
    },
    previous,
  );
}

/**
 * Finishes a review with the review of the action just before it: the label
 * (a failure to punish a mistake, or a player already winning easily, depends
 * on the move before) and, for a non-move, the chance it keeps. Moves searched
 * out of order are settled here in order.
 */
export function settleReview(review: MoveReview, previous: MoveReview | null): MoveReview {
  if (!review.basis) {
    return review.carries ? { ...review, redWin: previous?.redWin ?? 50 } : review;
  }
  const seat = review.seat;
  const winBefore = previous ? (seat === "red" ? previous.redWin : 100 - previous.redWin) : 50;
  const punishable =
    previous !== null &&
    previous.seat !== seat &&
    (previous.kind === "mistake" || previous.kind === "blunder");
  return {
    ...review,
    kind: classify({ ...review.basis, winBefore, punishable }),
  };
}

/** A review's view of Red's chance in the position its move was played in. */
function redBefore(r: MoveReview): number | null {
  if (r.kind === null) return null;
  return r.seat === "red" ? r.winBest : 100 - r.winBest;
}

/**
 * Red's win chance at every step, for the game graph and the bar beside the
 * board: index 0 is the start, index i is after action i - 1 (as far as the
 * reviews reach). Each position between two moves is looked at twice, once as
 * the result of one player's move and once as the next player's starting
 * point. A search that stops after an odd or an even number of moves favours
 * one side a little, so the two looks lean opposite ways; the graph shows
 * their average, which keeps it from zigzagging from move to move.
 */
export function winCurve(reviews: readonly (MoveReview | undefined)[]): number[] {
  const first = reviews[0];
  const out = [first ? (redBefore(first) ?? 50) : 50];
  for (let i = 0; i < reviews.length; i++) {
    const r = reviews[i];
    if (!r) break;
    const next = reviews[i + 1];
    const settled = r.redWin === 0 || r.redWin === 100 || (r.redWin === 50 && r.kind === null);
    const second = next ? redBefore(next) : null;
    out.push(settled || second === null || r.kind === null ? r.redWin : (r.redWin + second) / 2);
  }
  return out;
}

function mean(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
}

function standardDeviation(values: number[]): number {
  const m = mean(values);
  return Math.sqrt(mean(values.map((v) => (v - m) ** 2)));
}

/**
 * One player's accuracy over the game, Lichess's way: the mean of a
 * volatility-weighted mean and a harmonic mean of that player's move accuracies.
 * Volatility is the spread of the win chance over a sliding window of moves, so
 * a slip in a sharp position weighs more than one in a quiet one. Null when the
 * player made no moves.
 */
export function playerAccuracy(reviews: MoveReview[], seat: Seat): number | null {
  const moves = reviews.filter((r) => r.accuracy !== null);
  if (!moves.some((r) => r.seat === seat)) return null;
  // Red's win chance before each move and after the last one.
  const curve = winCurve(moves);
  const windowSize = Math.max(2, Math.min(8, Math.floor(moves.length / 10)));
  // As Lichess builds them: the first window repeated (size - 2) times, then every sliding window.
  const first = curve.slice(0, windowSize);
  const windows = [
    ...Array.from({ length: Math.max(0, Math.min(windowSize, curve.length) - 2) }, () => first),
    ...Array.from({ length: Math.max(0, curve.length - windowSize + 1) }, (_, i) =>
      curve.slice(i, i + windowSize),
    ),
  ];
  const weights = moves.map((_, i) => Math.max(0.5, Math.min(12, standardDeviation(windows[i] ?? first))));
  let weighted = 0;
  let weightTotal = 0;
  let harmonic = 0;
  let count = 0;
  moves.forEach((r, i) => {
    if (r.seat !== seat || r.accuracy === null) return;
    const w = weights[i] as number;
    weighted += r.accuracy * w;
    weightTotal += w;
    harmonic += 1 / Math.max(r.accuracy, 1);
    count++;
  });
  if (count === 0) return null;
  const weightedMean = weighted / weightTotal;
  const harmonicMean = count / harmonic;
  return (weightedMean + harmonicMean) / 2;
}

/** How many of a player's moves got each label. */
export function tally(reviews: MoveReview[], seat: Seat): Record<MoveClass, number> {
  const out = Object.fromEntries(MOVE_CLASSES.map((c) => [c, 0])) as Record<MoveClass, number>;
  for (const r of reviews) if (r.seat === seat && r.kind) out[r.kind]++;
  return out;
}
