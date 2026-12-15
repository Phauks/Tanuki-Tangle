import type { Seat } from "@game/rules";

/**
 * Player colours. The engine's seats are always "red" and "blue"; what the
 * screen shows is each player's picked colour. "Mine" is the player at the
 * bottom of the screen, "theirs" the one across the table. Two players can't
 * share a colour: picking the other's colour swaps them.
 *
 * The colours themselves are design tokens in app.css (--seat-<id>); this
 * points --red and --blue at the picked ones, so every style follows.
 */
export const PLAYER_COLORS = ["red", "blue", "green", "gold", "purple", "teal", "pink", "black"] as const;
export type PlayerColor = (typeof PLAYER_COLORS)[number];

const KEY = "game:colors:v1";

interface Picks {
  mine: PlayerColor;
  theirs: PlayerColor;
}

function isColor(value: unknown): value is PlayerColor {
  return typeof value === "string" && (PLAYER_COLORS as readonly string[]).includes(value);
}

function load(): Picks {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Picks> | null;
    if (raw && isColor(raw.mine) && isColor(raw.theirs) && raw.mine !== raw.theirs)
      return { mine: raw.mine, theirs: raw.theirs };
  } catch {
    // Unreadable: use the defaults.
  }
  return { mine: "red", theirs: "blue" };
}

export const playerColors = $state<Picks>(load());

/** The colour each seat is shown in right now. */
export const seatColors = $state<Record<Seat, PlayerColor>>({
  red: playerColors.mine,
  blue: playerColors.theirs,
});

/** The seat at the bottom of the screen, whose colour is "mine". */
let bottom: Seat = "red";

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ mine: playerColors.mine, theirs: playerColors.theirs }));
  } catch {
    // Storage blocked: the pick lasts until the page closes.
  }
}

function apply(): void {
  const top: Seat = bottom === "red" ? "blue" : "red";
  seatColors[bottom] = playerColors.mine;
  seatColors[top] = playerColors.theirs;
  if (typeof document === "undefined") return;
  const style = document.documentElement.style;
  for (const seat of ["red", "blue"] as const) {
    style.setProperty(`--${seat}`, `var(--seat-${seatColors[seat]})`);
    style.setProperty(`--${seat}-soft`, `var(--seat-${seatColors[seat]}-soft)`);
  }
}

/** Show `seat` in "my" colour and the other seat in "theirs". */
export function showSeats(bottomSeat: Seat): void {
  bottom = bottomSeat;
  apply();
}

/** Pick a colour for one player; taking the other player's colour swaps the two. */
export function pickColor(who: keyof Picks, color: PlayerColor): void {
  const other: keyof Picks = who === "mine" ? "theirs" : "mine";
  if (playerColors[other] === color) playerColors[other] = playerColors[who];
  playerColors[who] = color;
  save();
  apply();
}

/** A seat's colour as a number, for the animated scene. */
export function seatHex(seat: Seat, soft = false): number | null {
  if (typeof document === "undefined") return null;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(`--seat-${seatColors[seat]}${soft ? "-soft" : ""}`)
    .trim();
  return /^#[0-9a-f]{6}$/i.test(value) ? parseInt(value.slice(1), 16) : null;
}
