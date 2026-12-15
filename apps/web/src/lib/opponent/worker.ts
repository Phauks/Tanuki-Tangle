/**
 * Runs the computer opponent's search off the main thread, so the board keeps
 * animating while it thinks. One request at a time: { id, view, seat, level, seed }.
 */
import { chooseAction } from "@game/opponent";
import type { ThinkRequest, ThinkReply } from "./index";

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ThinkRequest>) => void) | null;
  postMessage(message: ThinkReply): void;
};

scope.onmessage = (event) => {
  const { id, view, seat, level, seed } = event.data;
  try {
    const choice = chooseAction(view, seat, { level, seed });
    scope.postMessage({ id, action: choice.action });
  } catch (error) {
    scope.postMessage({ id, action: null, error: String(error) });
  }
};
