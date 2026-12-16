import { applyAction, legalActions, otherSeat } from "@game/rules";
import type { Action, CardId, GameEvent, GameState, Piece, Seat } from "@game/rules";
import type { MoveReview } from "@game/opponent";

/**
 * Why a move was good or bad, worked out from the position and the play the
 * review expects after it. These are facts, not words: the review panel turns
 * each one into a sentence in the current language.
 */
export type Reason =
  /** The move took a piece. */
  | { kind: "takes"; owner: Seat; role: PieceRole }
  /** The move ended the game. */
  | { kind: "wins"; how: WinHow }
  /** The other side could have taken this piece; after the move it can't. */
  | { kind: "escapes"; role: PieceRole }
  /** The other side's expected answer takes one of the mover's pieces, with this card. */
  | { kind: "leavesOpen"; role: PieceRole; card: CardId }
  /** The card just played goes to the other side, who uses it two turns later. */
  | { kind: "handsCard"; card: CardId; takes: PieceRole | null; wins: WinHow | null }
  /** The expected play ends with the other side winning, this way. */
  | { kind: "loses"; how: WinHow; card: CardId | null; turns: number | null }
  /** Over the expected play, pieces taken minus pieces lost (Students count 1, a Master ends the game). */
  | { kind: "material"; net: number }
  /** What the better move does. */
  | { kind: "betterTakes"; role: PieceRole }
  | { kind: "betterWins"; how: WinHow }
  /** The better move comes out this many pieces ahead of the played one over the expected play. */
  | { kind: "betterMaterial"; diff: number }
  /** The better move avoids the loss the played one walks into. */
  | { kind: "betterSafe"; how: WinHow }
  /** For a best move: how much worse the next best move would have been. */
  | { kind: "nextBest"; chance: number };

export type WinHow = "capture" | "temple" | "hill";
type PieceRole = Piece["role"];

interface Step {
  seat: Seat;
  action: Action;
  events: GameEvent[];
  before: GameState;
  after: GameState;
}

/** Plays a line of moves from a state, keeping each step. Stops at the first refused move. */
function play(start: GameState, line: { seat: Seat; action: Action }[]): Step[] {
  const out: Step[] = [];
  let state = start;
  for (const { seat, action } of line) {
    const result = applyAction(state, seat, action);
    if (!result.ok) break;
    out.push({ seat, action, events: result.events, before: state, after: result.state });
    state = result.state;
  }
  return out;
}

/** Pieces a step captured, by whose they were and what they were. */
function captures(step: Step): { owner: Seat; role: PieceRole }[] {
  const out: { owner: Seat; role: PieceRole }[] = [];
  for (const e of step.events) {
    if (e.type !== "piece-captured") continue;
    const piece = step.before.pieces.find((p) => p.id === e.piece);
    if (piece?.owner) out.push({ owner: piece.owner, role: piece.role });
  }
  return out;
}

function winOf(step: Step): { winner: Seat; how: WinHow } | null {
  const status = step.after.status;
  if (status.kind !== "finished" || !status.winner) return null;
  const how: WinHow | null =
    status.reason === "captured-master"
      ? "capture"
      : status.reason === "reached-temple"
        ? "temple"
        : status.reason === "held-hill"
          ? "hill"
          : null;
  return how ? { winner: status.winner, how } : null;
}

function cardOf(action: Action): CardId | null {
  return action.type === "move" || action.type === "pass" ? action.card : null;
}

/** Students taken minus Students lost for `seat` over some steps. */
function net(steps: Step[], seat: Seat): number {
  let total = 0;
  for (const step of steps)
    for (const c of captures(step)) if (c.role === "student") total += c.owner === seat ? -1 : 1;
  return total;
}

/** Cells of `seat`'s pieces that the other side could take if it were its turn. */
function threatened(state: GameState, seat: Seat): Set<string> {
  if (state.status.kind !== "playing") return new Set();
  const enemy = otherSeat(seat);
  const asEnemy: GameState = { ...state, status: { kind: "playing", toMove: enemy } };
  const mine = new Set(state.pieces.filter((p) => p.owner === seat).map((p) => p.cell));
  const out = new Set<string>();
  for (const a of legalActions(asEnemy, enemy)) if (a.type === "move" && mine.has(a.to)) out.add(a.to);
  return out;
}

/**
 * The reasons behind one reviewed move. `before` is the full state the move
 * was played in.
 */
export function explainMove(before: GameState, seat: Seat, played: Action, review: MoveReview): Reason[] {
  const out: Reason[] = [];
  const enemy = otherSeat(seat);
  const [first] = play(before, [{ seat, action: played }]);
  if (!first) return out;

  // What the move itself did.
  const win = winOf(first);
  for (const c of captures(first))
    if (c.owner !== seat && !(win && c.role === "master")) out.push({ kind: "takes", ...c });
  if (win?.winner === seat) {
    out.push({ kind: "wins", how: win.how });
    return out;
  }

  // A piece that was under attack and no longer is.
  if (played.type === "move") {
    const danger = threatened(before, seat);
    const moved = before.pieces.find((p) => p.cell === played.from);
    if (moved && danger.has(played.from) && !threatened(first.after, seat).has(played.to))
      out.push({ kind: "escapes", role: moved.role });
  }

  // What the expected answers do.
  const line = play(first.after, review.line);
  const usedCard = cardOf(played);
  const reply = line[0];
  const lineWin = line.map(winOf).find((w) => w !== null) ?? null;
  if (reply && reply.seat === enemy) {
    const taken = captures(reply).find((c) => c.owner === seat);
    if (taken && !winOf(reply)) {
      const card = cardOf(reply.action);
      if (card) out.push({ kind: "leavesOpen", role: taken.role, card });
    }
  }
  // The card played sits out one turn, then the other side holds it: their second answer.
  const second = line[2];
  if (usedCard && second && second.seat === enemy && cardOf(second.action) === usedCard) {
    const taken = captures(second).find((c) => c.owner === seat) ?? null;
    const won = winOf(second);
    if (taken || won?.winner === enemy)
      out.push({
        kind: "handsCard",
        card: usedCard,
        takes: won ? null : (taken?.role ?? null),
        wins: won?.winner === enemy ? won.how : null,
      });
  }
  if (lineWin?.winner === enemy && !out.some((r) => r.kind === "handsCard" && r.wins)) {
    const last = line.find((s) => winOf(s) !== null);
    const turns = review.finish !== null && review.finish < 0 ? -review.finish : null;
    out.push({ kind: "loses", how: lineWin.how, card: last ? cardOf(last.action) : null, turns });
  }
  const playedNet = net([first, ...line], seat);
  // The balance over the whole expected line, when single captures above don't already tell it.
  const told = out.filter(
    (r) => r.kind === "takes" || r.kind === "leavesOpen" || (r.kind === "handsCard" && r.takes),
  ).length;
  if (!lineWin && playedNet !== 0 && (told === 0 || Math.abs(playedNet) >= 2))
    out.push({ kind: "material", net: playedNet });

  // What the better move would have done.
  if (review.bestLine.length > 0) {
    const bestSteps = play(before, review.bestLine);
    const head = bestSteps[0];
    if (head) {
      const bestWin = bestSteps.map(winOf).find((w) => w !== null) ?? null;
      const took = captures(head).find((c) => c.owner === enemy && c.role !== "master");
      if (bestWin?.winner === seat) out.push({ kind: "betterWins", how: bestWin.how });
      else if (took) out.push({ kind: "betterTakes", role: took.role });
      const diff = net(bestSteps, seat) - playedNet;
      if (lineWin?.winner === enemy && bestWin?.winner !== enemy)
        out.push({ kind: "betterSafe", how: lineWin.how });
      else if (bestWin?.winner !== seat && diff > 0) out.push({ kind: "betterMaterial", diff });
    }
  }

  if (review.winSecond !== null && review.kind && ["great", "best", "brilliant"].includes(review.kind)) {
    const gap = review.winPlayed - review.winSecond;
    if (gap >= 10) out.push({ kind: "nextBest", chance: review.winSecond });
  }
  return out;
}
