import { applyAction, legalActions } from "./engine";
import { winnersOf } from "./seats";
import type { Action, GameState, Seat } from "./types";

/**
 * A very simple computer opponent for testing and solo play. It takes a winning
 * move when it has one, avoids moves that let the next player win (or put it
 * out) on their turn, prefers captures, and otherwise picks at random. Works
 * for any number of players. `roll` is a number in [0, 1).
 */
export function chooseBotAction(state: GameState, seat: Seat, roll: number): Action | null {
  const options = legalActions(state, seat);
  if (options.length === 0) return null;
  const scored = options.map((action) => {
    const result = applyAction(state, seat, action);
    if (!result.ok) return { action, score: -1000 };
    const after = result.state;
    if (after.status.kind === "finished")
      return { action, score: winnersOf(after.status).includes(seat) ? 1000 : -1000 };
    let score = 0;
    if (result.events.some((e) => e.type === "piece-captured")) score += 10;
    if (result.events.some((e) => e.type === "seat-out")) score += 50;
    if (after.status.kind === "playing") {
      const next = after.status.toMove;
      const replies = legalActions(after, next);
      const loses = replies.some((r) => {
        const reply = applyAction(after, next, r);
        if (!reply.ok) return false;
        if (reply.state.status.kind === "finished") return !winnersOf(reply.state.status).includes(seat);
        return reply.events.some((e) => e.type === "seat-out" && e.seat === seat);
      });
      if (loses) score -= 100;
    }
    return { action, score };
  });
  const best = Math.max(...scored.map((s) => s.score));
  const top = scored.filter((s) => s.score === best);
  return (top[Math.min(top.length - 1, Math.floor(roll * top.length))] as { action: Action }).action;
}
