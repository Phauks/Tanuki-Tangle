import { untrack } from "svelte";
import type { BoardDefinition } from "@game/rules";
import type { Frame, StoryScene } from "../scene/scene";
import { sceneSettings } from "../scene/settings.svelte";

/**
 * The garden behind the whole app. One Three.js scene fills the window under
 * every screen; the interface floats on top of it.
 *
 * A screen's main board (the game table, a replay) claims the garden while it
 * is shown: the garden then lays its stones under that board's cells and plays
 * that board's pieces. With no claim (the menus), the garden shows an empty
 * board of stones by the pond.
 */

/** What a board asks the garden to show. Its fields are kept up to date by the board. */
export class BackdropClaim {
  board = $state.raw<BoardDefinition | null>(null);
  upsideDown = $state(false);
  /** Where the SVG board sits in the window, in CSS pixels. */
  frame = $state.raw<Frame | null>(null);
  /** The camera's tilt from straight down, in radians. */
  tilt = $state(0);
  /** The pieces, board marks and effects. */
  story = $state.raw<StoryScene | null>(null);
}

let webgl: boolean | null = null;
/** Whether this browser can draw WebGL 2 (asked once). */
export function webglAvailable(): boolean {
  if (webgl !== null) return webgl;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    webgl = !!gl;
  } catch {
    webgl = false;
  }
  return webgl;
}

class Backdrop {
  #claims = $state.raw<BackdropClaim[]>([]);
  /** Set when the garden could not start, so boards draw themselves plainly. */
  failed = $state(false);
  /** Sends a tap at window coordinates to the garden, once it is drawing. */
  tapper: ((x: number, y: number) => void) | null = null;

  /** The garden is drawing behind the app. */
  get live(): boolean {
    return sceneSettings.enabled && !this.failed && webglAvailable();
  }

  /** The newest claim, which the garden shows. */
  get claim(): BackdropClaim | null {
    return this.#claims.at(-1) ?? null;
  }

  /** Shows `claim`'s board in the garden until the returned function is called. */
  hold(claim: BackdropClaim): () => void {
    // Called from effects: changing the list must not make them depend on it.
    untrack(() => (this.#claims = [...this.#claims, claim]));
    return () => untrack(() => (this.#claims = this.#claims.filter((c) => c !== claim)));
  }

  /** A tap at (x, y) in the window: on the pond, the koi come to look. */
  tap(x: number, y: number): void {
    this.tapper?.(x, y);
  }
}

export const backdrop = new Backdrop();
