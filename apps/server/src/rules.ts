/**
 * The one import of the rules engine in the server.
 *
 * Until packages/rules exists, scripts/write-wrangler-config.mjs points
 * "@game/rules" at test/stand-in-rules.ts so the server still runs; once the
 * real package is in the workspace it is used automatically.
 */
import * as engine from "@game/rules";
import type { RulesContract } from "./rules-contract";

export const rules: RulesContract = engine as RulesContract;

// Compile-time check that the real engine fits the contract. If this line
// errors, the rules package and the server disagree about the interface.
type Engine = typeof engine;
export type RulesFitContract =
  Engine extends RulesContract<
    Parameters<Engine["createInitialState"]>[0],
    ReturnType<Engine["createInitialState"]>,
    Parameters<Engine["applyAction"]>[2],
    ReturnType<Engine["viewFor"]>
  >
    ? true
    : never;
const rulesFitContract: RulesFitContract = true;
void rulesFitContract;
