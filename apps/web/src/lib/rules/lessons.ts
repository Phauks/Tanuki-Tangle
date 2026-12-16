/**
 * The Rules guide's chapters. Each one is words (keys into i18n/en/guide.ts)
 * plus a small example: a match configuration and a list of actions that the
 * real rules engine plays, one step at a time. Nothing here draws or decides
 * a rule; the engine does, so the examples can never disagree with a game.
 *
 * Positions are set up through the board itself: an example's board is the
 * classic 5 by 5 board with its own start squares (and terrain), so
 * createInitialState puts the pieces exactly where the chapter needs them.
 *
 * Square cells are "x,y": x from 0 (Red's left) to 4, y from 0 (Red's back
 * row) to 4 (Blue's back row). Red's temple is "2,0" and Blue's is "2,4".
 */
import { applyAction, createInitialState, rectangleBoard } from "@game/rules";
import type {
  Action,
  BoardDefinition,
  CardId,
  CellId,
  GameState,
  MatchConfig,
  Seat,
  SeatMap,
  StartPosition,
  Terrain,
} from "@game/rules";
import type { MessageKey } from "../i18n/index.svelte";

export type LessonId =
  | "setup"
  | "move"
  | "cards"
  | "capture"
  | "stone"
  | "stream"
  | "pass"
  | "marks"
  | "twoSets"
  | "hex"
  | "windSpirit"
  | "knowledge"
  | "onikage"
  | "draft"
  | "hill"
  | "terrain"
  | "mire"
  | "wear";

export type LessonGroup = "basics" | "cards" | "variants";

/** Card names to put into a chapter's words: placeholder name to card id. */
export type CardWords = Record<string, CardId>;

export interface ExampleStep {
  seat: Seat;
  action: Action;
  /** What this step shows, said after it is played. */
  caption: MessageKey;
  /** Cells to bring forward while this step is on the board. */
  spotlight?: CellId[];
}

export interface Lesson {
  id: LessonId;
  group: LessonGroup;
  title: MessageKey;
  /** The chapter's paragraphs, in order. */
  text: MessageKey[];
  /** Said before the first step, about the starting position. */
  intro: MessageKey;
  /** Cells to bring forward on the starting position. */
  spotlight?: CellId[];
  config: MatchConfig;
  /** The seed for the coin flip and shuffle; examples mostly fix both instead. */
  seed?: string;
  steps: ExampleStep[];
  /** Card names used in the words, filled in through the translation layer. */
  cards?: CardWords;
  /**
   * "Try it" from the starting position. Without a goal the learner just
   * plays (both sides); with "win" the chapter asks for a win in one move.
   */
  goal?: "win";
}

interface Side {
  master: CellId;
  students: CellId[];
}

/**
 * The classic 5 by 5 board with chosen start squares, terrain and hills.
 * Only the cells that matter for a chapter need pieces.
 */
function position(
  id: string,
  red: Side,
  blue: Side,
  extra: { terrain?: Record<CellId, Terrain>; hills?: CellId[] } = {},
): BoardDefinition {
  const board = rectangleBoard(5, 5, `guide-${id}`);
  const start: SeatMap<StartPosition> = { red: { ...red }, blue: { ...blue } };
  return {
    ...board,
    start,
    cells: board.cells.map((cell) =>
      extra.terrain?.[cell.id] ? { ...cell, terrain: extra.terrain[cell.id] } : cell,
    ),
    ...(extra.hills ? { hills: extra.hills } : {}),
  };
}

const move = (
  card: CardId,
  from: CellId,
  to: CellId,
  more: Partial<Extract<Action, { type: "move" }>> = {},
): Action => ({ type: "move", card, from, to, ...more });

/** Cards are dealt in this order: Red, Red, Blue, Blue, then the waiting card. */
function deal(red: [CardId, CardId], blue: [CardId, CardId], waiting: CardId, ...rest: CardId[]): CardId[] {
  return [...red, ...blue, waiting, ...rest];
}

export const LESSONS: Lesson[] = [
  {
    id: "setup",
    group: "basics",
    title: "guide.lessons.setup.title",
    text: ["guide.lessons.setup.p1", "guide.lessons.setup.p2", "guide.lessons.setup.p3"],
    intro: "guide.lessons.setup.intro",
    spotlight: ["2,0", "2,4"],
    config: {
      board: "classic",
      cardSets: ["base"],
      modules: [],
      cards: deal(["base/tiger", "base/crab"], ["base/monkey", "base/frog"], "base/rabbit"),
    },
    seed: "rules-guide",
    steps: [],
  },
  {
    id: "move",
    group: "basics",
    title: "guide.lessons.move.title",
    text: ["guide.lessons.move.p1", "guide.lessons.move.p2", "guide.lessons.move.p3"],
    intro: "guide.lessons.move.intro",
    config: {
      board: "classic",
      cardSets: ["base"],
      modules: [],
      firstPlayer: "red",
      cards: deal(["base/tiger", "base/crab"], ["base/monkey", "base/frog"], "base/rabbit"),
    },
    cards: { tiger: "base/tiger", crab: "base/crab", monkey: "base/monkey", rabbit: "base/rabbit" },
    steps: [
      { seat: "red", action: move("base/tiger", "1,0", "1,2"), caption: "guide.lessons.move.s1" },
      { seat: "blue", action: move("base/monkey", "3,4", "4,3"), caption: "guide.lessons.move.s2" },
      { seat: "red", action: move("base/rabbit", "2,0", "3,1"), caption: "guide.lessons.move.s3" },
    ],
  },
  {
    id: "cards",
    group: "basics",
    title: "guide.lessons.cards.title",
    text: ["guide.lessons.cards.p1", "guide.lessons.cards.p2"],
    intro: "guide.lessons.cards.intro",
    config: {
      board: "classic",
      cardSets: ["base"],
      modules: [],
      firstPlayer: "red",
      cards: deal(["base/tiger", "base/crab"], ["base/monkey", "base/frog"], "base/rabbit"),
    },
    cards: { tiger: "base/tiger", frog: "base/frog", rabbit: "base/rabbit" },
    steps: [
      { seat: "red", action: move("base/tiger", "1,0", "1,2"), caption: "guide.lessons.cards.s1" },
      { seat: "blue", action: move("base/frog", "0,4", "1,3"), caption: "guide.lessons.cards.s2" },
      { seat: "red", action: move("base/rabbit", "3,0", "4,1"), caption: "guide.lessons.cards.s3" },
    ],
  },
  {
    id: "capture",
    group: "basics",
    title: "guide.lessons.capture.title",
    text: ["guide.lessons.capture.p1", "guide.lessons.capture.p2"],
    intro: "guide.lessons.capture.intro",
    config: {
      board: position(
        "capture",
        { master: "2,0", students: ["1,1", "3,0"] },
        { master: "2,4", students: ["1,2", "3,3"] },
      ),
      cardSets: ["base"],
      modules: [],
      firstPlayer: "red",
      cards: deal(["base/tiger", "base/crane"], ["base/monkey", "base/crab"], "base/boar"),
    },
    cards: { tiger: "base/tiger", monkey: "base/monkey" },
    steps: [
      {
        seat: "red",
        action: move("base/tiger", "1,1", "1,3"),
        caption: "guide.lessons.capture.s1",
        spotlight: ["1,1", "1,2", "1,3"],
      },
      { seat: "blue", action: move("base/monkey", "2,4", "1,3"), caption: "guide.lessons.capture.s2" },
    ],
  },
  {
    id: "stone",
    group: "basics",
    title: "guide.lessons.stone.title",
    text: ["guide.lessons.stone.p1"],
    intro: "guide.lessons.stone.intro",
    config: {
      board: position(
        "stone",
        { master: "2,0", students: ["2,2", "0,1"] },
        { master: "3,3", students: ["0,4", "4,4"] },
      ),
      cardSets: ["base"],
      modules: [],
      firstPlayer: "red",
      cards: deal(["base/monkey", "base/crab"], ["base/boar", "base/frog"], "base/tiger"),
    },
    cards: { monkey: "base/monkey" },
    steps: [{ seat: "red", action: move("base/monkey", "2,2", "3,3"), caption: "guide.lessons.stone.s1" }],
    goal: "win",
  },
  {
    id: "stream",
    group: "basics",
    title: "guide.lessons.stream.title",
    text: ["guide.lessons.stream.p1"],
    intro: "guide.lessons.stream.intro",
    spotlight: ["2,4"],
    config: {
      board: position(
        "stream",
        { master: "2,2", students: ["0,1", "4,1"] },
        { master: "4,4", students: ["0,4", "1,4"] },
      ),
      cardSets: ["base"],
      modules: [],
      firstPlayer: "red",
      cards: deal(["base/tiger", "base/crab"], ["base/monkey", "base/boar"], "base/frog"),
    },
    cards: { tiger: "base/tiger" },
    steps: [{ seat: "red", action: move("base/tiger", "2,2", "2,4"), caption: "guide.lessons.stream.s1" }],
    goal: "win",
  },
  {
    id: "pass",
    group: "basics",
    title: "guide.lessons.pass.title",
    text: ["guide.lessons.pass.p1", "guide.lessons.pass.p2"],
    intro: "guide.lessons.pass.intro",
    config: {
      board: position(
        "pass",
        { master: "2,2", students: ["1,3", "3,2"] },
        { master: "0,0", students: ["1,0", "2,0", "3,0", "4,0"] },
      ),
      cardSets: ["base"],
      modules: [],
      firstPlayer: "blue",
      cards: deal(["base/tiger", "base/boar"], ["base/elephant", "base/crab"], "base/ox"),
    },
    cards: { elephant: "base/elephant", crab: "base/crab", ox: "base/ox", boar: "base/boar" },
    steps: [
      { seat: "blue", action: { type: "pass", card: "base/crab" }, caption: "guide.lessons.pass.s1" },
      { seat: "red", action: move("base/boar", "1,3", "1,4"), caption: "guide.lessons.pass.s2" },
    ],
  },
  {
    id: "marks",
    group: "cards",
    title: "guide.lessons.marks.title",
    text: ["guide.lessons.marks.p1", "guide.lessons.marks.p2"],
    intro: "guide.lessons.marks.intro",
    spotlight: ["1,3", "3,3", "1,2", "3,2"],
    config: {
      board: position(
        "marks",
        { master: "2,0", students: ["2,2", "0,0"] },
        { master: "2,4", students: ["1,3", "3,3"] },
      ),
      cardSets: ["forgotten-moves"],
      modules: [],
      firstPlayer: "red",
      cards: deal(
        ["forgotten-moves/wolf", "forgotten-moves/crocodile"],
        ["forgotten-moves/stork", "forgotten-moves/flamingo"],
        "forgotten-moves/peacock",
      ),
    },
    cards: { wolf: "forgotten-moves/wolf" },
    steps: [
      { seat: "red", action: move("forgotten-moves/wolf", "2,2", "3,3"), caption: "guide.lessons.marks.s1" },
    ],
  },
  {
    id: "twoSets",
    group: "cards",
    title: "guide.lessons.twoSets.title",
    text: ["guide.lessons.twoSets.p1"],
    intro: "guide.lessons.twoSets.intro",
    config: {
      board: "classic",
      cardSets: ["forgotten-moves"],
      modules: [],
      firstPlayer: "red",
      cards: deal(
        ["forgotten-moves/koala", "forgotten-moves/koi"],
        ["forgotten-moves/stork", "forgotten-moves/flamingo"],
        "forgotten-moves/peacock",
      ),
    },
    cards: { koala: "forgotten-moves/koala", koi: "forgotten-moves/koi" },
    steps: [
      {
        seat: "red",
        action: move("forgotten-moves/koala", "2,0", "3,1"),
        caption: "guide.lessons.twoSets.s1",
      },
      {
        seat: "blue",
        action: move("forgotten-moves/stork", "1,4", "2,3"),
        caption: "guide.lessons.twoSets.s2",
      },
      { seat: "red", action: move("forgotten-moves/koi", "1,0", "1,1"), caption: "guide.lessons.twoSets.s3" },
    ],
  },
  {
    id: "hex",
    group: "cards",
    title: "guide.lessons.hex.title",
    text: ["guide.lessons.hex.p1", "guide.lessons.hex.p2"],
    intro: "guide.lessons.hex.intro",
    config: {
      board: "hexitama",
      cardSets: ["hexitama"],
      modules: [],
      firstPlayer: "red",
      cards: deal(
        ["hexitama/boar", "hexitama/eagle"],
        ["hexitama/monkey", "hexitama/horse"],
        "hexitama/goose",
      ),
    },
    cards: { boar: "hexitama/boar", monkey: "hexitama/monkey" },
    steps: [
      { seat: "red", action: move("hexitama/boar", "-1,3", "-1,2"), caption: "guide.lessons.hex.s1" },
      { seat: "blue", action: move("hexitama/monkey", "1,-3", "0,-2"), caption: "guide.lessons.hex.s2" },
    ],
  },
  {
    id: "windSpirit",
    group: "variants",
    title: "guide.lessons.windSpirit.title",
    text: ["guide.lessons.windSpirit.p1", "guide.lessons.windSpirit.p2"],
    intro: "guide.lessons.windSpirit.intro",
    config: {
      board: "classic",
      cardSets: ["base", "forgotten-moves"],
      modules: ["wind-spirit"],
      firstPlayer: "red",
      cards: deal(["base/crab", "forgotten-moves/whale"], ["base/boar", "base/tiger"], "base/monkey"),
    },
    cards: { crab: "base/crab", whale: "forgotten-moves/whale", boar: "base/boar" },
    steps: [
      { seat: "red", action: move("base/crab", "2,2", "0,2"), caption: "guide.lessons.windSpirit.s1" },
      { seat: "blue", action: move("base/boar", "1,4", "1,3"), caption: "guide.lessons.windSpirit.s2" },
      {
        seat: "red",
        action: move("forgotten-moves/whale", "0,0", "0,1", { spiritTo: "1,3" }),
        caption: "guide.lessons.windSpirit.s3",
      },
    ],
  },
  {
    id: "knowledge",
    group: "variants",
    title: "guide.lessons.knowledge.title",
    text: ["guide.lessons.knowledge.p1", "guide.lessons.knowledge.p2"],
    intro: "guide.lessons.knowledge.intro",
    config: {
      board: position(
        "knowledge",
        { master: "2,0", students: ["2,2", "0,0"] },
        { master: "2,4", students: ["2,3", "4,4"] },
      ),
      cardSets: ["base"],
      modules: ["knowledge"],
      firstPlayer: "red",
      cards: deal(
        ["base/crab", "base/tiger"],
        ["base/monkey", "base/frog"],
        "base/rabbit",
        "base/ox",
        "base/eel",
      ),
    },
    cards: { crab: "base/crab", ox: "base/ox", monkey: "base/monkey" },
    steps: [
      { seat: "red", action: move("base/crab", "2,2", "2,3"), caption: "guide.lessons.knowledge.s1" },
      {
        seat: "blue",
        action: move("base/monkey", "2,4", "1,3", { take: "base/ox" }),
        caption: "guide.lessons.knowledge.s2",
      },
    ],
  },
  {
    id: "onikage",
    group: "variants",
    title: "guide.lessons.onikage.title",
    text: ["guide.lessons.onikage.p1", "guide.lessons.onikage.p2"],
    intro: "guide.lessons.onikage.intro",
    config: {
      board: "classic",
      cardSets: ["onikage"],
      modules: ["onikage"],
      firstPlayer: "red",
      cards: deal(["onikage/boar", "onikage/crab"], ["onikage/crane", "onikage/bear"], "onikage/cobra"),
    },
    cards: { boar: "onikage/boar" },
    steps: [
      {
        seat: "red",
        action: { type: "choose-ninja", piece: "red-student-2" },
        caption: "guide.lessons.onikage.s1",
      },
      {
        seat: "blue",
        action: { type: "choose-ninja", piece: "blue-student-3" },
        caption: "guide.lessons.onikage.s2",
      },
      {
        seat: "red",
        action: move("onikage/boar", "1,0", "1,2", { reveal: true }),
        caption: "guide.lessons.onikage.s3",
      },
    ],
  },
  {
    id: "draft",
    group: "variants",
    title: "guide.lessons.draft.title",
    text: ["guide.lessons.draft.p1"],
    intro: "guide.lessons.draft.intro",
    config: {
      board: "classic",
      cardSets: ["base"],
      modules: ["draft"],
      firstPlayer: "red",
      cards: ["base/tiger", "base/crab", "base/monkey", "base/frog", "base/rabbit"],
    },
    cards: {
      tiger: "base/tiger",
      crab: "base/crab",
      monkey: "base/monkey",
      frog: "base/frog",
      rabbit: "base/rabbit",
    },
    steps: [
      {
        seat: "blue",
        action: { type: "draft-pick", card: "base/monkey" },
        caption: "guide.lessons.draft.s1",
      },
      { seat: "red", action: { type: "draft-pick", card: "base/tiger" }, caption: "guide.lessons.draft.s2" },
      { seat: "blue", action: { type: "draft-pick", card: "base/frog" }, caption: "guide.lessons.draft.s3" },
      { seat: "red", action: { type: "draft-pick", card: "base/crab" }, caption: "guide.lessons.draft.s4" },
    ],
  },
  {
    id: "hill",
    group: "variants",
    title: "guide.lessons.hill.title",
    text: ["guide.lessons.hill.p1"],
    intro: "guide.lessons.hill.intro",
    spotlight: ["2,2"],
    config: {
      board: position(
        "hill",
        { master: "2,0", students: ["2,1", "0,0"] },
        { master: "2,4", students: ["0,4", "4,4"] },
      ),
      cardSets: ["base"],
      modules: ["hill"],
      hillTurns: 2,
      firstPlayer: "red",
      cards: deal(["base/boar", "base/ox"], ["base/crab", "base/tiger"], "base/rabbit"),
    },
    steps: [
      { seat: "red", action: move("base/boar", "2,1", "2,2"), caption: "guide.lessons.hill.s1" },
      { seat: "blue", action: move("base/crab", "0,4", "0,3"), caption: "guide.lessons.hill.s2" },
      { seat: "red", action: move("base/ox", "2,0", "2,1"), caption: "guide.lessons.hill.s3" },
    ],
  },
  {
    id: "terrain",
    group: "variants",
    title: "guide.lessons.terrain.title",
    text: ["guide.lessons.terrain.p1", "guide.lessons.terrain.p2"],
    intro: "guide.lessons.terrain.intro",
    config: {
      board: position(
        "terrain",
        { master: "2,0", students: ["2,1", "4,0"] },
        { master: "2,4", students: ["3,1", "0,4"] },
        {
          terrain: {
            "2,1": "sand",
            "3,1": "wood",
            "1,2": "stone",
            "3,3": "water",
            "0,2": "grass",
            "4,2": "grass",
          },
        },
      ),
      cardSets: ["base"],
      modules: ["terrain"],
      firstPlayer: "red",
      cards: deal(["base/boar", "base/tiger"], ["base/crab", "base/horse"], "base/monkey"),
    },
    cards: { boar: "base/boar", tiger: "base/tiger", monkey: "base/monkey" },
    steps: [
      {
        seat: "red",
        action: move("base/boar", "2,1", "2,2"),
        caption: "guide.lessons.terrain.s1",
        spotlight: ["2,1", "2,2"],
      },
      { seat: "blue", action: move("base/crab", "0,4", "0,3"), caption: "guide.lessons.terrain.s2" },
      {
        seat: "red",
        action: move("base/monkey", "2,0", "3,1"),
        caption: "guide.lessons.terrain.s3",
        spotlight: ["3,1"],
      },
    ],
  },
  {
    id: "mire",
    group: "variants",
    title: "guide.lessons.mire.title",
    text: ["guide.lessons.mire.p1", "guide.lessons.mire.p2"],
    intro: "guide.lessons.mire.intro",
    spotlight: ["1,2", "3,1"],
    config: {
      board: position(
        "mire",
        { master: "2,0", students: ["1,1", "3,1"] },
        { master: "2,4", students: ["0,4", "4,4"] },
        { terrain: { "1,2": "mire", "3,1": "sinkhole" } },
      ),
      cardSets: ["base"],
      modules: ["terrain"],
      sinkholeTurns: 2,
      firstPlayer: "red",
      cards: deal(["base/boar", "base/ox"], ["base/crab", "base/horse"], "base/tiger"),
    },
    steps: [
      { seat: "red", action: move("base/boar", "1,1", "1,2"), caption: "guide.lessons.mire.s1" },
      { seat: "blue", action: move("base/crab", "0,4", "0,3"), caption: "guide.lessons.mire.s2" },
      {
        seat: "red",
        action: move("base/ox", "3,1", "3,2"),
        caption: "guide.lessons.mire.s3",
        spotlight: ["3,1"],
      },
      { seat: "blue", action: move("base/horse", "4,4", "4,3"), caption: "guide.lessons.mire.s4" },
    ],
  },
  {
    id: "wear",
    group: "variants",
    title: "guide.lessons.wear.title",
    text: ["guide.lessons.wear.p1", "guide.lessons.wear.p2"],
    intro: "guide.lessons.wear.intro",
    config: {
      board: "classic",
      cardSets: ["base"],
      modules: ["wear"],
      wearLimit: 2,
      firstPlayer: "red",
      cards: deal(
        ["base/tiger", "base/crab"],
        ["base/monkey", "base/frog"],
        "base/rabbit",
        "base/ox",
        "base/eel",
      ),
    },
    cards: { tiger: "base/tiger", ox: "base/ox" },
    steps: [
      { seat: "red", action: move("base/tiger", "1,0", "1,2"), caption: "guide.lessons.wear.s1" },
      { seat: "blue", action: move("base/monkey", "3,4", "4,3"), caption: "guide.lessons.wear.s2" },
      { seat: "red", action: move("base/crab", "3,0", "3,1"), caption: "guide.lessons.wear.s3" },
      { seat: "blue", action: move("base/tiger", "0,4", "0,2"), caption: "guide.lessons.wear.s4" },
    ],
  },
];

export const LESSON_GROUPS: LessonGroup[] = ["basics", "cards", "variants"];

/** Every position of a chapter's example: the start, then one per step that the engine played. */
export interface PlayedExample {
  states: GameState[];
  /** Set when the engine refused a step: the guide shows the steps before it. */
  problem: string | null;
}

export function playExample(lesson: Lesson): PlayedExample {
  let state: GameState;
  try {
    state = createInitialState(lesson.config, lesson.seed ?? `rules-guide-${lesson.id}`);
  } catch (error) {
    return { states: [], problem: (error as Error).message };
  }
  const states = [state];
  for (const [index, step] of lesson.steps.entries()) {
    const result = applyAction(state, step.seat, step.action);
    if (!result.ok) return { states, problem: `Step ${index + 1}: ${result.reason}` };
    state = result.state;
    states.push(state);
  }
  return { states, problem: null };
}
