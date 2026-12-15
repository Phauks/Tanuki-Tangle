/**
 * The rules engine: board shapes, cards as data and rule modules, driven by one
 * pure function. The browser and the match server run the same code.
 *
 *   const state = createInitialState(defaultMatchConfig, seed);
 *   const result = applyAction(state, "red", action);
 *   const view = viewFor(result.state, "blue");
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
  cellId,
  hexitamaBoard,
  rectangleBoard,
  hillsOf,
  stepFrom,
  templesOf,
  validateBoard,
} from "./boards";
export { ALL_CARDS, CARD_KINDS, CARD_SETS, cardKinds } from "./cards";
export type { CardKind, CardSetInfo } from "./cards";
export {
  DEFAULT_HILL_TURNS,
  DEFAULT_SINKHOLE_TURNS,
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
