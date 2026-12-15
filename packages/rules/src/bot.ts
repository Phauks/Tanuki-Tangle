import { applyAction, legalActions } from "./engine";
import type { Action, GameState, Seat } from "./types";
import { otherSeat } from "./types";

/**
 * A very simple computer opponent for testing and solo play. It takes a winning
 * move when it has one, avoids moves that let the other side win next turn,
 * prefers captures, and otherwise picks at random. `roll` is a number in [0, 1).
 */
export function chooseBotAction(state: GameState, seat: Seat, roll: number): Action | null {
  const options = legalActions(state, seat);
  if (options.length === 0) return null;
  const scored = options.map((action) => {
    const result = applyAction(state, seat, action);
    if (!result.ok) return { action, score: -1000 };
    const after = result.state;
    if (after.status.kind === "finished")
      return { action, score: after.status.winner === seat ? 1000 : -1000 };
    let score = 0;
    if (result.events.some((e) => e.type === "piece-captured")) score += 10;
    if (after.status.kind === "playing") {
      const replies = legalActions(after, otherSeat(seat));
      const loses = replies.some((r) => {
        const reply = applyAction(after, otherSeat(seat), r);
        return reply.ok && reply.state.status.kind === "finished" && reply.state.status.winner !== seat;
      });
      if (loses) score -= 100;
    }
    return { action, score };
  });
  const best = Math.max(...scored.map((s) => s.score));
  const top = scored.filter((s) => s.score === best);
  return (top[Math.min(top.length - 1, Math.floor(roll * top.length))] as { action: Action }).action;
}
