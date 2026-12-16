/**
 * Assist: an optional help while playing that marks moves which win at once,
 * or let the other side win on their next move. Off unless the player turns
 * it on; kept between visits.
 */
const KEY = "game:assist:v1";

function load(): boolean {
  try {
    return localStorage.getItem(KEY) === "on";
  } catch {
    return false;
  }
}

export const assist = $state({ on: load() });

export function setAssist(on: boolean): void {
  assist.on = on;
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // Private browsing can refuse storage; the choice still holds for this visit.
  }
}
