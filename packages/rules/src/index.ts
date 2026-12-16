/**
 * The rules engine: board shapes, cards as data and rule modules, driven by one
 * pure function. The browser and the match server run the same code.
 *
 *   const state = createInitialState(defaultMatchConfig, seed);
 *   const result = applyAction(state, "red", action);
 *   const view = viewFor(result.state, "blue");
 *
 * Games have two to four players. The board says which seats it has (Red and
 * Blue unless it lists more), and the match configuration may pick fewer of
 * them, set teams and choose how a game of three or more ends.
 */
export * from "./types";
export {
  RULES_VERSION,
  applyAction,
  createInitialState,
  defaultMatchConfig,
  getStatus,
  legalActions,
  takeChoices,
  validateConfig,
  viewFor,
} from "./engine";
export {
  BOARD_PRESETS,
  boardIndex,
  boardSeats,
  cellId,
  facingOf,
  fourSidedBoard,
  fullTurn,
  hexitamaBoard,
  rectangleBoard,
  hillsOf,
  rotateOffset,
  stepFrom,
  templesOf,
  threeSidedHexBoard,
  validateBoard,
} from "./boards";
export {
  activeSeats,
  handOf,
  isInGame,
  nextSeat,
  opponentsOf,
  outSeats,
  sameSide,
  seatsOf,
  sideOf,
  turnsUntil,
  winnersOf,
} from "./seats";
export { assistMoves } from "./assist";
export type { AssistMark, AssistOutcome } from "./assist";
export { ALL_CARDS, CARD_KINDS, CARD_SETS, cardKinds } from "./cards";
export type { CardKind, CardSetInfo } from "./cards";
export {
  DEFAULT_HILL_TURNS,
  DEFAULT_SINKHOLE_TURNS,
  DEFAULT_WEAR_LIMIT,
  MAX_WEAR_LIMIT,
  MAX_WEAR_PILE,
  MODULE_ORDER,
  RULE_MODULES,
  TERRAIN_RULES,
  isClosed,
  isStuck,
} from "./modules";
export type { RuleModule, TerrainRule } from "./modules";
export { chooseBotAction } from "./bot";
export { newRecord, recordAction, replayRecord } from "./record";
export type { GameRecord, RecordedAction, ReplayResult } from "./record";
export { CUSTOM_CARD_GLYPH_LENGTH, CUSTOM_CARD_REACH, validateCustomCard } from "./custom-cards";
