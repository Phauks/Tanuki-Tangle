import { CARD_SETS } from "@game/rules";
import type { CardId, GameRecord, ModuleId, Seat } from "@game/rules";

/**
 * Settings and finished games kept in this browser's local storage.
 * Keys are generic on purpose: the app's name may change.
 */
const PREFERENCES_KEY = "game:preferences:v1";
const HISTORY_KEY = "game:history:v1";
const HISTORY_LIMIT = 100;

export type BoardChoice = "classic" | "hexitama";
export type CardMode = "random" | "chosen";

export interface Preferences {
  board: BoardChoice;
  modules: ModuleId[];
  opponent: "local" | "computer";
  computerSeat: Seat;
  /** "random": deal from every card that is switched on. "chosen": deal exactly the chosen cards. */
  cardMode: CardMode;
  /** Cards switched off in random mode. */
  disabledCards: CardId[];
  /** Cards picked in chosen mode. */
  chosenCards: CardId[];
}

export function defaultPreferences(): Preferences {
  return {
    board: "classic",
    modules: [],
    opponent: "computer",
    computerSeat: "blue",
    cardMode: "random",
    // Only the base game (and the Hexitama cards for the hex board) start switched on.
    disabledCards: Object.values(CARD_SETS)
      .flatMap((s) => s.cards)
      .filter((c) => c.set !== "base" && c.set !== "hexitama")
      .map((c) => c.id),
    chosenCards: [],
  };
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the game still works, it just forgets.
  }
}

export function loadPreferences(): Preferences {
  return { ...defaultPreferences(), ...(read<Partial<Preferences>>(PREFERENCES_KEY) ?? {}) };
}

export function savePreferences(preferences: Preferences): void {
  write(PREFERENCES_KEY, preferences);
}

export interface SavedGame {
  id: string;
  record: GameRecord;
  opponent: "local" | "computer";
  computerSeat: Seat;
}

export function loadHistory(): SavedGame[] {
  const games = read<SavedGame[]>(HISTORY_KEY) ?? [];
  return games.sort((a, b) => b.record.updatedAt.localeCompare(a.record.updatedAt));
}

export function saveGame(game: SavedGame): void {
  const games = loadHistory().filter((g) => g.id !== game.id);
  write(HISTORY_KEY, [game, ...games].slice(0, HISTORY_LIMIT));
}

export function deleteGame(id: string): void {
  write(
    HISTORY_KEY,
    loadHistory().filter((g) => g.id !== id),
  );
}
