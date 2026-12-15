import type { MoveReview } from "@game/opponent";
import type { GameRecord } from "@game/rules";
import { reviewGameSteps } from "./steps";

export type { MoveClass, MoveReview } from "@game/opponent";

export interface ReviewRequest {
  record: GameRecord;
  thinkMs: number;
  maxDepth: number;
}

export type ReviewReply =
  | { type: "move"; review: MoveReview }
  | { type: "done" }
  | { type: "failed"; error: string };

/**
 * Every move is searched to the same depth, so a game gets the same review on
 * every device. The time limit only stops a rare slow position; on a laptop a
 * 40-move game takes about 10 to 15 seconds.
 */
const MAX_DEPTH = 5;
const THINK_MS = 1500;
/** Bump when the review's method changes, so old saved reviews are worked out again. */
const METHOD = 1;
const CACHE_KEY = "game:reviews:v1";
const CACHE_LIMIT = 20;

interface Cached {
  key: string;
  reviews: MoveReview[];
}

function cacheKey(record: GameRecord): string {
  return `${METHOD}|${record.seed}|${record.startedAt}|${record.actions.length}`;
}

function readCache(): Cached[] {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as Cached[]) : [];
  } catch {
    return [];
  }
}

function writeCache(entry: Cached) {
  try {
    const rest = readCache().filter((c) => c.key !== entry.key);
    localStorage.setItem(CACHE_KEY, JSON.stringify([entry, ...rest].slice(0, CACHE_LIMIT)));
  } catch {
    // Storage full or blocked: the review is simply worked out again next time.
  }
}

export interface ReviewJob {
  /** Stops the review; nothing more is reported. */
  cancel(): void;
}

/**
 * Reviews every move of a game. Each move's review is handed to `onmove` as it
 * is ready (all at once when this game was reviewed before on this device),
 * then `ondone` is called. Runs in a Web Worker; falls back to the main thread
 * a move at a time where workers are not available.
 */
export function reviewGame(
  record: GameRecord,
  onmove: (review: MoveReview) => void,
  ondone: (ok: boolean) => void,
): ReviewJob {
  const key = cacheKey(record);
  const cached = readCache().find((c) => c.key === key);
  if (cached) {
    for (const r of cached.reviews) onmove(r);
    queueMicrotask(() => ondone(true));
    return { cancel() {} };
  }
  const found: MoveReview[] = [];
  let stopped = false;
  const finish = (ok: boolean) => {
    if (stopped) return;
    stopped = true;
    if (ok) writeCache({ key, reviews: found });
    ondone(ok);
  };
  const take = (review: MoveReview) => {
    if (stopped) return;
    found.push(review);
    onmove(review);
  };

  let worker: Worker | null = null;
  try {
    if (typeof Worker !== "undefined")
      worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  } catch {
    worker = null;
  }
  if (worker) {
    const w = worker;
    w.onmessage = (event: MessageEvent<ReviewReply>) => {
      const reply = event.data;
      if (reply.type === "move") take(reply.review);
      else {
        finish(reply.type === "done");
        w.terminate();
      }
    };
    w.onerror = () => {
      finish(false);
      w.terminate();
    };
    w.postMessage({
      record: JSON.parse(JSON.stringify(record)) as GameRecord,
      thinkMs: THINK_MS,
      maxDepth: MAX_DEPTH,
    } satisfies ReviewRequest);
    return {
      cancel() {
        stopped = true;
        w.terminate();
      },
    };
  }

  // No workers: one move per task, so the page stays responsive between moves.
  const steps = reviewGameSteps(record, THINK_MS / 2, MAX_DEPTH);
  let timer: ReturnType<typeof setTimeout> | null = null;
  const next = () => {
    if (stopped) return;
    const { value, done } = steps.next();
    if (done) return finish(true);
    take(value);
    timer = setTimeout(next, 0);
  };
  timer = setTimeout(next, 0);
  return {
    cancel() {
      stopped = true;
      if (timer) clearTimeout(timer);
    },
  };
}
