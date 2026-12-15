/**
 * Shared types for the rules engine. Everything here is plain JSON data so a
 * game state can be stored, sent over a socket and replayed without classes.
 */

/** The two players. Red starts at the bottom of the board, Blue at the top. */
export type Seat = "red" | "blue";

export const SEATS: readonly Seat[] = ["red", "blue"];

export function otherSeat(seat: Seat): Seat {
  return seat === "red" ? "blue" : "red";
}

/** A cell id is the cell's coordinates joined by a comma, such as "2,0". */
export type CellId = string;
export type CardId = string;
export type PieceId = string;

/** How card offsets are read on a board. */
export type Topology = "square" | "hex";

/**
 * What a cell is made of. For now terrain only changes how a cell is drawn;
 * rule modules can give it effects later (water that blocks landing, say).
 */
export type Terrain = "grass" | "stone" | "wood" | "water" | "sand" | "mire" | "sinkhole";

export const TERRAINS: readonly Terrain[] = ["grass", "stone", "wood", "water", "sand", "mire", "sinkhole"];

export interface BoardCell {
  id: CellId;
  /** Missing means plain ground. */
  terrain?: Terrain;
  /** Square boards: column and row, with row 0 at Red's side. Hex boards: axial q and r. */
  x: number;
  y: number;
}

export interface StartPosition {
  master: CellId;
  students: CellId[];
}

/**
 * A board is just a list of cells plus where each side starts and which cell
 * is each side's temple. Any shape works: rectangles, hexagons, boards with holes.
 */
export interface BoardDefinition {
  id: string;
  name: string;
  topology: Topology;
  cells: BoardCell[];
  start: Record<Seat, StartPosition>;
  /** The temple a seat defends. Reaching the other seat's temple with your Master wins. */
  temples: Record<Seat, CellId>;
  /**
   * More temples a seat defends, for boards with several winning cells. Use
   * `templesOf(board, seat)` to get all of a seat's temples.
   */
  extraTemples?: Partial<Record<Seat, CellId[]>>;
  /** Hill cells for the Hold the hill rule. Without any, the center cell is the hill. */
  hills?: CellId[];
  /** Where a neutral piece such as the Wind Spirit starts. */
  center: CellId;
}

/** A card square that only counts under a condition (Forgotten Moves). */
export type MoveCondition = "move-only" | "capture-only";

/** Which of your pieces a card square applies to (dual cards). */
export type PieceFilter = "master" | "student";

export interface CardMove {
  /**
   * Offset from the moving piece, as seen by the player holding the card.
   * Square: [right, forward]. Hex: axial [q, r], where forward is [0, -1].
   */
  offset: [number, number];
  when?: MoveCondition;
  piece?: PieceFilter;
}

export interface CardDefinition {
  id: CardId;
  name: string;
  /**
   * Flavor text: a saying or bit of story printed on the card. It never says how
   * the card plays and has no effect on the rules (at most 200 characters for custom cards).
   */
  flavorText?: string;
  /**
   * A short character shown on the card like a stamped seal, such as a kanji for
   * its animal (虎 for Tiger). Any script; at most 4 characters for custom cards.
   * Shown as typed, never translated.
   */
  glyph?: string;
  set: CardSetId;
  topology: Topology;
  moves: CardMove[];
  /** Wind Spirit cards: after moving your own piece, the Wind Spirit moves by these. */
  spiritMoves?: CardMove[];
  /** OniKage: the square only a disguised Ninja may use, once, to reveal itself. */
  shuriken?: [number, number];
  /** Rule modules that must be on for this card to be dealt. */
  requires?: ModuleId[];
}

export type CardSetId =
  | "base"
  | "senseis-path"
  | "promo"
  | "way-of-the-wind"
  | "hexitama"
  | "forgotten-moves"
  | "onikage"
  | "custom";

export type ModuleId = "knowledge" | "onikage" | "draft" | "wind-spirit" | "terrain" | "hill";

export type PieceRole = "master" | "student" | "spirit";

export interface Piece {
  id: PieceId;
  /** null for neutral pieces such as the Wind Spirit. */
  owner: Seat | null;
  role: PieceRole;
  cell: CellId;
}

export interface MatchConfig {
  /** A preset board id ("classic", "hexitama") or a full board definition. */
  board: string | BoardDefinition;
  /** Card sets to shuffle into the deck. Ignored when `cards` is given. */
  cardSets: CardSetId[];
  /** Exact cards to deal, in order: Red, Red, Blue, Blue, spare. Rest form the deck. */
  cards?: CardId[];
  /** Cards switched off: left out of the deck even though their set is on. */
  excludedCards?: CardId[];
  /**
   * Cards made by players. Their ids must start with "custom/" and their set is
   * "custom"; put "custom" in cardSets to shuffle them in, or list them in cards.
   */
  customCards?: CardDefinition[];
  modules: ModuleId[];
  /** Hold the hill: how many of your turns in a row you must end on a hill to win (1 to 20, default 3). */
  hillTurns?: number;
  /** Terrain rules: how many turns a sinkhole stays closed after a piece leaves it (1 to 10, default 2). Each player's turn counts. */
  sinkholeTurns?: number;
  /** Skip the coin flip and give the first turn to this seat. */
  firstPlayer?: Seat;
}

export type Action =
  | {
      type: "move";
      card: CardId;
      /** The cell of the piece being moved. The Wind Spirit's cell moves the Wind Spirit. */
      from: CellId;
      to: CellId;
      /** Wind Spirit cards: where the Wind Spirit goes after your piece. */
      spiritTo?: CellId;
      /** Knowledge: which card to take into your hand instead of the waiting card. */
      take?: CardId;
      /** OniKage: this move uses the card's shuriken square and reveals your Ninja. */
      reveal?: boolean;
    }
  | { type: "pass"; card: CardId; take?: CardId }
  | { type: "resign" }
  | { type: "draft-pick"; card: CardId }
  | { type: "choose-ninja"; piece: PieceId };

export type Status =
  | { kind: "setup"; waitingFor: Seat[] }
  | { kind: "playing"; toMove: Seat }
  | { kind: "finished"; winner: Seat | null; reason: WinReason };

export type WinReason = "captured-master" | "reached-temple" | "held-hill" | "resigned";

/** Things that happened during one action, in order. Meant for animation. */
export type GameEvent =
  | { type: "coin-flip"; winner: Seat }
  | { type: "piece-moved"; piece: PieceId; from: CellId; to: CellId }
  | { type: "piece-captured"; piece: PieceId; at: CellId }
  | { type: "spirit-swapped"; spirit: PieceId; student: PieceId; spiritTo: CellId; studentTo: CellId }
  | { type: "card-used"; seat: Seat; card: CardId }
  | { type: "card-taken"; seat: Seat; card: CardId; fromReserve: boolean }
  | { type: "passed"; seat: Seat }
  | { type: "ninja-revealed"; seat: Seat; piece: PieceId }
  | { type: "ninja-chosen"; seat: Seat }
  | { type: "reserve-drawn"; seat: Seat; card: CardId }
  | { type: "draft-picked"; seat: Seat; card: CardId }
  | { type: "setup-finished" }
  | { type: "game-over"; winner: Seat | null; reason: WinReason }
  /** Hold the hill: a seat ended its turn on a hill cell, `count` turns in a row of `needed`. */
  | { type: "hill-held"; seat: Seat; count: number; needed: number }
  /** Terrain rules: a piece moved into a mire and is held there; it cannot move until after turn `until`. */
  | { type: "piece-stuck"; piece: PieceId; at: CellId; until: number }
  /** Terrain rules: a piece left a sinkhole, which caves in; nothing may enter it until after turn `until`. */
  | { type: "cell-closed"; at: CellId; until: number };

export interface KnowledgeState {
  /** Face-up cards each player may take instead of the waiting card. */
  reserve: Record<Seat, CardId[]>;
}

export interface OniKageState {
  /** Secret: which Student is each player's disguised Ninja. Hidden from the other seat. */
  ninja: Record<Seat, PieceId | null>;
  chosen: Record<Seat, boolean>;
  revealed: Record<Seat, boolean>;
}

export interface DraftState {
  /** Face-up cards still to be picked. */
  pool: CardId[];
  /** Whose pick it is, in order. */
  order: Seat[];
}

export interface HillState {
  /** Turns in a row each seat has ended with a piece on a hill. */
  held: Record<Seat, number>;
  /** Turns needed to win. */
  needed: number;
}

export interface TerrainState {
  /** Pieces held by a mire, with the last turn number (moveNumber) they are held for. */
  stuck: Record<PieceId, number>;
  /** Sinkholes that have caved in, with the last turn number (moveNumber) they stay closed for. */
  closed: Record<CellId, number>;
}

export interface ModuleStates {
  hill?: HillState;
  terrain?: TerrainState;
  knowledge?: KnowledgeState;
  onikage?: OniKageState;
  draft?: DraftState;
}

export interface GameState {
  rulesVersion: number;
  config: MatchConfig;
  board: BoardDefinition;
  /** Every card used in this match, so a view can draw them without a lookup table. */
  cards: Record<CardId, CardDefinition>;
  pieces: Piece[];
  /** Captured pieces, kept for display. */
  captured: Piece[];
  hands: Record<Seat, CardId[]>;
  /** The card waiting beside the board for the next player to take. */
  spare: CardId | null;
  /** Undealt cards, top first. Hidden in player views. */
  deck: CardId[];
  deckSize: number;
  firstPlayer: Seat;
  status: Status;
  /** Number of turns played, setup actions excluded. */
  moveNumber: number;
  /** Seeded random number generator state. Hidden in player views. */
  random: number;
  modules: ModuleStates;
  /** Events from the most recent action. */
  lastEvents: GameEvent[];
  /** True when this is a filtered view rather than the full state. */
  redacted?: boolean;
}

export type ActionResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; reason: string };
