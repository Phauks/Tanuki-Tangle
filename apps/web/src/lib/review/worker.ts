/**
 * Reviews moves of a finished or saved game off the main thread. Several of
 * these run at once: each replays the game once, then searches whichever moves
 * it is handed and sends each review back as soon as it is ready. The page
 * puts the labels on in order (`settleReview`), since a label depends on the
 * move before it.
 */
import { reviewMove } from "@game/opponent";
import { replayRecord } from "@game/rules";
import type { GameRecord, GameState } from "@game/rules";
import type { ReviewReply, ReviewRequest } from "./index";

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ReviewRequest>) => void) | null;
  postMessage(message: ReviewReply): void;
};

let record: GameRecord | null = null;
let states: GameState[] = [];
let thinkMs = 0;
let maxDepth = 0;

scope.onmessage = (event) => {
  const request = event.data;
  try {
    if (request.type === "start") {
      record = request.record;
      thinkMs = request.thinkMs;
      maxDepth = request.maxDepth;
      states = replayRecord(record).states;
      return;
    }
    const i = request.index;
    const step = record?.actions[i];
    const before = states[i];
    if (!step || !before) throw new Error(`No move ${i} to review`);
    const review = reviewMove(before, i, step.seat, step.action, null, { thinkMs, maxDepth });
    scope.postMessage({ type: "move", review });
  } catch (error) {
    scope.postMessage({ type: "failed", error: String(error) });
  }
};
