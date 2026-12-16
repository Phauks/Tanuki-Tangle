import { reviewMove } from "@game/opponent";
import type { MoveReview } from "@game/opponent";
import { replayRecord } from "@game/rules";
import type { GameRecord } from "@game/rules";

/** Replays a record and reviews its actions in order, one at a time. */
export function* reviewGameSteps(
  record: GameRecord,
  thinkMs: number,
  maxDepth: number,
): Generator<MoveReview> {
  const { states } = replayRecord(record);
  let previous: MoveReview | null = null;
  for (let i = 0; i < states.length - 1 && i < record.actions.length; i++) {
    const { seat, action } = record.actions[i]!;
    const review = reviewMove(states[i]!, i, seat, action, previous, { thinkMs, maxDepth });
    previous = review;
    yield review;
  }
}
