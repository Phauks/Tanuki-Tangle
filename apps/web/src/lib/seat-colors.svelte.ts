import { PLAYER_COLORS, isPlayerColor, type PlayerColor } from "@game/protocol";
import type { Seat } from "@game/rules";

export { PLAYER_COLORS, type PlayerColor };

/**
 * Player colours. The engine's seats are always "red" and "blue"; what the
 * screen shows is each player's picked colour. "Mine" is the player at the
 * bottom of the screen and is picked in Settings. The opponent's colour is
 * theirs to pick: the computer's in the game setup (random by default), a
 * second player's on this device in the game setup, an online opponent's on
 * their own screen and sent to the match server. Two players never share a colour.
 *
 * The colours themselves are design tokens in app.css (--seat-<id>); this
 * points --red and --blue at the picked ones, so every style follows.
 */

const KEY = "game:colors:v1";

interface Picks {
  mine: PlayerColor;
  /** The colour shown for the player across the table in the current game. */
  theirs: PlayerColor;
}

const isColor = isPlayerColor;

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

/** The first colour that isn't `taken`, keeping red and blue as the usual pair. */
function firstOther(taken: PlayerColor): PlayerColor {
  return taken === "blue" ? "red" : "blue";
}

/** A colour for the opponent: the one they asked for unless it is mine, else random or the usual other one. */
export function opponentColor(
  wanted: PlayerColor | "random" | null | undefined,
  mine: PlayerColor = playerColors.mine,
): PlayerColor {
  if (isColor(wanted) && wanted !== mine) return wanted;
  if (wanted === "random") {
    const free = PLAYER_COLORS.filter((c) => c !== mine);
    return free[Math.floor(Math.random() * free.length)] ?? firstOther(mine);
  }
  return firstOther(mine);
}

export const playerColors = $state<Picks>(load());

/** The colour each seat is shown in right now. */
export const seatColors = $state<Record<Seat, PlayerColor>>({
  red: playerColors.mine,
  blue: playerColors.theirs,
  // The screen shows two players for now; the engine's extra seats for three
  // and four player games keep their own colours until it shows more.
  green: "green",
  gold: "gold",
});

/**
 * Animals. Each player picks which animal their pieces are; with two drawn so
 * far, the opponent is the other one. Saved with my colour.
 */
export const ANIMALS = ["tanuki", "fox"] as const;
export type Animal = (typeof ANIMALS)[number];
const ANIMAL_KEY = "game:animal:v1";
function loadAnimal(): Animal {
  try {
    const raw = localStorage.getItem(ANIMAL_KEY);
    if (raw && (ANIMALS as readonly string[]).includes(raw)) return raw as Animal;
  } catch {
    // Unreadable: the default.
  }
  return "tanuki";
}
export const playerAnimal = $state<{ mine: Animal }>({ mine: loadAnimal() });
/** The animal each seat is drawn as right now. */
export const seatAnimals = $state<Record<Seat, Animal>>({
  red: "tanuki",
  blue: "fox",
  green: "tanuki",
  gold: "fox",
});

/** Pick my animal. */
export function pickMyAnimal(animal: Animal): void {
  playerAnimal.mine = animal;
  try {
    localStorage.setItem(ANIMAL_KEY, animal);
  } catch {
    // Storage blocked: the pick lasts until the page closes.
  }
  apply();
}

/** The seat at the bottom of the screen, whose colour is "mine". */
let bottom: Seat = "red";

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ mine: playerColors.mine }));
  } catch {
    // Storage blocked: the pick lasts until the page closes.
  }
}

function apply(): void {
  const top: Seat = bottom === "red" ? "blue" : "red";
  seatColors[bottom] = playerColors.mine;
  seatColors[top] = playerColors.theirs;
  seatAnimals[bottom] = playerAnimal.mine;
  seatAnimals[top] = ANIMALS.find((animal) => animal !== playerAnimal.mine) ?? playerAnimal.mine;
  if (typeof document === "undefined") return;
  const style = document.documentElement.style;
  for (const seat of ["red", "blue"] as const) {
    style.setProperty(`--${seat}`, `var(--seat-${seatColors[seat]})`);
    style.setProperty(`--${seat}-soft`, `var(--seat-${seatColors[seat]}-soft)`);
  }
}

/** Show `bottomSeat` in my colour and the other seat in the opponent's (never the same as mine). */
export function showSeats(bottomSeat: Seat, theirs?: PlayerColor): void {
  bottom = bottomSeat;
  playerColors.theirs = theirs && theirs !== playerColors.mine ? theirs : firstOther(playerColors.mine);
  apply();
}

/** Pick my colour, in Settings. */
export function pickMyColor(color: PlayerColor): void {
  playerColors.mine = color;
  if (playerColors.theirs === color) playerColors.theirs = firstOther(color);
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
