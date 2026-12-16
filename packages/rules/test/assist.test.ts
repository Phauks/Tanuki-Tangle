import { describe, expect, it } from "vite-plus/test";
import {
  applyAction,
  assistMoves,
  cellId,
  createInitialState,
  legalActions,
  validateConfig,
  rectangleBoard,
  viewFor,
} from "../src";
import type { CardDefinition, GameState, MatchConfig, Seat } from "../src";

const cards: CardDefinition[] = ["a", "b", "c", "d", "e"].map((k) => ({
  id: `custom/forward-${k}`,
  name: `Forward ${k}`,
  set: "custom",
  topology: "square",
  moves: [{ offset: [0, 1] }],
}));

/** A 5 by 4 board where every card steps one square forward. */
function game(): GameState {
  const board = rectangleBoard(5, 4);
  board.start.red = { master: cellId(2, 1), students: [cellId(0, 0)] };
  board.start.blue = { master: cellId(4, 3), students: [cellId(2, 3)] };
  const config: MatchConfig = {
    board,
    cardSets: [],
    cards: cards.map((c) => c.id),
    customCards: cards,
    modules: [],
  };
  expect(validateConfig(config)).toEqual([]);
  const state = createInitialState(config, "assist");
  state.status = { kind: "playing", toMove: "red" };
  return state;
}

describe("assist", () => {
  it("marks a move that walks the Master into capture, and leaves safe moves alone", () => {
    const marks = assistMoves(game(), "red");
    const master = marks.find((m) => m.action.type === "move" && m.action.from === "2,1");
    expect(master?.outcome).toMatchObject({ kind: "loses", reason: "captured-master", by: "blue" });
    expect(master?.outcome.kind === "loses" && master.outcome.reply).toMatchObject({
      from: "2,3",
      to: "2,2",
    });
    expect(marks.some((m) => m.action.type === "move" && m.action.from === "0,0")).toBe(false);
  });

  it("marks a move that wins at once", () => {
    const s = game();
    const master = s.pieces.find((p) => p.owner === "red" && p.role === "master")!;
    master.cell = cellId(4, 2); // one step from Blue's Master
    const marks = assistMoves(s, "red");
    expect(marks).toContainEqual(
      expect.objectContaining({ outcome: { kind: "wins", reason: "captured-master" } }),
    );
  });

  it("agrees with the engine in random games, seeing only what the player sees", () => {
    const configs: MatchConfig[] = [
      { board: "classic", cardSets: ["base"], modules: [] },
      { board: "hexitama", cardSets: ["hexitama"], modules: [] },
      { board: "classic", cardSets: ["base"], modules: ["hill"] },
      { board: "classic", cardSets: ["onikage"], modules: ["onikage"] },
    ];
    let checked = 0;
    for (const config of configs) {
      for (let g = 0; g < 3; g++) {
        let state = createInitialState(config, `assist-${g}`);
        for (let turn = 0; turn < 60 && state.status.kind !== "finished"; turn++) {
          const seat: Seat =
            state.status.kind === "playing" ? state.status.toMove : (state.status.waitingFor[0] as Seat);
          if (state.status.kind === "playing") {
            const view = viewFor(state, seat);
            for (const mark of assistMoves(view, seat)) {
              checked++;
              const result = applyAction(view, seat, mark.action);
              expect(result.ok).toBe(true);
              if (!result.ok) continue;
              if (mark.outcome.kind === "wins") {
                expect(result.state.status).toMatchObject({ kind: "finished", winner: seat });
              } else if (mark.outcome.reply) {
                const reply = applyAction(result.state, mark.outcome.by, mark.outcome.reply);
                expect(reply.ok && reply.state.status.kind).toBe("finished");
              }
            }
          }
          const legal = legalActions(state, seat).filter((a) => a.type !== "resign");
          const action = legal[(turn * 7 + g * 13) % Math.max(1, legal.length)];
          if (!action) break;
          const result = applyAction(state, seat, action);
          if (!result.ok) break;
          state = result.state;
        }
      }
    }
    expect(checked).toBeGreaterThan(10);
  });
});
