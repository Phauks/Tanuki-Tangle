/**
 * Shared types for the rules engine. Everything here is plain JSON data so a
 * game state can be stored, sent over a socket and replayed without classes.
 */

/**
 * The seats around the table. A two player game uses Red (bottom of the board)
 * and Blue (top). Three and four player games add Green and Gold; a board says
 * which seats it has, where each sits and which way each faces. Seat ids are
 * only names: the screen shows each player's picked colour.
 */
export type Seat = "red" | "blue" | "green" | "gold";

/** Every seat the engine knows, in no particular turn order. */
export const ALL_SEATS: readonly Seat[] = ["red", "blue", "green", "gold"];

/** The seats of a two player game, in turn order. */
export const TWO_PLAYER_SEATS: readonly Seat[] = ["red", "blue"];

/**
 * The seats of a two player game. Kept for code that only handles two players;
 * use `seatsOf(state)` for the seats of a particular game.
 */
export const SEATS: readonly Seat[] = TWO_PLAYER_SEATS;

/** Most players a game can have. */
export const MAX_PLAYERS = 4;

/** A value for some of the seats, such as the hands of the seats in one game. */
export type SeatMap<T> = Partial<Record<Seat, T>>;

/**
 * The player across the table in a two player game. For games with more
 * players use `nextSeat`, `opponentsOf` or `seatsOf`.
 */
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
  /**
   * The seats this board has room for, in turn order (clockwise around the
   * table). Missing means Red and Blue. Every seat listed needs a start and a temple.
   */
  seats?: Seat[];
  start: SeatMap<StartPosition>;
  /** The temple a seat defends. Reaching another seat's temple with your Master wins. */
  temples: SeatMap<CellId>;
  /**
   * More temples a seat defends, for boards with several winning cells. Use
   * `templesOf(board, seat)` to get all of a seat's temples.
   */
  extraTemples?: SeatMap<CellId[]>;
  /**
   * Which way each seat faces, as turns of the board from Red's view: quarter
   * turns clockwise on square boards (0 to 3), sixth turns on hex boards (0 to 5).
   * A card is read turned the same way. Missing means Red faces 0 and Blue the
   * half turn (2 on square boards, 3 on hex boards); other seats need a value.
   * Use `facingOf(board, seat)` to read it.
   */
  facing?: SeatMap<number>;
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

export type ModuleId = "knowledge" | "onikage" | "draft" | "wind-spirit" | "terrain" | "hill" | "wear";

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
  /** Worn-out cards: how many times a card may be played before it wears out (1 to 20, default 3). */
  wearLimit?: number;
  /**
   * Worn-out cards: how many leftover cards form the bonus pile that replaces
   * worn-out cards (1 to 100). Leave out to use every leftover card.
   */
  wearPile?: number;
  /** Terrain rules: how many turns a sinkhole stays closed after a piece leaves it (1 to 10, default 2). Each player's turn counts. */
  sinkholeTurns?: number;
  /** Skip the coin flip and give the first turn to this seat. */
  firstPlayer?: Seat;
  /**
   * Which of the board's seats play, at least two. Missing means every seat the
   * board has. Turn order follows the board's order.
   */
  seats?: Seat[];
  /**
   * Partners, for games of three or more players, such as two teams of two.
   * Partners never capture each other's pieces and win together. Seats not in
   * any team play alone. Missing means everyone plays alone.
   */
  teams?: Seat[][];
  /**
   * How a game of three or more players ends. "last-standing" (the default):
   * a player whose Master is captured, or whose temple an opposing Master
   * reaches, is out; their pieces and cards leave the game, and the last side
   * left wins. "first-win": the first capture of any Master, or the first
   * Master on another player's temple, wins at once. Two player games end the
   * same way under both.
   */
  ending?: GameEnding;
}

export type GameEnding = "last-standing" | "first-win";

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
  | {
      kind: "finished";
      /** The seat that won (in a team game, the one whose move won it), or null for no winner. */
      winner: Seat | null;
      reason: WinReason;
      /**
       * Games of three or more players: every winning seat, the winner and its
       * partners. Missing in two player games. Read with `winnersOf(status)`.
       */
      winners?: Seat[];
    };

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
  /** Worn-out cards: `card` was played `uses` times and left the game; `replacement` is the new waiting card. */
  | { type: "card-worn"; seat: Seat; card: CardId; replacement: CardId; uses: number }
  /** Worn-out cards: the replacement pile ran out, so `count` worn-out cards were shuffled into a new one. */
  | { type: "worn-reshuffled"; count: number }
  /** Terrain rules: a piece moved into a mire and is held there; it cannot move until after turn `until`. */
  | { type: "piece-stuck"; piece: PieceId; at: CellId; until: number }
  /** Terrain rules: a piece left a sinkhole, which caves in; nothing may enter it until after turn `until`. */
  | { type: "cell-closed"; at: CellId; until: number }
  /**
   * Three or more players: a seat is out of the game. Its remaining pieces
   * (listed) leave the board and its cards leave play. `by` is the seat whose
   * move put it out, missing when it resigned.
   */
  | { type: "seat-out"; seat: Seat; reason: WinReason; by?: Seat; pieces: PieceId[] };

export interface KnowledgeState {
  /** Face-up cards each player may take instead of the waiting card. */
  reserve: SeatMap<CardId[]>;
}

export interface OniKageState {
  /** Secret: which Student is each player's disguised Ninja. Hidden from the other seat. */
  ninja: SeatMap<PieceId | null>;
  chosen: SeatMap<boolean>;
  revealed: SeatMap<boolean>;
}

export interface DraftState {
  /** Face-up cards still to be picked. */
  pool: CardId[];
  /** Whose pick it is, in order. */
  order: Seat[];
}

export interface HillState {
  /** Turns in a row each seat has ended with a piece on a hill. */
  held: SeatMap<number>;
  /** Turns needed to win. */
  needed: number;
}

export interface TerrainState {
  /** Pieces held by a mire, with the last turn number (moveNumber) they are held for. */
  stuck: Record<PieceId, number>;
  /** Sinkholes that have caved in, with the last turn number (moveNumber) they stay closed for. */
  closed: Record<CellId, number>;
}

export interface WearState {
  /** Plays before a card wears out. */
  limit: number;
  /** Times each card in play has been played since it came into the game. */
  uses: Record<CardId, number>;
  /** Worn-out cards, face up, oldest first. */
  worn: CardId[];
}

export interface ModuleStates {
  hill?: HillState;
  wear?: WearState;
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
  /**
   * Every seat in this game, in turn order, including seats that are out.
   * Missing in states saved before three and four player games: read it with
   * `seatsOf(state)`, which gives Red and Blue then.
   */
  seats?: Seat[];
  /** Seats that are out of the game, in the order they went out. Missing means none. */
  out?: Seat[];
  /** Each seat's hand. A seat that is out has an empty hand. Read with `handOf(state, seat)`. */
  hands: SeatMap<CardId[]>;
  /** The card waiting beside the board for the next player to take: the card the last player used. */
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
