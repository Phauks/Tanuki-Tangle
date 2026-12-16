import { settleReview } from "@game/opponent";
import type { MoveReview } from "@game/opponent";
import { replayRecord } from "@game/rules";
import type { GameRecord } from "@game/rules";
import { reviewGameSteps } from "./steps";

export type { MoveClass, MoveReview } from "@game/opponent";

export type ReviewRequest =
  | { type: "start"; record: GameRecord; thinkMs: number; maxDepth: number }
  | { type: "move"; index: number };

export type ReviewReply = { type: "move"; review: MoveReview } | { type: "failed"; error: string };

/**
 * Every move is searched to the same depth, so a game gets the same review on
 * every device. The time limit only stops a rare slow position. Moves are
 * searched by several workers at once (see `poolSize`), so a 40-move game
 * takes a few seconds on a laptop.
 */
const MAX_DEPTH = 5;
const THINK_MS = 1500;
/** Bump when the review's method changes, so old saved reviews are worked out again. */
const METHOD = 4;
/** Most workers searching at once; one core is left for the page itself. */
const MAX_WORKERS = 4;

function poolSize(moves: number): number {
  const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 2 : 2;
  return Math.max(1, Math.min(MAX_WORKERS, cores - 1, moves));
}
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
 * then `ondone` is called, always in game order. Moves are searched in several
 * Web Workers at once; where workers are not available, on the main thread a
 * move at a time.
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

  const total = Math.min(record.actions.length, replayRecord(record).states.length - 1);
  if (total <= 0) {
    queueMicrotask(() => finish(true));
    return { cancel() {} };
  }
  const pool = startPool(poolSize(total));
  if (pool.length > 0) {
    // Moves come back out of order; each is settled with the one before it and
    // shown as soon as every earlier move is in.
    const searched: (MoveReview | undefined)[] = [];
    let nextJob = 0;
    const stopAll = () => {
      for (const w of pool) w.terminate();
    };
    const flush = () => {
      while (found.length < total && searched[found.length]) {
        const i = found.length;
        take(settleReview(searched[i]!, found[i - 1] ?? null));
      }
      if (found.length >= total) {
        finish(true);
        stopAll();
      }
    };
    const give = (w: Worker) => {
      if (nextJob >= total) return;
      w.postMessage({ type: "move", index: nextJob++ } satisfies ReviewRequest);
    };
    const start: ReviewRequest = {
      type: "start",
      record: JSON.parse(JSON.stringify(record)) as GameRecord,
      thinkMs: THINK_MS,
      maxDepth: MAX_DEPTH,
    };
    for (const w of pool) {
      w.onmessage = (event: MessageEvent<ReviewReply>) => {
        const reply = event.data;
        if (stopped) return;
        if (reply.type === "failed") {
          finish(false);
          stopAll();
          return;
        }
        searched[reply.review.index] = reply.review;
        give(w);
        flush();
      };
      w.onerror = () => {
        finish(false);
        stopAll();
      };
      w.postMessage(start);
      give(w);
    }
    return {
      cancel() {
        stopped = true;
        stopAll();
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

/** Starts up to `size` review workers; none where workers are not available. */
function startPool(size: number): Worker[] {
  const pool: Worker[] = [];
  if (typeof Worker === "undefined") return pool;
  try {
    for (let i = 0; i < size; i++)
      pool.push(new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }));
  } catch {
    // Use however many started.
  }
  return pool;
}
