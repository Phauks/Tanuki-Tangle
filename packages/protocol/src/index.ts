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
}

export interface CreateMatchResponse {
  code: string;
}

export interface MatchSummary {
  code: string;
  createdAt: number;
  phase: MatchPhase;
  players: PlayersInfo;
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
}

export type PlayersInfo = Record<Seat, PlayerInfo>;

// ------------------------------------------------------- browser to server

export interface JoinMessage {
  type: "join";
  /** The seat token from an earlier welcome, to take the same seat back. */
  token?: string;
  /** Shown to the other player. Trimmed to 24 characters. */
  name?: string;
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

export type ClientMessage<Action = unknown> = JoinMessage | ActionMessage<Action>;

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
  | "illegal";

export interface RejectedMessage {
  type: "rejected";
  code: RejectionCode;
  reason: string;
}

export type ServerMessage<View = unknown, Status = unknown, Action = unknown> =
  | WelcomeMessage
  | StateMessage<View, Status, Action>
  | PresenceMessage
  | RejectedMessage;

// ------------------------------------------------------------------ parsing

/** The longest client message the server reads, in characters. */
export const MAX_CLIENT_MESSAGE_LENGTH = 16_384;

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

/** Trims a display name, drops control characters and caps its length. */
export function cleanName(input: string): string {
  return (
    input
      // oxlint-disable-next-line no-control-regex -- removing control characters is the point
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .trim()
      .slice(0, MAX_NAME_LENGTH)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
