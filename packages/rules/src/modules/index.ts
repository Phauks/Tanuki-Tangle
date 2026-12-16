import type { ModuleId } from "../types";
import { draftModule } from "./draft";
import { hillModule } from "./hill";
import { knowledgeModule } from "./knowledge";
import type { RuleModule } from "./module";
import { onikageModule } from "./onikage";
import { terrainModule } from "./terrain";
import { wearModule } from "./wear";
import { windSpiritModule } from "./wind-spirit";

/** Order matters: setup hooks run in this order. */
export const RULE_MODULES: Record<ModuleId, RuleModule> = {
  "wind-spirit": windSpiritModule,
  knowledge: knowledgeModule,
  onikage: onikageModule,
  draft: draftModule,
  terrain: terrainModule,
  hill: hillModule,
  wear: wearModule,
};

export const MODULE_ORDER: ModuleId[] = [
  "wind-spirit",
  "knowledge",
  "onikage",
  "draft",
  "terrain",
  "hill",
  "wear",
];

export type { MoveHelpers, RuleModule } from "./module";
export { DEFAULT_SINKHOLE_TURNS, TERRAIN_RULES, isClosed, isStuck } from "./terrain";
export { DEFAULT_HILL_TURNS } from "./hill";
export { DEFAULT_WEAR_LIMIT, MAX_WEAR_LIMIT, MAX_WEAR_PILE } from "./wear";
export type { TerrainRule } from "./terrain";
