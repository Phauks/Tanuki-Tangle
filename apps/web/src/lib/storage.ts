import { isLevelId } from "@game/opponent";
import type { LevelId } from "@game/opponent";
import { CARD_SETS, DEFAULT_WEAR_LIMIT } from "@game/rules";
import type { BoardDefinition, CardDefinition, CardId, GameRecord, ModuleId, Seat } from "@game/rules";

/**
 * Settings and finished games kept in this browser's local storage.
 * Keys are generic on purpose: the app's name may change.
 */
const PREFERENCES_KEY = "game:preferences:v1";
const HISTORY_KEY = "game:history:v1";
const CUSTOM_CARDS_KEY = "game:custom-cards:v1";
const CUSTOM_MAPS_KEY = "game:custom-maps:v1";
const SOUND_KEY = "game:sound:v1";
const CHAT_HIDDEN_KEY = "game:chat-hidden:v1";
const HISTORY_LIMIT = 100;

/** A preset board id, or "map:" followed by a custom map's id. */
export type BoardChoice = string;
export type CardMode = "random" | "chosen";

export interface Preferences {
  board: BoardChoice;
  modules: ModuleId[];
  /** Hold the hill: turns in a row on a hill needed to win. */
  hillTurns: number;
  /** Worn-out cards: plays before a card wears out. */
  wearLimit: number;
  /** Worn-out cards: replace from every leftover card, or from a bonus pile of `wearPileSize` cards. */
  wearPileMode: "all" | "bonus";
  wearPileSize: number;
  /** Terrain rules: turns a sinkhole stays closed after a piece leaves it. */
  sinkholeTurns: number;
  opponent: "local" | "computer" | "online";
  computerSeat: Seat;
  /** How strong the computer opponent plays. */
  level: LevelId;
  /** Shown to the other player in online games. */
  playerName: string;
  /** The computer's colour: one of the player colours, or picked at random (never the player's own). */
  computerColor: string;
  /** The second player's colour in a game on this device (never the first player's). */
  guestColor: string;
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
    hillTurns: 3,
    wearLimit: DEFAULT_WEAR_LIMIT,
    wearPileMode: "all",
    wearPileSize: 5,
    sinkholeTurns: 2,
    opponent: "computer",
    computerSeat: "blue",
    level: "medium",
    playerName: "",
    computerColor: "random",
    guestColor: "blue",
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
  const prefs = { ...defaultPreferences(), ...(read<Partial<Preferences>>(PREFERENCES_KEY) ?? {}) };
  if (!isLevelId(prefs.level)) prefs.level = defaultPreferences().level;
  return prefs;
}

export function savePreferences(preferences: Preferences): void {
  write(PREFERENCES_KEY, preferences);
}

export interface SavedGame {
  id: string;
  record: GameRecord;
  opponent: "local" | "computer";
  computerSeat: Seat;
  /** The computer's difficulty, for games against it. */
  level?: LevelId;
  /** Opened from a link someone shared, rather than played on this device. */
  shared?: boolean;
  /** The players' names, when a shared game carried them. */
  names?: Partial<Record<Seat, string>>;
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

export function loadCustomCards(): CardDefinition[] {
  const cards = read<(CardDefinition & { description?: string })[]>(CUSTOM_CARDS_KEY) ?? [];
  // Cards saved before flavor text had its own name kept it under "description".
  return cards.map(({ description, ...card }) =>
    description && card.flavorText === undefined ? { ...card, flavorText: description } : card,
  );
}

export function saveCustomCards(cards: CardDefinition[]): void {
  write(CUSTOM_CARDS_KEY, cards);
}

export function loadCustomMaps(): BoardDefinition[] {
  return read<BoardDefinition[]>(CUSTOM_MAPS_KEY) ?? [];
}

export function saveCustomMaps(maps: BoardDefinition[]): void {
  write(CUSTOM_MAPS_KEY, maps);
}

export interface SoundSettings {
  muted: boolean;
  music: number;
  effects: number;
}

export function loadSoundSettings(): SoundSettings {
  return { muted: false, music: 0.5, effects: 0.8, ...(read<Partial<SoundSettings>>(SOUND_KEY) ?? {}) };
}

export function saveSoundSettings(settings: SoundSettings): void {
  write(SOUND_KEY, settings);
}

/** Whether the other player's chat is hidden in online games. Off unless the player turns it on. */
export function loadChatHidden(): boolean {
  return read<boolean>(CHAT_HIDDEN_KEY) === true;
}

export function saveChatHidden(hidden: boolean): void {
  write(CHAT_HIDDEN_KEY, hidden);
}
