/**
 * The wire format between the browser and the match server.
 *
 * Every message is one JSON object with a "type" field. The game-specific
 * parts (the action a player sends, the filtered view and status the server
 * sends back) come from @game/rules; this package keeps them generic so it
 * has no dependency on the rules.
 */

export type Seat = "red" | "blue";
export const SEATS: readonly Seat[] = ["red", "blue"];

/** A viewer is a seated player or a spectator. */
export type Viewer = Seat | "spectator";

// ---------------------------------------------------------------- addresses

export const API_PREFIX = "/api";
export const paths = {
  info: `${API_PREFIX}/info`,
  matches: `${API_PREFIX}/matches`,
  match: (code: string) => `${API_PREFIX}/matches/${code}`,
  socket: (code: string) => `${API_PREFIX}/matches/${code}/socket`,
  /** A seated player's picture, as an image. PlayerInfo.picture gives the full address. */
  picture: (code: string, seat: Seat) => `${API_PREFIX}/matches/${code}/pictures/${seat}`,
  /** A finished match's seed, rules and every move, so anyone can replay it. */
  record: (code: string) => `${API_PREFIX}/matches/${code}/record`,
  /** Public rooms waiting for a second player. */
  rooms: `${API_PREFIX}/rooms`,
  /** Pairs a player with someone waiting for the same rules. */
  matchmaking: `${API_PREFIX}/matchmaking`,
  /** The page a player opens to play a match. Served by the web client. */
  page: (code: string) => `/match/${code}`,
} as const;

// --------------------------------------------------------------- room codes

/** Letters and digits that are hard to confuse when read aloud or typed (no 0, O, 1, I or L). */
export const ROOM_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const ROOM_CODE_LENGTH = 6;

/** Upper-cases a typed code and drops spaces and dashes. Returns null if it can't be a code. */
export function normalizeRoomCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[\s-]/g, "");
  if (code.length !== ROOM_CODE_LENGTH) return null;
  for (const ch of code) if (!ROOM_CODE_ALPHABET.includes(ch)) return null;
  return code;
}

/** Makes a random room code. Pass a random source in tests. */
export function makeRoomCode(randomBytes: (n: number) => Uint8Array = defaultRandomBytes): string {
  const alphabet = ROOM_CODE_ALPHABET;
  // Rejection sampling keeps every character equally likely.
  const limit = 256 - (256 % alphabet.length);
  let code = "";
  while (code.length < ROOM_CODE_LENGTH) {
    for (const byte of randomBytes(ROOM_CODE_LENGTH * 2)) {
      if (byte < limit) code += alphabet[byte % alphabet.length];
      if (code.length === ROOM_CODE_LENGTH) break;
    }
  }
  return code;
}

function defaultRandomBytes(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}

// ------------------------------------------------------------ HTTP payloads

export interface CreateMatchRequest<Config = unknown> {
  /** Board, cards and rule modules. Leave out for a classic match. */
  config?: Config;
  /** List the room on GET /api/rooms while it waits for a second player. */
  public?: boolean;
  /** A short description shown in the public list, such as the board and card set. */
  label?: string;
}

/** The longest public room label, in characters. */
export const MAX_LABEL_LENGTH = 60;

/** A public room waiting for a second player. */
export interface PublicRoom {
  code: string;
  label: string | null;
  host: { name: string | null; picture: string | null };
  createdAt: number;
}

export interface PublicRoomsResponse {
  rooms: PublicRoom[];
}

export interface MatchmakingRequest<Config = unknown> {
  /** Only players who chose the same rules are paired. Leave out for a classic match. */
  config?: Config;
}

export interface MatchmakingResponse {
  /** Open this room as usual (paths.page(code)). */
  code: string;
  /** True when no one was waiting, so this is a new room waiting for an opponent. */
  waiting: boolean;
}

export interface CreateMatchResponse {
  code: string;
}

export interface MatchSummary {
  code: string;
  createdAt: number;
  public: boolean;
  phase: MatchPhase;
  players: PlayersInfo;
  /** Where the game stands, so a list of games can say whose turn it is. */
  status: MatchStatus;
  /** Moves played so far. */
  moveNumber: number;
}

/** Where a game stands, as the rules report it. Nothing in it is secret. */
export type MatchStatus =
  | { kind: "setup"; waitingFor: Seat[] }
  | { kind: "playing"; toMove: Seat }
  | { kind: "finished"; winner: Seat | null; reason: string };

/**
 * Everything needed to replay a finished match exactly: the rules are
 * deterministic, so the config, the seed and the moves rebuild every position.
 * The server gives this out only once the match is over, because the seed
 * would reveal the deck and hidden choices while it is still being played.
 */
export interface MatchRecordResponse<Config = unknown, Action = unknown, Status = unknown> {
  code: string;
  config: Config;
  seed: string;
  /** Every accepted action, in order. */
  actions: { seat: Seat; action: Action }[];
  status: Status;
  /** Milliseconds since 1970. */
  startedAt: number;
  updatedAt: number;
  /** The names the players chose, if any. */
  names: Record<Seat, string | null>;
}

export interface AppInfo {
  displayName: string;
}

// ----------------------------------------------------------- shared shapes

/** waiting: fewer than two seats claimed. playing: moves allowed. finished: the rules ended the game. */
export type MatchPhase = "waiting" | "playing" | "finished";

export interface PlayerInfo {
  claimed: boolean;
  connected: boolean;
  name: string | null;
  /** The address of the player's picture (use it as an image source), or null. */
  picture: string | null;
  /** The color the player picked for their pieces, or null if they haven't picked one. */
  color: PlayerColor | null;
}

export type PlayersInfo = Record<Seat, PlayerInfo>;

/**
 * The colors a player can pick for their own pieces. The opponent picks theirs;
 * when both pick the same, each client shows the other player in another color.
 */
export const PLAYER_COLORS = ["red", "blue", "green", "gold", "purple", "teal", "pink", "black"] as const;
export type PlayerColor = (typeof PLAYER_COLORS)[number];

export function isPlayerColor(value: unknown): value is PlayerColor {
  return typeof value === "string" && (PLAYER_COLORS as readonly string[]).includes(value);
}

// --------------------------------------------------------------------- chat

/** Ready-made chat phrases. The wire carries the id; each screen words it in its own language. */
export const CHAT_PHRASES = [
  "hello",
  "good-luck",
  "nice-move",
  "oops",
  "thinking",
  "thanks",
  "good-game",
  "rematch",
] as const;
export type ChatPhrase = (typeof CHAT_PHRASES)[number];

export function isChatPhrase(value: unknown): value is ChatPhrase {
  return typeof value === "string" && (CHAT_PHRASES as readonly string[]).includes(value);
}

/** The longest chat line, in characters. */
export const MAX_CHAT_LENGTH = 200;
/** How many chat lines a match keeps; older ones are dropped. */
export const CHAT_HISTORY_LIMIT = 100;
/** A seat may send at most CHAT_BURST lines in any CHAT_WINDOW_MS. */
export const CHAT_BURST = 5;
export const CHAT_WINDOW_MS = 10_000;

/** One line of chat, as the server stores and sends it. Exactly one of text and phrase is set. */
export interface ChatLine {
  /** Rises with each line in a match; use it to drop a line already shown. */
  id: number;
  seat: Seat;
  /** Milliseconds since 1970, by the server's clock. */
  sentAt: number;
  text?: string;
  phrase?: ChatPhrase;
}

// ------------------------------------------------------- browser to server

export interface JoinMessage {
  type: "join";
  /** The seat token from an earlier welcome, to take the same seat back. */
  token?: string;
  /** Shown to the other player. Trimmed to 24 characters. */
  name?: string;
  /**
   * The player's picture as a data URL (image/png, image/jpeg or image/webp,
   * base64), at most MAX_PICTURE_LENGTH characters. About 96 pixels square is plenty.
   */
  picture?: string;
  /** The color the player picked for their pieces. A color not in PLAYER_COLORS is ignored. */
  color?: PlayerColor;
  /** Set to watch without taking a free seat. */
  spectate?: boolean;
}

export interface ActionMessage<Action = unknown> {
  type: "action";
  action: Action;
  /**
   * How many moves the sender has seen. The server refuses the action if the
   * match has moved on, so a double click or a late resend can't play twice.
   */
  moveNumber: number;
}

/**
 * A chat line from a seated player to the other player. Send either your own
 * words (text) or one of the ready-made phrases, which each screen shows in
 * its own language.
 */
export type ChatSendMessage =
  | { type: "chat"; text: string; phrase?: never }
  | { type: "chat"; phrase: ChatPhrase; text?: never };

/**
 * Asks the other player to let the game go back to an earlier position,
 * taking back every move after it. Either seated player may ask, during play
 * or after the game has ended.
 */
export interface UndoRequestMessage {
  type: "undo-request";
  /** The moveNumber of the latest state, so a request can't land on a game that has moved on. */
  moveNumber: number;
  /** The position to go back to: the game as it was after this many moves (0 is the start). */
  to: number;
}

/** The other player's answer to an undo request. */
export interface UndoReplyMessage {
  type: "undo-reply";
  accept: boolean;
  /** The move the request was about, so a late answer can't take back a newer one. */
  moveNumber: number;
}

export type ClientMessage<Action = unknown> =
  | JoinMessage
  | ActionMessage<Action>
  | UndoRequestMessage
  | UndoReplyMessage
  | ChatSendMessage;

/** Sent as text; the server answers PONG_MESSAGE without waking from hibernation. */
export const PING_MESSAGE = '{"type":"ping"}';
export const PONG_MESSAGE = '{"type":"pong"}';

// ------------------------------------------------------- server to browser

export interface WelcomeMessage {
  type: "welcome";
  /** The seat this connection plays, or null for a spectator. */
  seat: Seat | null;
  /** Present only when a seat is first claimed. Keep it to reclaim the seat after a reload. */
  token?: string;
}

export interface StateMessage<View = unknown, Status = unknown, Action = unknown> {
  type: "state";
  phase: MatchPhase;
  /** Moves played so far. Send it back with your next action. */
  moveNumber: number;
  /** The game as this connection may see it, with hidden pieces removed. Present while waiting too. */
  view: View;
  status: Status;
  players: PlayersInfo;
  /**
   * The move that produced this state. Absent on the first state and on resync.
   * Only the seat that played it gets the action itself, because an action can
   * hold a secret (such as which Student became a hidden Ninja). Everyone else
   * animates from the events in the view.
   */
  lastMove?: { seat: Seat; action?: Action; moveNumber: number };
  /** Where a request to take back a move stands. Absent when there is none. */
  undo?: UndoInfo;
}

/**
 * A request to go back to an earlier position. "asked" is sent with every
 * state while the request waits for an answer. "accepted" comes once, with
 * the state gone back to (its moveNumber is `to`). "declined" comes once, with
 * the unchanged state. Playing a move instead of answering declines too.
 */
export interface UndoInfo {
  /** The seat that asked. */
  seat: Seat;
  /** The moveNumber when it was asked. */
  moveNumber: number;
  /** The position asked for: the game after this many moves. */
  to: number;
  answer: "asked" | "accepted" | "declined";
}

/**
 * Chat lines, sent only to the two seated players (spectators don't see the
 * players' chat). After a seated join the server sends the whole kept history
 * with history: true, which replaces whatever the screen showed; after that
 * each new line comes on its own.
 */
export interface ChatMessage {
  type: "chat";
  lines: ChatLine[];
  history?: boolean;
}

export interface PresenceMessage {
  type: "presence";
  players: PlayersInfo;
}

export type RejectionCode =
  | "bad-message"
  | "bad-token"
  | "not-seated"
  | "waiting"
  | "finished"
  | "stale"
  | "no-undo"
  | "illegal"
  | "chat-too-fast";

export interface RejectedMessage {
  type: "rejected";
  code: RejectionCode;
  reason: string;
}

export type ServerMessage<View = unknown, Status = unknown, Action = unknown> =
  | WelcomeMessage
  | StateMessage<View, Status, Action>
  | PresenceMessage
  | ChatMessage
  | RejectedMessage;

// ------------------------------------------------------------------ parsing

/** The longest picture data URL the server accepts, in characters (about 24 KB of image). */
export const MAX_PICTURE_LENGTH = 32_768;

/** The longest client message the server reads, in characters. */
export const MAX_CLIENT_MESSAGE_LENGTH = MAX_PICTURE_LENGTH + 16_384;

const PICTURE_PATTERN = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

/** True for a data URL the server will store as a player's picture. */
export function isValidPicture(value: string): boolean {
  return value.length <= MAX_PICTURE_LENGTH && PICTURE_PATTERN.test(value);
}

/** Trims a public room label and caps its length. Returns null when nothing is left. */
export function cleanLabel(input: unknown): string | null {
  if (typeof input !== "string") return null;
  return cleanName(input, MAX_LABEL_LENGTH) || null;
}

/**
 * Checks the envelope of a message from the browser. The action inside is
 * left for the rules to judge.
 */
export function parseClientMessage(raw: string): ClientMessage | null {
  if (raw.length > MAX_CLIENT_MESSAGE_LENGTH) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(data)) return null;
  switch (data.type) {
    case "join": {
      const message: JoinMessage = { type: "join" };
      if (data.token !== undefined) {
        if (typeof data.token !== "string" || data.token.length > 200) return null;
        message.token = data.token;
      }
      if (data.name !== undefined) {
        if (typeof data.name !== "string") return null;
        const name = cleanName(data.name);
        if (name) message.name = name;
      }
      if (data.picture !== undefined) {
        if (typeof data.picture !== "string" || !isValidPicture(data.picture)) return null;
        message.picture = data.picture;
      }
      // An unknown color is dropped rather than refused, so an older server or
      // a newer client's color never stops a player from joining.
      if (isPlayerColor(data.color)) message.color = data.color;
      if (data.spectate !== undefined) {
        if (typeof data.spectate !== "boolean") return null;
        message.spectate = data.spectate;
      }
      return message;
    }
    case "action": {
      if (!("action" in data)) return null;
      if (typeof data.moveNumber !== "number" || !Number.isInteger(data.moveNumber) || data.moveNumber < 0) {
        return null;
      }
      return { type: "action", action: data.action, moveNumber: data.moveNumber };
    }
    case "chat": {
      if (data.phrase !== undefined) {
        if (data.text !== undefined || !isChatPhrase(data.phrase)) return null;
        return { type: "chat", phrase: data.phrase };
      }
      if (typeof data.text !== "string") return null;
      const text = cleanChatText(data.text);
      return text ? { type: "chat", text } : null;
    }
    case "undo-request": {
      if (!isMoveNumber(data.moveNumber) || !isMoveNumber(data.to) || data.to >= data.moveNumber) return null;
      return { type: "undo-request", moveNumber: data.moveNumber, to: data.to };
    }
    case "undo-reply": {
      if (!isMoveNumber(data.moveNumber) || typeof data.accept !== "boolean") return null;
      return { type: "undo-reply", accept: data.accept, moveNumber: data.moveNumber };
    }
    default:
      return null;
  }
}

export function parseServerMessage<View = unknown, Status = unknown, Action = unknown>(
  raw: string,
): ServerMessage<View, Status, Action> | null {
  try {
    const data: unknown = JSON.parse(raw);
    if (isRecord(data) && typeof data.type === "string") {
      return data as unknown as ServerMessage<View, Status, Action>;
    }
  } catch {
    // fall through
  }
  return null;
}

export const MAX_NAME_LENGTH = 24;

/** Trims a display name (or other short text), drops control characters and caps its length. */
export function cleanName(input: string, maxLength = MAX_NAME_LENGTH): string {
  return (
    input
      // oxlint-disable-next-line no-control-regex -- removing control characters is the point
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .trim()
      .slice(0, maxLength)
  );
}

/**
 * Tidies a typed chat line: line breaks and tabs become spaces, other control
 * characters go, runs of spaces shrink to one, and the length is capped.
 * Returns "" when nothing is left.
 */
export function cleanChatText(input: string): string {
  const tidy = input
    .replace(/[\t\n\r]+/g, " ")
    // oxlint-disable-next-line no-control-regex -- removing control characters is the point
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/ {2,}/g, " ")
    .trim();
  // Count by code points, so an emoji at the end isn't cut in half.
  return Array.from(tidy).slice(0, MAX_CHAT_LENGTH).join("").trim();
}

function isMoveNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
