import { ALL_CARDS, BOARD_PRESETS, DEFAULT_WEAR_LIMIT, MAX_WEAR_LIMIT, MAX_WEAR_PILE } from "@game/rules";
import type {
  BoardDefinition,
  CardDefinition,
  CardSetId,
  MatchConfig,
  ModuleId,
  Topology,
} from "@game/rules";
import type { Preferences } from "./storage";

/** The board a setup choice points at: a preset id, or "map:<id>" for one of the player's maps. */
export function resolveChoice(choice: string, maps: BoardDefinition[]): BoardDefinition | null {
  if (choice.startsWith("map:")) return maps.find((m) => `map:${m.id}` === choice) ?? null;
  const preset = BOARD_PRESETS[choice];
  return preset ? preset() : null;
}

/** Whether a card can be dealt on this board with these rules. Mirrors the engine's own check. */
export function usable(card: CardDefinition, topology: Topology, modules: ModuleId[]): boolean {
  return (
    card.topology === topology &&
    (card.requires ?? []).every((r) => modules.includes(r)) &&
    (!modules.includes("onikage") || card.shuriken !== undefined)
  );
}

/** A whole number within limits, or the fallback when the field is empty. */
function clampWhole(value: number, min: number, max: number, fallback: number): number {
  return Math.max(min, Math.min(max, Math.round(value) || fallback));
}

export interface Built {
  config: MatchConfig | null;
  /** How many cards could be dealt. Below five, no game can start. */
  usableCount: number;
}

/**
 * Turns the setup screen's choices into a match config. Custom maps and the
 * custom cards in play are copied into the config, so a saved game replays on
 * its own even if the player later edits or deletes them.
 */
export function buildConfig(
  prefs: Preferences,
  maps: BoardDefinition[],
  customCards: CardDefinition[],
): Built {
  const board = resolveChoice(prefs.board, maps);
  if (!board) return { config: null, usableCount: 0 };
  const modules = [...prefs.modules];
  const library = [...Object.values(ALL_CARDS), ...customCards];
  const fits = library.filter((c) => usable(c, board.topology, modules));
  const inPlay =
    prefs.cardMode === "chosen"
      ? fits.filter((c) => prefs.chosenCards.includes(c.id))
      : fits.filter((c) => !prefs.disabledCards.includes(c.id));
  const ids = new Set(inPlay.map((c) => c.id));
  const sets = [...new Set(inPlay.map((c) => c.set))] as CardSetId[];
  const excludedCards = library.filter((c) => sets.includes(c.set) && !ids.has(c.id)).map((c) => c.id);
  const custom = customCards.filter((c) => ids.has(c.id));
  const config: MatchConfig = {
    board: prefs.board.startsWith("map:") ? (JSON.parse(JSON.stringify(board)) as BoardDefinition) : board.id,
    cardSets: sets,
    modules,
    ...(modules.includes("hill")
      ? { hillTurns: Math.max(1, Math.min(20, Math.round(prefs.hillTurns) || 3)) }
      : {}),
    ...(modules.includes("terrain")
      ? { sinkholeTurns: Math.max(1, Math.min(10, Math.round(prefs.sinkholeTurns ?? 2) || 2)) }
      : {}),
    ...(modules.includes("wear")
      ? {
          wearLimit: clampWhole(prefs.wearLimit, 1, MAX_WEAR_LIMIT, DEFAULT_WEAR_LIMIT),
          ...(prefs.wearPileMode === "bonus"
            ? { wearPile: clampWhole(prefs.wearPileSize, 1, MAX_WEAR_PILE, 5) }
            : {}),
        }
      : {}),
    ...(excludedCards.length ? { excludedCards } : {}),
    ...(custom.length ? { customCards: JSON.parse(JSON.stringify(custom)) as CardDefinition[] } : {}),
  };
  return { config: inPlay.length >= 5 ? config : null, usableCount: inPlay.length };
}
