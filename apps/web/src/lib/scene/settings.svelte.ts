import { prefersReducedMotion } from "svelte/motion";
import { PRINT_STYLE_IDS, type PrintStyleId, setPrintStyle } from "./print";

/**
 * The player's scene choices, kept between visits: whether to show the
 * animated scene at all, and which print look to put over it. The scene also
 * stays still when the system asks for reduced motion.
 */
const KEY = "game:scene:v1";

interface Saved {
  enabled: boolean;
  style: PrintStyleId;
  /** Plain square boards drawn with the painted garden art instead of printed tiles. */
  paintedBoard: boolean;
}

function load(): Saved {
  const fallback: Saved = { enabled: true, style: "clean", paintedBoard: true };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fallback;
    const saved = JSON.parse(raw) as Partial<Saved>;
    return {
      enabled: saved.enabled ?? true,
      style: saved.style && PRINT_STYLE_IDS.includes(saved.style) ? saved.style : "clean",
      paintedBoard: saved.paintedBoard ?? true,
    };
  } catch {
    return fallback;
  }
}

export const sceneSettings = $state(load());
setPrintStyle(sceneSettings.style);

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify($state.snapshot(sceneSettings)));
  } catch {
    // Private browsing can refuse storage; the choice still holds for this visit.
  }
}

export function setSceneEnabled(on: boolean): void {
  sceneSettings.enabled = on;
  save();
}

export function setSceneStyle(style: PrintStyleId): void {
  sceneSettings.style = style;
  save();
}

export function setPaintedBoard(on: boolean): void {
  sceneSettings.paintedBoard = on;
  save();
}

/** Whether things may move: the system's reduced motion setting wins. */
export function motionAllowed(): boolean {
  return !prefersReducedMotion.current;
}
