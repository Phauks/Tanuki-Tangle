import { describe, expect, it } from "vite-plus/test";
import type { MatchSummary } from "@game/protocol";
import { hasNews, opponentName, standing, type GameCheck, type MyGame } from "../src/lib/my-games.svelte";

const game: MyGame = { code: "K7P2QX", seat: "red", openedAt: 0, seenMove: 3 };

function found(summary: Partial<MatchSummary>): GameCheck {
  const players = {
    red: { claimed: true, connected: true, name: "Ada", picture: null, color: null },
    blue: { claimed: true, connected: false, name: "Bea", picture: null, color: null },
  };
  return {
    state: "found",
    summary: {
      code: game.code,
      createdAt: 0,
      public: false,
      phase: "playing",
      players,
      status: { kind: "playing", toMove: "red" },
      moveNumber: 3,
      ...summary,
    },
  };
}

describe("my games", () => {
  it("says whose turn it is, or how the game ended", () => {
    expect(standing(game, found({}))).toBe("yourTurn");
    expect(standing(game, found({ status: { kind: "playing", toMove: "blue" } }))).toBe("theirTurn");
    expect(standing(game, found({ phase: "waiting" }))).toBe("waiting");
    expect(standing(game, found({ status: { kind: "setup", waitingFor: ["red"] } }))).toBe("yourTurn");
    expect(standing(game, found({ status: { kind: "setup", waitingFor: ["blue"] } }))).toBe("setup");
    expect(
      standing(game, found({ phase: "finished", status: { kind: "finished", winner: "red", reason: "" } })),
    ).toBe("won");
    expect(
      standing(game, found({ phase: "finished", status: { kind: "finished", winner: "blue", reason: "" } })),
    ).toBe("lost");
    expect(
      standing(game, found({ phase: "finished", status: { kind: "finished", winner: null, reason: "" } })),
    ).toBe("drawn");
    expect(standing(game, undefined)).toBe("checking");
    expect(standing(game, { state: "unknown" })).toBe("unknown");
  });

  it("notices moves made since the game was last open", () => {
    expect(hasNews(game, found({}))).toBe(false);
    expect(hasNews(game, found({ moveNumber: 4 }))).toBe(true);
    expect(hasNews(game, { state: "loading" })).toBe(false);
  });

  it("names the other player", () => {
    expect(opponentName(game, found({}))).toBe("Bea");
    expect(opponentName({ ...game, seat: "blue" }, found({}))).toBe("Ada");
    expect(opponentName(game, undefined)).toBeNull();
  });
});
