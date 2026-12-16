/**
 * The one import of the rules engine in the server.
 *
 * Until packages/rules exists, scripts/write-wrangler-config.mjs points
 * "@game/rules" at test/stand-in-rules.ts so the server still runs; once the
 * real package is in the workspace it is used automatically.
 */
import * as engine from "@game/rules";
import type { GameStatus, RulesContract } from "./rules-contract";

/**
 * Online matches are for two players for now: rooms, seats, the lobby and the
 * player list only know Red and Blue. The engine can run games of three and
 * four players, so the server refuses those when a match is created.
 */
function createTwoPlayerState(config: Parameters<typeof engine.createInitialState>[0], seed: string) {
  const state = engine.createInitialState(config, seed);
  // Read the field rather than call seatsOf: the server's tests swap in a stand-in engine without it.
  const seats: readonly string[] = (state as { seats?: string[] }).seats ?? [];
  if (seats.some((seat) => seat !== "red" && seat !== "blue"))
    throw new Error("Online games are for two players for now.");
  return state;
}

const twoPlayerRules = {
  defaultMatchConfig: engine.defaultMatchConfig,
  createInitialState: createTwoPlayerState,
  applyAction: engine.applyAction,
  viewFor: engine.viewFor,
  // Every seat in a two player game is Red or Blue, so the status only names those.
  getStatus: (state: engine.GameState) => engine.getStatus(state) as GameStatus,
};

export const rules: RulesContract = twoPlayerRules as RulesContract;

// Compile-time check that the real engine fits the contract. If this line
// errors, the rules package and the server disagree about the interface.
type Engine = typeof twoPlayerRules;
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
