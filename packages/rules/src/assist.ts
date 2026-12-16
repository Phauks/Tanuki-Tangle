/**
 * Assist: for each move a player can make now, whether it ends the game at
 * once (a win) or lets an opponent end it for them on the very next move (a
 * Master left open to capture, a temple left open, a hill about to be held,
 * or any other way the rules end a game). It plays each move and each reply
 * through the engine, so every win condition counts.
 *
 * Give it what the player may see (`viewFor`), so hidden pieces and cards
 * stay hidden: Assist only knows what the player knows.
 */
import { applyAction, legalActions } from "./engine";
import { isInGame, sameSide, winnersOf } from "./seats";
import type { Action, ActionResult, GameState, Seat, WinReason } from "./types";

export type AssistOutcome =
  | { kind: "wins"; reason: WinReason }
  | {
      kind: "loses";
      reason: WinReason;
      /** The opponent who would end it. */
      by: Seat;
      /** That opponent's winning reply, or null when the move loses by itself. */
      reply: Action | null;
    };

export interface AssistMark {
  action: Action;
  outcome: AssistOutcome;
}

/** How the result of `seat`'s or a reply's move ended things for `seat`, if it did. */
function endFor(result: Extract<ActionResult, { ok: true }>, seat: Seat, mover: Seat): AssistOutcome | null {
  const after = result.state;
  if (after.status.kind === "finished") {
    const winners = winnersOf(after.status);
    if (winners.includes(seat)) return mover === seat ? { kind: "wins", reason: after.status.reason } : null;
    const by = after.status.winner ?? mover;
    return { kind: "loses", reason: after.status.reason, by, reply: null };
  }
  // In a game of three or more, a player can be put out while the game goes on.
  if (!isInGame(after, seat)) {
    const out = result.events.find((e) => e.type === "seat-out" && e.seat === seat);
    const reason = out?.type === "seat-out" ? out.reason : "captured-master";
    return { kind: "loses", reason, by: mover, reply: null };
  }
  return null;
}

/** The moves of `seat` (in `state`, a position they may see) that win at once, or let the next player win. */
export function assistMoves(state: GameState, seat: Seat): AssistMark[] {
  if (state.status.kind !== "playing" || state.status.toMove !== seat) return [];
  const marks: AssistMark[] = [];
  for (const action of legalActions(state, seat)) {
    if (action.type !== "move" && action.type !== "pass") continue;
    const result = applyAction(state, seat, action);
    if (!result.ok) continue;
    const now = endFor(result, seat, seat);
    if (now) {
      marks.push({ action, outcome: now });
      continue;
    }
    const after = result.state;
    if (after.status.kind !== "playing") continue;
    const next = after.status.toMove;
    if (sameSide(after, seat, next)) continue;
    for (const reply of legalActions(after, next)) {
      if (reply.type === "resign") continue;
      const answered = applyAction(after, next, reply);
      if (!answered.ok) continue;
      const end = endFor(answered, seat, next);
      if (end?.kind === "loses") {
        marks.push({ action, outcome: { ...end, by: next, reply } });
        break;
      }
    }
  }
  return marks;
}
