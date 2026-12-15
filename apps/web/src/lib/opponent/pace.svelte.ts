/**
 * How long the computer opponent pauses before it moves, after the last move
 * has finished playing out on the board. Kept between visits.
 */
const KEY = "game:computer-pause:v1";
export const PAUSE_MIN = 0;
export const PAUSE_MAX = 3;
const DEFAULT_SECONDS = 1;

function load(): number {
  try {
    const raw = localStorage.getItem(KEY);
    const value = raw === null ? NaN : Number(raw);
    return Number.isFinite(value) ? Math.min(PAUSE_MAX, Math.max(PAUSE_MIN, value)) : DEFAULT_SECONDS;
  } catch {
    return DEFAULT_SECONDS;
  }
}

export const computerPace = $state({ seconds: load() });

export function setComputerPause(seconds: number): void {
  computerPace.seconds = Math.min(PAUSE_MAX, Math.max(PAUSE_MIN, seconds));
  try {
    localStorage.setItem(KEY, String(computerPace.seconds));
  } catch {
    // Private browsing can refuse storage; the choice still holds for this visit.
  }
}
