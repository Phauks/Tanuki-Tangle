/**
 * Reviews a finished or saved game off the main thread, one move at a time, and
 * reports each move's review as soon as it is ready so the screen can fill in.
 */
import { reviewGameSteps } from "./steps";
import type { ReviewReply, ReviewRequest } from "./index";

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ReviewRequest>) => void) | null;
  postMessage(message: ReviewReply): void;
};

scope.onmessage = (event) => {
  const { record, thinkMs, maxDepth } = event.data;
  try {
    for (const review of reviewGameSteps(record, thinkMs, maxDepth))
      scope.postMessage({ type: "move", review });
    scope.postMessage({ type: "done" });
  } catch (error) {
    scope.postMessage({ type: "failed", error: String(error) });
  }
};
