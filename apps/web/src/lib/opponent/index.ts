import { chooseAction } from "@game/opponent";
import type { LevelId } from "@game/opponent";
import type { Action, GameState, Seat } from "@game/rules";

export interface ThinkRequest {
  id: number;
  view: GameState;
  seat: Seat;
  level: LevelId;
  seed: number;
}

export interface ThinkReply {
  id: number;
  action: Action | null;
  error?: string;
}

let worker: Worker | null = null;
let nextId = 1;
const waiting = new Map<number, (action: Action | null) => void>();

function startWorker(): Worker | null {
  if (worker) return worker;
  if (typeof Worker === "undefined") return null;
  try {
    worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  } catch {
    return null;
  }
  worker.onmessage = (event: MessageEvent<ThinkReply>) => {
    const done = waiting.get(event.data.id);
    waiting.delete(event.data.id);
    done?.(event.data.action);
  };
  worker.onerror = () => {
    // A broken worker: answer everyone still waiting on the main thread instead.
    worker?.terminate();
    worker = null;
    for (const [id, done] of waiting) {
      waiting.delete(id);
      done(null);
    }
  };
  return worker;
}

/**
 * Asks the computer opponent for a move. Pass the seat's own view so it sees no
 * more than a person would. Thinks in a Web Worker; falls back to the main
 * thread where workers are not available.
 */
export function think(view: GameState, seat: Seat, level: LevelId): Promise<Action | null> {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0] as number;
  const fallback = () => chooseAction(view, seat, { level, seed }).action;
  const w = startWorker();
  if (!w) return Promise.resolve(fallback());
  const id = nextId++;
  return new Promise((resolve) => {
    waiting.set(id, (action) => resolve(action ?? fallback()));
    w.postMessage({
      id,
      view: JSON.parse(JSON.stringify(view)) as GameState,
      seat,
      level,
      seed,
    } satisfies ThinkRequest);
  });
}
