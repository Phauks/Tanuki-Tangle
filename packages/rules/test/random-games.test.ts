import { describe, expect, it } from "vite-plus/test";
import {
  applyAction,
  chooseBotAction,
  createInitialState,
  legalActions,
  rectangleBoard,
  takeChoices,
  viewFor,
} from "../src";
import type { Action, GameState, MatchConfig, Seat } from "../src";

const CONFIGS: Record<string, MatchConfig> = {
  classic: { board: "classic", cardSets: ["base"], modules: [] },
  "all square cards": {
    board: "classic",
    cardSets: ["base", "senseis-path", "promo", "forgotten-moves"],
    modules: [],
  },
  hexitama: { board: "hexitama", cardSets: ["hexitama"], modules: [] },
  knowledge: { board: "classic", cardSets: ["base", "senseis-path"], modules: ["knowledge"] },
  onikage: { board: "classic", cardSets: ["onikage"], modules: ["onikage", "knowledge"] },
  "draft and wind": {
    board: "classic",
    cardSets: ["base", "forgotten-moves"],
    modules: ["draft", "wind-spirit"],
  },
  "hex wind": { board: "hexitama", cardSets: ["hexitama"], modules: ["wind-spirit", "draft"] },
  "7 by 7": { board: rectangleBoard(7, 7), cardSets: ["base", "senseis-path"], modules: ["knowledge"] },
};

function cardCount(s: GameState): number {
  return (
    Object.values(s.hands).reduce((n, hand) => n + hand.length, 0) +
    (s.spare ? 1 : 0) +
    s.deck.length +
    Object.values(s.modules.knowledge?.reserve ?? {}).reduce((n, cards) => n + cards.length, 0) +
    (s.modules.draft?.pool.length ?? 0)
  );
}

describe("random games", () => {
  for (const [name, config] of Object.entries(CONFIGS)) {
    it(`plays 12 games of ${name} without breaking any rule invariant`, () => {
      let finished = 0;
      for (let game = 0; game < 12; game++) {
        let s = createInitialState(config, `${name}-${game}`);
        const total = cardCount(s);
        let roll = game + 1;
        const rand = () => {
          roll = (roll * 16807) % 2147483647;
          return roll / 2147483647;
        };
        for (let turn = 0; turn < 300 && s.status.kind !== "finished"; turn++) {
          const seats: Seat[] =
            s.status.kind === "setup"
              ? s.status.waitingFor
              : [s.status.kind === "playing" ? s.status.toMove : "red"];
          const seat = seats[Math.floor(rand() * seats.length)] as Seat;
          let action: Action | null;
          if (turn % 4 === 0) action = chooseBotAction(s, seat, rand());
          else {
            const options = legalActions(s, seat);
            action = options[Math.floor(rand() * options.length)] ?? null;
          }
          expect(action).not.toBeNull();
          if (action && (action.type === "move" || action.type === "pass")) {
            const choices = takeChoices(s, seat);
            if (choices.length > 1)
              action = { ...action, take: choices[Math.floor(rand() * choices.length)] as string };
          }
          const result = applyAction(s, seat, action as Action);
          if (!result.ok)
            throw new Error(`${name} game ${game} turn ${turn}: ${result.reason} ${JSON.stringify(action)}`);
          s = result.state;
          // Invariants: no two pieces share a cell, cards are conserved, state is plain JSON.
          const cells = s.pieces.map((p) => p.cell);
          expect(new Set(cells).size).toBe(cells.length);
          expect(cardCount(s)).toBe(total);
          if (s.status.kind === "playing") {
            expect(s.hands.red).toHaveLength(2);
            expect(s.hands.blue).toHaveLength(2);
          }
          expect(JSON.parse(JSON.stringify(s))).toEqual(s);
          // The view for the player to move offers the same moves as the full state.
          if (s.status.kind === "playing") {
            const toMove = s.status.toMove;
            expect(legalActions(viewFor(s, toMove), toMove)).toEqual(legalActions(s, toMove));
          }
        }
        if (s.status.kind === "finished") finished++;
      }
      expect(finished).toBeGreaterThan(0);
    }, 60_000);
  }

  it("refuses malformed input instead of throwing", () => {
    const s = createInitialState(CONFIGS.classic as MatchConfig, "bad");
    for (const junk of [
      null,
      42,
      "move",
      {},
      { type: "move" },
      { type: "move", card: 1, from: "0,0", to: "0,1" },
      { type: "pass" },
      { type: "choose-ninja" },
    ]) {
      const result = applyAction(s, "red", junk as unknown as Action);
      expect(result.ok).toBe(false);
    }
    expect(applyAction(s, "green" as Seat, { type: "resign" }).ok).toBe(false);
  });

  it("throws on an invalid configuration", () => {
    expect(() => createInitialState({ board: "nowhere", cardSets: ["base"], modules: [] }, "x")).toThrow();
    expect(() =>
      createInitialState({ board: "classic", cardSets: ["base"], modules: ["flying" as never] }, "x"),
    ).toThrow();
  });
});
