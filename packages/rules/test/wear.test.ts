import { describe, expect, it } from "vite-plus/test";
import {
  applyAction,
  handOf,
  createInitialState,
  legalActions,
  rectangleBoard,
  validateConfig,
  viewFor,
} from "../src";
import type { CardDefinition, GameState, MatchConfig } from "../src";

// Forward one, back one: every card can always move, so games run as long as needed.
const cards: CardDefinition[] = Array.from({ length: 9 }, (_, i) => ({
  id: `custom/rock-${i + 1}`,
  name: `Rock ${i + 1}`,
  set: "custom",
  topology: "square",
  moves: [{ offset: [0, 1] }, { offset: [0, -1] }],
}));

function game(options: { limit?: number; pile?: number; count?: number } = {}): GameState {
  const used = cards.slice(0, options.count ?? 9);
  const config: MatchConfig = {
    board: rectangleBoard(5, 5, "wear-test"),
    cardSets: [],
    cards: used.map((c) => c.id),
    customCards: used,
    modules: ["wear"],
    ...(options.limit ? { wearLimit: options.limit } : {}),
    ...(options.pile ? { wearPile: options.pile } : {}),
    firstPlayer: "red",
  };
  expect(validateConfig(config)).toEqual([]);
  return createInitialState(config, "wear");
}

/**
 * Plays a quiet move: each side's corner Student steps forward and back again,
 * so games never end on their own. The card is the first one in hand.
 */
function play(state: GameState): GameState {
  const seat = state.status.kind === "playing" ? state.status.toMove : "red";
  const home = seat === "red" ? "0,0" : "0,4";
  const card = handOf(state, seat)[0];
  const options = legalActions(state, seat).filter(
    (a) => a.type === "move" && a.card === card && a.from.startsWith("0,"),
  );
  const action = options.find((a) => a.type === "move" && a.to === home) ?? options[0];
  if (!action) throw new Error("No legal action.");
  const result = applyAction(state, seat, action);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

describe("worn-out cards", () => {
  it("uses every leftover card as the replacement pile by default", () => {
    const s = game();
    expect(s.modules.wear).toEqual({ limit: 3, uses: {}, worn: [] });
    expect(s.deck).toHaveLength(4);
  });

  it("keeps only a bonus pile of the set size", () => {
    const s = game({ pile: 2 });
    expect(s.deck).toEqual(["custom/rock-6", "custom/rock-7"]);
    expect(s.deckSize).toBe(2);
  });

  it("counts each play and replaces a card once it wears out", () => {
    let s = game({ limit: 1 });
    const first = handOf(s, "red")[0];
    s = play(s);
    expect(s.modules.wear?.worn).toEqual([first]);
    expect(s.spare).toBe("custom/rock-6");
    expect(s.lastEvents).toContainEqual({
      type: "card-worn",
      seat: "red",
      card: first,
      replacement: "custom/rock-6",
      uses: 1,
    });
    // The worn card is gone from every hand and the waiting spot.
    expect([...handOf(s, "red"), ...handOf(s, "blue"), s.spare]).not.toContain(first);
  });

  it("lets a card be played up to the limit before it wears out", () => {
    let s = game({ limit: 2 });
    // Five cards go round; a card comes back to be played a second time only after a few turns.
    const plays = new Map<string, number>();
    for (let turn = 0; turn < 12 && s.status.kind === "playing"; turn++) {
      const seat = s.status.toMove;
      const card = handOf(s, seat)[0] as string;
      plays.set(card, (plays.get(card) ?? 0) + 1);
      s = play(s);
      const worn = s.lastEvents.find((e) => e.type === "card-worn");
      if (worn?.type === "card-worn") {
        expect(plays.get(worn.card)).toBe(2);
        plays.delete(worn.card);
      }
      for (const [card, n] of plays) if (n < 2) expect(s.modules.wear?.worn).not.toContain(card);
    }
    expect(s.modules.wear?.worn.length).toBeGreaterThan(0);
  });

  it("shuffles the worn-out cards into a new pile when the pile runs out", () => {
    let s = game({ limit: 1, pile: 1 });
    s = play(s); // wears out a card, the bonus pile's one card replaces it
    expect(s.deck).toEqual([]);
    expect(s.modules.wear?.worn).toHaveLength(1);
    const firstWorn = s.modules.wear?.worn[0];
    s = play(s); // the pile is empty: the first worn card comes back
    expect(s.lastEvents).toContainEqual({ type: "worn-reshuffled", count: 1 });
    expect(s.spare).toBe(firstWorn);
    expect(s.modules.wear?.worn).toHaveLength(1);
  });

  it("leaves a card in play when nothing can replace it", () => {
    let s = game({ limit: 1, count: 5 });
    s = play(s);
    expect(s.modules.wear?.worn).toEqual([]);
    expect(s.lastEvents.some((e) => e.type === "card-worn")).toBe(false);
    expect(s.spare).not.toBeNull();
  });

  it("shows worn-out cards in player views but not the pile", () => {
    let s = game({ limit: 1 });
    s = play(s);
    const view = viewFor(s, "blue");
    const worn = s.modules.wear?.worn[0] as string;
    expect(view.cards[worn]).toBeDefined();
    expect(view.deck).toEqual([]);
    expect(view.deckSize).toBe(3);
    // A view can still be played through (the computer opponent searches views); it just draws nothing.
    const next = play(view);
    expect(next.status.kind).toBe("playing");
  });

  it("refuses limits and pile sizes out of range", () => {
    const base: MatchConfig = {
      board: "classic",
      cardSets: ["base"],
      modules: ["wear"],
    };
    expect(validateConfig({ ...base, wearLimit: 0 })).not.toEqual([]);
    expect(() => createInitialState({ ...base, wearLimit: 0 }, "x")).toThrow();
    expect(() => createInitialState({ ...base, wearLimit: 2.5 }, "x")).toThrow();
    expect(() => createInitialState({ ...base, wearPile: 0 }, "x")).toThrow();
    expect(() => createInitialState({ ...base, wearLimit: 20, wearPile: 5 }, "x")).not.toThrow();
  });

  it("replays the same game from the same seed", () => {
    const run = () => {
      let s = game({ limit: 1, pile: 2 });
      for (let i = 0; i < 10; i++) s = play(s);
      return JSON.stringify(s);
    };
    expect(run()).toBe(run());
  });
});
