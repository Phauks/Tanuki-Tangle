import { prefersReducedMotion } from "svelte/motion";
import { PRINT_STYLE_IDS, type PrintStyleId, setPrintStyle } from "./print";

/**
 * The player's scene choices, kept between visits: whether to show the
 * animated scene at all, which print look to put over it, and how far the
 * camera tilts from straight down. The scene also
 * stays still when the system asks for reduced motion.
 */
const KEY = "game:scene:v1";

/** Where the board sits. Only the garden for now; the board's shape never changes it. */
export const LOCATION_IDS = ["garden"] as const;
export type LocationId = (typeof LOCATION_IDS)[number];

/** How far the camera may tilt from looking straight down, in degrees. */
export const TILT_MAX = 45;
export const TILT_STEP = 5;

interface Saved {
  enabled: boolean;
  style: PrintStyleId;
  /** The scene's location, chosen apart from the board's shape. */
  location: LocationId;
  /** Degrees from straight down: 0 looks straight down on the board. */
  tilt: number;
}

function load(): Saved {
  const fallback: Saved = { enabled: true, style: "clean", location: "garden", tilt: 0 };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fallback;
    const saved = JSON.parse(raw) as Partial<Saved>;
    return {
      enabled: saved.enabled ?? true,
      style: saved.style && PRINT_STYLE_IDS.includes(saved.style) ? saved.style : "clean",
      location: saved.location && LOCATION_IDS.includes(saved.location) ? saved.location : "garden",
      tilt: typeof saved.tilt === "number" ? Math.min(TILT_MAX, Math.max(0, saved.tilt)) : 0,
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

export function setSceneTilt(degrees: number): void {
  sceneSettings.tilt = Math.min(TILT_MAX, Math.max(0, degrees));
  save();
}

export function setSceneLocation(location: LocationId): void {
  sceneSettings.location = location;
  save();
}

/** Whether things may move: the system's reduced motion setting wins. */
export function motionAllowed(): boolean {
  return !prefersReducedMotion.current;
}
