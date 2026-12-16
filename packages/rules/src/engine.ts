import { BOARD_PRESETS, boardIndex, boardSeats, stepFrom, templesOf, validateBoard } from "./boards";
import { ALL_CARDS } from "./cards";
import { validateCustomCard } from "./custom-cards";
import { MODULE_ORDER, RULE_MODULES } from "./modules";
import type { MoveHelpers, RuleModule } from "./modules";
import { nextRandom, seedFromString, shuffle } from "./random";
import {
  activeSeats,
  handOf,
  isInGame,
  nextSeat,
  opponentsOf,
  outSeats,
  sameSide,
  seatsOf,
  sideOf,
} from "./seats";
import { ALL_SEATS } from "./types";
import type {
  Action,
  ActionResult,
  BoardDefinition,
  CardDefinition,
  CardId,
  CardMove,
  CellId,
  GameEvent,
  GameState,
  MatchConfig,
  ModuleId,
  Piece,
  Seat,
  Status,
  WinReason,
} from "./types";

/** Bump when the shape of GameState or the rules change in a way old saved states cannot follow. */
export const RULES_VERSION = 1;

export const defaultMatchConfig: MatchConfig = {
  board: "classic",
  cardSets: ["base"],
  modules: [],
};

type MoveAction = Extract<Action, { type: "move" }>;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Copies the parts of a state that actions change. The board, the card
 * definitions and the configuration never change after creation, so the copy
 * shares them with the original; nothing in the engine writes to them.
 */
function copyState(state: GameState): GameState {
  const { board, cards, config, ...rest } = state;
  return { ...clone(rest), board, cards, config };
}

function activeModules(state: GameState): RuleModule[] {
  return MODULE_ORDER.filter((id) => state.config.modules.includes(id)).map((id) => RULE_MODULES[id]);
}

function hasModule(state: GameState, id: ModuleId): boolean {
  return state.config.modules.includes(id);
}

function resolveBoard(board: MatchConfig["board"]): BoardDefinition {
  if (typeof board === "string") {
    const make = BOARD_PRESETS[board];
    if (!make) throw new Error(`Unknown board "${board}".`);
    return make();
  }
  const problem = validateBoard(board);
  if (problem) throw new Error(problem);
  return clone(board);
}

/** The built-in cards plus this match's custom cards, after checking each custom card. */
function cardLibrary(config: MatchConfig): Record<CardId, CardDefinition> {
  const custom = config.customCards ?? [];
  if (!Array.isArray(custom)) throw new Error("Custom cards must be a list.");
  if (custom.length > 200) throw new Error("Too many custom cards.");
  const library: Record<CardId, CardDefinition> = { ...ALL_CARDS };
  for (const card of custom) {
    const problem = validateCustomCard(card);
    if (problem) throw new Error(problem);
    if (library[card.id]) throw new Error(`Card id "${card.id}" is used twice.`);
    library[card.id] = card;
  }
  return library;
}

/** Checks a match configuration. Returns a list of problems, empty when it is fine. */
export function validateConfig(config: MatchConfig): string[] {
  try {
    // Building a match runs every module's own checks too (hill turns, plays before a card wears out).
    createInitialState(config, "check");
    return [];
  } catch (error) {
    return [(error as Error).message];
  }
}

/**
 * The seats that play this match, in turn order: the configured seats, or every
 * seat the board has. Also checks the teams and the ending. Throws when unusable.
 */
function matchSeats(config: MatchConfig, board: BoardDefinition): Seat[] {
  const available = boardSeats(board);
  let seats: Seat[];
  if (config.seats !== undefined) {
    if (!Array.isArray(config.seats)) throw new Error("Seats must be a list.");
    for (const s of config.seats)
      if (!available.includes(s)) throw new Error(`This board has no seat "${String(s)}".`);
    if (new Set(config.seats).size !== config.seats.length) throw new Error("A seat is listed twice.");
    seats = available.filter((s) => config.seats?.includes(s));
  } else {
    seats = [...available];
  }
  if (seats.length < 2) throw new Error("A game needs at least 2 players.");
  if (config.firstPlayer !== undefined && !seats.includes(config.firstPlayer))
    throw new Error("The first player must be one of the seats in the game.");
  if (config.ending !== undefined && config.ending !== "last-standing" && config.ending !== "first-win")
    throw new Error(`Unknown ending "${String(config.ending)}".`);
  if (config.teams !== undefined) {
    if (!Array.isArray(config.teams)) throw new Error("Teams must be a list.");
    const placed = new Set<Seat>();
    for (const team of config.teams) {
      if (!Array.isArray(team) || team.length === 0) throw new Error("A team must list its seats.");
      for (const s of team) {
        if (!seats.includes(s)) throw new Error(`Team seat "${String(s)}" is not in the game.`);
        if (placed.has(s)) throw new Error(`Seat "${s}" is in two teams.`);
        placed.add(s);
      }
    }
    const sides =
      config.teams.filter((t) => t.length > 0).length + seats.filter((s) => !placed.has(s)).length;
    if (sides < 2) throw new Error("Teams must leave at least two sides.");
  }
  return seats;
}

/** Cards a deal needs: two in each hand and one waiting beside the board. */
function cardsNeeded(players: number): number {
  return players * 2 + 1;
}

function pickCards(
  config: MatchConfig,
  board: BoardDefinition,
  players: number,
): { fixed: CardDefinition[]; pool: CardDefinition[] } {
  const needed = cardsNeeded(players);
  const modules = new Set(config.modules ?? []);
  for (const m of modules) if (!(m in RULE_MODULES)) throw new Error(`Unknown rule module "${m}".`);
  const library = cardLibrary(config);
  const excluded = new Set(config.excludedCards ?? []);
  const usable = (c: CardDefinition) =>
    c.topology === board.topology &&
    (c.requires ?? []).every((r) => modules.has(r)) &&
    (!modules.has("onikage") || c.shuriken !== undefined);
  if (config.cards && config.cards.length > 0) {
    const fixed = config.cards.map((id) => {
      const card = library[id];
      if (!card) throw new Error(`Unknown card "${id}".`);
      if (!usable(card))
        throw new Error(`Card "${card.name}" cannot be used with this board or these rules.`);
      return card;
    });
    if (new Set(config.cards).size !== config.cards.length) throw new Error("A card is listed twice.");
    if (fixed.length < needed) throw new Error(`At least ${needed} cards are needed.`);
    return { fixed, pool: [] };
  }
  const seen = new Set<string>();
  const pool: CardDefinition[] = [];
  for (const set of config.cardSets ?? []) {
    const cards = Object.values(library).filter((c) => c.set === set);
    if (cards.length === 0) throw new Error(`Unknown card set "${set}".`);
    for (const c of cards) {
      if (!usable(c) || seen.has(c.id) || excluded.has(c.id)) continue;
      seen.add(c.id);
      pool.push(c);
    }
  }
  if (pool.length < needed)
    throw new Error(`These card sets have fewer than ${needed} cards that fit this board and these rules.`);
  return { fixed: [], pool };
}

/**
 * Creates a new match. The seed drives the coin flip for the first player and the
 * card shuffle, so the server and a client given the same seed agree.
 */
export function createInitialState(config: MatchConfig, seed: string): GameState {
  const board = resolveBoard(config.board);
  const seats = matchSeats(config, board);
  const { fixed, pool } = pickCards(config, board, seats.length);
  const modules = MODULE_ORDER.filter((id) => (config.modules ?? []).includes(id));
  let random = seedFromString(seed);

  // The coin flip (with more players, a roll of a die with a face for each).
  let firstPlayer: Seat;
  if (config.firstPlayer) {
    firstPlayer = config.firstPlayer;
  } else {
    const [flip, next] = nextRandom(random);
    random = next;
    firstPlayer = seats[Math.min(seats.length - 1, Math.floor(flip * seats.length))] as Seat;
  }

  let deck: CardId[];
  if (fixed.length > 0) {
    deck = fixed.map((c) => c.id);
  } else {
    const [shuffled, next] = shuffle(
      pool.map((c) => c.id),
      random,
    );
    random = next;
    deck = shuffled;
  }

  const pieces: Piece[] = [];
  for (const seat of seats) {
    const start = board.start[seat];
    if (!start) throw new Error(`The board has no start for ${seat}.`);
    pieces.push({ id: `${seat}-master`, owner: seat, role: "master", cell: start.master });
    start.students.forEach((cell, i) =>
      pieces.push({ id: `${seat}-student-${i + 1}`, owner: seat, role: "student", cell }),
    );
  }

  const cards: Record<CardId, CardDefinition> = {};
  const library = cardLibrary(config);
  for (const id of deck) cards[id] = clone(library[id] as CardDefinition);

  const state: GameState = {
    rulesVersion: RULES_VERSION,
    config: clone({ ...config, modules }),
    board,
    cards,
    seats,
    pieces,
    captured: [],
    hands: Object.fromEntries(seats.map((s) => [s, []])),
    spare: null,
    deck,
    deckSize: deck.length,
    firstPlayer,
    status: { kind: "playing", toMove: firstPlayer },
    moveNumber: 0,
    random,
    modules: {},
    lastEvents: [],
  };

  const events: GameEvent[] = [{ type: "coin-flip", winner: firstPlayer }];
  const active = activeModules(state);
  if (!active.some((m) => m.replacesDeal)) {
    // Deal as the printed game does: two cards each and one waiting beside the board.
    for (const s of seats) state.hands[s] = state.deck.splice(0, 2);
    state.spare = state.deck.shift() ?? null;
    state.deckSize = state.deck.length;
  }
  for (const m of active) m.setup?.(state, events);
  state.status = setupStatus(state);
  state.lastEvents = events;
  return state;
}

function setupStatus(state: GameState): Status {
  const waiting = new Set<Seat>();
  for (const m of activeModules(state)) for (const s of m.setupWaitingFor?.(state) ?? []) waiting.add(s);
  const waitingFor = activeSeats(state).filter((s) => waiting.has(s));
  if (waitingFor.length > 0) return { kind: "setup", waitingFor };
  return { kind: "playing", toMove: state.firstPlayer };
}

export function getStatus(state: GameState): Status {
  return state.status;
}

const indexCache = new WeakMap<BoardDefinition, ReturnType<typeof boardIndex>>();

function helpersFor(state: GameState, seat: Seat): MoveHelpers {
  let index = indexCache.get(state.board);
  if (!index) {
    index = boardIndex(state.board);
    indexCache.set(state.board, index);
  }
  const occupied = new Map(state.pieces.map((p) => [p.cell, p] as const));
  const board = state.board;
  const cells = index;
  const gates = activeModules(state).filter((m) => m.allowsMove);
  return {
    step: (from, offset) => stepFrom(board, from, offset, seat, cells),
    pieceAt: (cell) => occupied.get(cell),
    allows: (mover, from, to) =>
      gates.every((m) => m.allowsMove?.(state, mover, from, to, occupied.get(to)) ?? true),
  };
}

function appliesTo(move: CardMove, piece: Piece): boolean {
  if (piece.role === "spirit") return move.piece === undefined || move.piece === "student";
  return move.piece === undefined || move.piece === piece.role;
}

/** Targets an owned piece may reach with a list of card squares. */
function pieceTargets(
  state: GameState,
  piece: Piece,
  seat: Seat,
  moves: CardMove[],
  h: MoveHelpers,
): CellId[] {
  const out: CellId[] = [];
  for (const m of moves) {
    if (!appliesTo(m, piece)) continue;
    const to = h.step(piece.cell, m.offset);
    if (!to || out.includes(to)) continue;
    const occupant = h.pieceAt(to);
    if (occupant) {
      if (occupant.role === "spirit" || (occupant.owner && sameSide(state, seat, occupant.owner))) continue;
      if (m.when === "move-only") continue;
    } else if (m.when === "capture-only") continue;
    if (!h.allows(piece, piece.cell, to)) continue;
    out.push(to);
  }
  return out;
}

/** Targets the Wind Spirit may reach: never a Master, swaps with Students, never captures. */
function spiritTargets(spirit: Piece, moves: CardMove[], h: MoveHelpers): CellId[] {
  const out: CellId[] = [];
  for (const m of moves) {
    if (!appliesTo(m, spirit) || m.when === "capture-only") continue;
    const to = h.step(spirit.cell, m.offset);
    if (!to || out.includes(to)) continue;
    const occupant = h.pieceAt(to);
    if (occupant && (occupant.role === "master" || m.when === "move-only")) continue;
    if (!h.allows(spirit, spirit.cell, to)) continue;
    out.push(to);
  }
  return out;
}

/** Every move a seat could make now, without the Knowledge choice of card to take. */
function moveActions(state: GameState, seat: Seat): MoveAction[] {
  const h = helpersFor(state, seat);
  const own = state.pieces.filter((p) => p.owner === seat);
  const spirit = hasModule(state, "wind-spirit") ? state.pieces.find((p) => p.role === "spirit") : undefined;
  const out: MoveAction[] = [];
  for (const cardId of handOf(state, seat)) {
    const card = state.cards[cardId];
    if (!card) continue;
    if (card.spiritMoves) {
      // A Wind Spirit card: move your piece, then the Spirit; a part with no legal move is skipped.
      const first: MoveAction[] = [];
      for (const piece of own)
        for (const to of pieceTargets(state, piece, seat, card.moves, h))
          first.push({ type: "move", card: cardId, from: piece.cell, to });
      if (!spirit) {
        out.push(...first);
        continue;
      }
      if (first.length === 0) {
        for (const to of spiritTargets(spirit, card.spiritMoves, h))
          out.push({ type: "move", card: cardId, from: spirit.cell, to });
        continue;
      }
      for (const a of first) {
        const after: GameState = { ...state, pieces: state.pieces.map((p) => ({ ...p })) };
        movePieceOnly(after, a.from, a.to);
        const ah = helpersFor(after, seat);
        const sp = after.pieces.find((p) => p.role === "spirit") as Piece;
        const targets = spiritTargets(sp, card.spiritMoves, ah);
        if (targets.length === 0) out.push(a);
        else for (const spiritTo of targets) out.push({ ...a, spiritTo });
      }
      continue;
    }
    for (const piece of own)
      for (const to of pieceTargets(state, piece, seat, card.moves, h))
        out.push({ type: "move", card: cardId, from: piece.cell, to });
    if (spirit)
      for (const to of spiritTargets(spirit, card.moves, h))
        out.push({ type: "move", card: cardId, from: spirit.cell, to });
  }
  for (const m of activeModules(state)) {
    for (const a of m.extraMoves?.(state, seat, h) ?? []) {
      const mover = h.pieceAt(a.type === "move" ? a.from : "");
      if (a.type === "move" && mover && h.allows(mover, a.from, a.to)) out.push(a);
    }
  }
  return out;
}

/** Cards a seat may take after playing: the waiting card first, then any reserve cards. */
export function takeChoices(state: GameState, seat: Seat): CardId[] {
  const out: CardId[] = state.spare ? [state.spare] : [];
  for (const m of activeModules(state))
    for (const c of m.takeChoices?.(state, seat) ?? []) if (!out.includes(c)) out.push(c);
  return out;
}

/**
 * Legal actions for a seat right now, apart from resigning, which is always allowed.
 * Moves leave out `take`: when `takeChoices` offers more than one card, add the chosen one.
 */
export function legalActions(state: GameState, seat: Seat): Action[] {
  const status = state.status;
  if (status.kind === "finished") return [];
  if (status.kind === "setup") {
    return activeModules(state).flatMap((m) => m.setupActions?.(state, seat) ?? []);
  }
  if (status.toMove !== seat) return [];
  const moves = moveActions(state, seat);
  if (moves.length > 0) return moves;
  return handOf(state, seat).map((card): Action => ({ type: "pass", card }));
}

function sameMove(a: MoveAction, b: MoveAction): boolean {
  return (
    a.card === b.card &&
    a.from === b.from &&
    a.to === b.to &&
    (a.spiritTo ?? null) === (b.spiritTo ?? null) &&
    !!a.reveal === !!b.reveal
  );
}

/** Moves a piece without captures or swaps beyond the Spirit's swap. Used to look ahead. */
function movePieceOnly(state: GameState, from: CellId, to: CellId): void {
  const mover = state.pieces.find((p) => p.cell === from);
  if (!mover) return;
  const occupant = state.pieces.find((p) => p.cell === to);
  if (occupant) {
    if (mover.role === "spirit") occupant.cell = from;
    else state.pieces = state.pieces.filter((p) => p !== occupant);
  }
  mover.cell = to;
}

function moveOnBoard(state: GameState, from: CellId, to: CellId, events: GameEvent[]): void {
  const mover = state.pieces.find((p) => p.cell === from);
  if (!mover) return;
  const occupant = state.pieces.find((p) => p.cell === to);
  if (mover.role === "spirit") {
    mover.cell = to;
    if (occupant) {
      occupant.cell = from;
      events.push({
        type: "spirit-swapped",
        spirit: mover.id,
        student: occupant.id,
        spiritTo: to,
        studentTo: from,
      });
    } else {
      events.push({ type: "piece-moved", piece: mover.id, from, to });
    }
    return;
  }
  events.push({ type: "piece-moved", piece: mover.id, from, to });
  mover.cell = to;
  if (occupant) {
    state.pieces = state.pieces.filter((p) => p !== occupant);
    state.captured.push({ ...occupant });
    events.push({ type: "piece-captured", piece: occupant.id, at: to });
    for (const m of activeModules(state)) m.onCapture?.(state, occupant, events);
  }
}

/**
 * Opponents that a seat's move has beaten: their Master was captured, or the
 * mover's Master stands on one of their temples. In turn order.
 */
function beaten(
  state: GameState,
  seat: Seat,
): { seat: Seat; reason: "captured-master" | "reached-temple" }[] {
  const out: { seat: Seat; reason: "captured-master" | "reached-temple" }[] = [];
  const master = state.pieces.find((p) => p.owner === seat && p.role === "master");
  for (const enemy of opponentsOf(state, seat)) {
    if (!state.pieces.some((p) => p.owner === enemy && p.role === "master"))
      out.push({ seat: enemy, reason: "captured-master" });
    else if (master && templesOf(state.board, enemy).includes(master.cell))
      out.push({ seat: enemy, reason: "reached-temple" });
  }
  return out;
}

/** Sides still in the game: each team with a member still playing, and each player alone. */
function sidesLeft(state: GameState): Seat[][] {
  const sides: Seat[][] = [];
  for (const s of activeSeats(state))
    if (!sides.some((side) => side.includes(s))) sides.push(sideOf(state, s));
  return sides;
}

/**
 * Takes a seat out of the game: its pieces leave the board, its cards leave
 * play and the rule modules forget it. Only for games of three or more players.
 */
function knockOut(
  state: GameState,
  seat: Seat,
  reason: WinReason,
  by: Seat | undefined,
  events: GameEvent[],
) {
  const leaving = state.pieces.filter((p) => p.owner === seat);
  state.pieces = state.pieces.filter((p) => p.owner !== seat);
  state.captured.push(...leaving.map((p) => ({ ...p })));
  state.hands[seat] = [];
  state.out = [...outSeats(state), seat];
  for (const m of activeModules(state)) m.onSeatOut?.(state, seat);
  events.push({ type: "seat-out", seat, reason, ...(by ? { by } : {}), pieces: leaving.map((p) => p.id) });
}

/** Ends the game with `winner`'s side winning. Two player games keep the status they always had. */
function gameOver(state: GameState, winner: Seat, reason: WinReason, events: GameEvent[]): ActionResult {
  state.status =
    seatsOf(state).length > 2
      ? { kind: "finished", winner, reason, winners: sideOf(state, winner) }
      : { kind: "finished", winner, reason };
  events.push({ type: "game-over", winner, reason });
  return finish(state, events);
}

function exchangeCard(
  state: GameState,
  seat: Seat,
  used: CardId,
  take: CardId | undefined,
  events: GameEvent[],
): string | null {
  const choices = takeChoices(state, seat);
  const chosen = take ?? state.spare ?? undefined;
  if (chosen !== undefined && !choices.includes(chosen)) return "You cannot take that card.";
  const hand = handOf(state, seat).filter((c) => c !== used);
  state.hands[seat] = hand;
  events.push({ type: "card-used", seat, card: used });
  if (chosen !== undefined) {
    const fromReserve = chosen !== state.spare;
    if (fromReserve)
      for (const m of activeModules(state)) m.onTakeFromReserve?.(state, seat, chosen, state.spare);
    hand.push(chosen);
    events.push({ type: "card-taken", seat, card: chosen, fromReserve });
  }
  state.spare = used;
  return null;
}

function isAction(value: unknown): value is Action {
  if (!value || typeof value !== "object") return false;
  const a = value as Record<string, unknown>;
  const str = (k: string) => typeof a[k] === "string";
  const optStr = (k: string) => a[k] === undefined || typeof a[k] === "string";
  switch (a.type) {
    case "move":
      return (
        str("card") &&
        str("from") &&
        str("to") &&
        optStr("spiritTo") &&
        optStr("take") &&
        (a.reveal === undefined || typeof a.reveal === "boolean")
      );
    case "pass":
      return str("card") && optStr("take");
    case "resign":
      return true;
    case "draft-pick":
      return str("card");
    case "choose-ninja":
      return str("piece");
    default:
      return false;
  }
}

/**
 * The rules as one pure function: returns the next state, or a reason the action
 * is refused. The input state is never changed.
 */
export function applyAction(state: GameState, seat: Seat, action: Action): ActionResult {
  if (!ALL_SEATS.includes(seat) || !seatsOf(state).includes(seat))
    return { ok: false, reason: "Unknown seat." };
  if (!isAction(action)) return { ok: false, reason: "That is not a valid action." };
  if (state.status.kind === "finished") return { ok: false, reason: "The game is over." };
  if (!isInGame(state, seat)) return { ok: false, reason: "You are out of the game." };
  const next = copyState(state);
  const events: GameEvent[] = [];

  if (action.type === "resign") return resign(next, seat, events);

  if (next.status.kind === "setup") {
    for (const m of activeModules(next)) {
      const result = m.applySetupAction?.(next, seat, action, events);
      if (result === undefined) continue;
      if (result !== null) return { ok: false, reason: result };
      next.status = setupStatus(next);
      if (next.status.kind === "playing") events.push({ type: "setup-finished" });
      return finish(next, events);
    }
    return { ok: false, reason: "The game has not started yet." };
  }

  if (next.status.kind !== "playing" || next.status.toMove !== seat)
    return { ok: false, reason: "It is not your turn." };

  if (action.type === "pass") {
    if (moveActions(next, seat).length > 0) return { ok: false, reason: "You must move when you can." };
    if (!handOf(next, seat).includes(action.card))
      return { ok: false, reason: "That card is not in your hand." };
    events.push({ type: "passed", seat });
    const problem = exchangeCard(next, seat, action.card, action.take, events);
    if (problem) return { ok: false, reason: problem };
    return endTurn(next, seat, events);
  }

  if (action.type !== "move") return { ok: false, reason: "That action is only for setting up the game." };
  const legal = moveActions(next, seat).find((m) => sameMove(m, action));
  if (!legal) return { ok: false, reason: "That move is not allowed." };

  moveOnBoard(next, legal.from, legal.to, events);
  if (legal.spiritTo) {
    const spirit = next.pieces.find((p) => p.role === "spirit");
    if (spirit) moveOnBoard(next, spirit.cell, legal.spiritTo, events);
  }
  for (const m of activeModules(next)) m.afterMove?.(next, seat, legal, events);
  const problem = exchangeCard(next, seat, legal.card, action.take, events);
  if (problem) return { ok: false, reason: problem };

  const knocked = beaten(next, seat);
  const first = knocked[0];
  if (first) {
    // Two player games, and first-win games, end at the first Master captured or temple reached.
    if (seatsOf(next).length === 2 || next.config.ending === "first-win") {
      next.moveNumber += 1;
      return gameOver(next, seat, first.reason, events);
    }
    for (const k of knocked) knockOut(next, k.seat, k.reason, seat, events);
    if (sidesLeft(next).length <= 1) {
      next.moveNumber += 1;
      return gameOver(next, seat, first.reason, events);
    }
  }
  return endTurn(next, seat, events);
}

/**
 * A player gives up. With two players (or two sides left) the other side wins;
 * with more, the player is out and the others play on.
 */
function resign(state: GameState, seat: Seat, events: GameEvent[]): ActionResult {
  const others = sidesLeft(state).filter((side) => !side.includes(seat));
  const partnersLeft = sideOf(state, seat).some((s) => s !== seat && isInGame(state, s));
  if (others.length === 1 && !partnersLeft) {
    // The winner is the first seat of the other side still playing, after the resigning seat.
    let winner = nextSeat(state, seat);
    while (sameSide(state, seat, winner)) winner = nextSeat(state, winner);
    if (seatsOf(state).length > 2) knockOut(state, seat, "resigned", undefined, events);
    return gameOver(state, winner, "resigned", events);
  }
  const wasToMove = state.status.kind === "playing" && state.status.toMove === seat;
  knockOut(state, seat, "resigned", undefined, events);
  if (state.status.kind === "setup") {
    state.status = setupStatus(state);
    if (state.status.kind === "playing") events.push({ type: "setup-finished" });
  } else if (wasToMove) {
    state.status = { kind: "playing", toMove: nextSeat(state, seat) };
  }
  return finish(state, events);
}

function endTurn(state: GameState, seat: Seat, events: GameEvent[]): ActionResult {
  state.moveNumber += 1;
  for (const m of activeModules(state)) {
    const won = m.endTurn?.(state, seat, events);
    if (won) return gameOver(state, won.winner, won.reason, events);
  }
  state.status = { kind: "playing", toMove: nextSeat(state, seat) };
  return finish(state, events);
}

function finish(state: GameState, events: GameEvent[]): ActionResult {
  state.deckSize = state.deck.length;
  state.lastEvents = events;
  return { ok: true, state, events };
}

/**
 * What one seat (or a spectator) may see: the deck order, the random generator
 * and unrevealed secrets are removed. The result has the same shape as GameState,
 * so `legalActions` works on it in the browser.
 */
export function viewFor(state: GameState, viewer: Seat | "spectator"): GameState {
  const view = { ...copyState(state), board: clone(state.board), config: clone(state.config) };
  view.deck = [];
  view.deckSize = state.deck.length;
  view.random = 0;
  view.redacted = true;
  for (const m of activeModules(view)) m.redact?.(view, viewer);
  // Only cards someone can see keep their definitions, so the undealt cards stay unknown.
  const visible = new Set<CardId>(Object.values(view.hands).flat());
  if (view.spare) visible.add(view.spare);
  for (const c of view.modules.draft?.pool ?? []) visible.add(c);
  for (const reserve of Object.values(view.modules.knowledge?.reserve ?? {}))
    for (const c of reserve) visible.add(c);
  for (const c of view.modules.wear?.worn ?? []) visible.add(c);
  view.cards = Object.fromEntries(Object.entries(view.cards).filter(([id]) => visible.has(id)));
  return view;
}
