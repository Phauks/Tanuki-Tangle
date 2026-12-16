/**
 * A small browser helper for talking to the match server.
 *
 *   const match = await createMatch();                 // { code }
 *   const connection = new MatchConnection({
 *     code: match.code,
 *     name: "Kit",
 *     onMessage(message) { ... },                      // welcome, state, presence, chat, rejected
 *   });
 *   connection.sendAction(action, lastState.moveNumber);
 *   connection.sendChat({ text: "Good luck!" });       // or { phrase: "good-luck" }
 *
 * It reconnects with backoff after a dropped connection and keeps the seat
 * token in localStorage, so a reload or a lost connection takes the same seat
 * back.
 */
import {
  PING_MESSAGE,
  PONG_MESSAGE,
  paths,
  parseServerMessage,
  type ChatPhrase,
  type ClientMessage,
  type CreateMatchRequest,
  type CreateMatchResponse,
  type MatchRecordResponse,
  type MatchSummary,
  type MatchmakingRequest,
  type MatchmakingResponse,
  type PlayerColor,
  type PublicRoomsResponse,
  type Seat,
  type ServerMessage,
} from "./index";

export type ConnectionStatus = "connecting" | "open" | "reconnecting" | "closed";

export interface TokenStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface MatchConnectionOptions<View, Status, Action> {
  code: string;
  /** Shown to the other player. */
  name?: string;
  /** The player's picture as a data URL; see JoinMessage.picture for the limits. */
  picture?: string;
  /** The color the player picked for their pieces. */
  color?: PlayerColor;
  /** Watch without taking a free seat. */
  spectate?: boolean;
  onMessage: (message: ServerMessage<View, Status, Action>) => void;
  onStatus?: (status: ConnectionStatus) => void;
  /** Defaults to the page's own origin. */
  baseUrl?: string;
  /** Defaults to window.localStorage. */
  tokenStore?: TokenStore;
  /** For tests. Defaults to the global WebSocket. */
  WebSocket?: typeof WebSocket;
}

const TOKEN_KEY_PREFIX = "match-seat-token:";
const PING_EVERY_MS = 25_000;
const RETRY_DELAYS_MS = [500, 1_000, 2_000, 4_000, 8_000, 15_000];

export class MatchConnection<View = unknown, Status = unknown, Action = unknown> {
  private socket: WebSocket | null = null;
  private attempts = 0;
  private stopped = false;
  private pingTimer: ReturnType<typeof setInterval> | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly tokenKey: string;
  seat: Seat | null = null;

  constructor(private readonly options: MatchConnectionOptions<View, Status, Action>) {
    this.tokenKey = TOKEN_KEY_PREFIX + options.code;
    this.open();
  }

  /** Sends a move. Pass the moveNumber from the latest state message. */
  sendAction(action: Action, moveNumber: number): boolean {
    return this.send({ type: "action", action, moveNumber });
  }

  /** Sends a chat line: your own words, or a ready-made phrase. Only seated players can chat. */
  sendChat(line: { text: string } | { phrase: ChatPhrase }): boolean {
    return this.send(
      "text" in line ? { type: "chat", text: line.text } : { type: "chat", phrase: line.phrase },
    );
  }

  /**
   * Asks the other player to let the game go back to the position after `to`
   * moves. Pass the moveNumber from the latest state.
   */
  requestUndo(moveNumber: number, to: number): boolean {
    return this.send({ type: "undo-request", moveNumber, to });
  }

  /** Answers the other player's request to go back. */
  answerUndo(accept: boolean, moveNumber: number): boolean {
    return this.send({ type: "undo-reply", accept, moveNumber });
  }

  /** Closes the connection for good. */
  close(): void {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    clearInterval(this.pingTimer);
    this.socket?.close(1000, "Left the match");
    this.setStatus("closed");
  }

  /** Forgets the stored seat token, for example after the match ends. */
  forgetSeat(): void {
    this.store()?.removeItem(this.tokenKey);
  }

  private open(): void {
    const Socket = this.options.WebSocket ?? WebSocket;
    const base = new URL(this.options.baseUrl ?? location.origin);
    base.protocol = base.protocol === "https:" ? "wss:" : "ws:";
    const socket = new Socket(new URL(paths.socket(this.options.code), base));
    this.socket = socket;
    this.setStatus(this.attempts === 0 ? "connecting" : "reconnecting");

    socket.addEventListener("open", () => {
      this.attempts = 0;
      this.setStatus("open");
      const token = this.store()?.getItem(this.tokenKey) ?? undefined;
      this.send({
        type: "join",
        ...(token ? { token } : {}),
        ...this.identity(),
        ...(this.options.spectate ? { spectate: true } : {}),
      });
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => socket.send(PING_MESSAGE), PING_EVERY_MS);
    });

    socket.addEventListener("message", (event) => {
      if (typeof event.data !== "string" || event.data === PONG_MESSAGE) return;
      const message = parseServerMessage<View, Status, Action>(event.data);
      if (!message) return;
      if (message.type === "welcome") {
        this.seat = message.seat;
        if (message.token) this.store()?.setItem(this.tokenKey, message.token);
      } else if (message.type === "rejected" && message.code === "bad-token") {
        // The stored token belongs to an old match with this code: drop it and join afresh.
        this.forgetSeat();
        this.send({ type: "join", ...this.identity() });
        return;
      }
      this.options.onMessage(message);
    });

    socket.addEventListener("close", () => {
      clearInterval(this.pingTimer);
      if (this.socket !== socket || this.stopped) return;
      const delay = RETRY_DELAYS_MS[Math.min(this.attempts, RETRY_DELAYS_MS.length - 1)]!;
      this.attempts++;
      this.setStatus("reconnecting");
      this.retryTimer = setTimeout(() => this.open(), delay);
    });
  }

  /** The name, picture and color sent with every join. */
  private identity(): { name?: string; picture?: string; color?: PlayerColor } {
    return {
      ...(this.options.name ? { name: this.options.name } : {}),
      ...(this.options.picture ? { picture: this.options.picture } : {}),
      ...(this.options.color ? { color: this.options.color } : {}),
    };
  }

  private send(message: ClientMessage<Action>): boolean {
    if (this.socket?.readyState !== 1 /* OPEN */) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  private setStatus(status: ConnectionStatus): void {
    this.options.onStatus?.(status);
  }

  private store(): TokenStore | null {
    if (this.options.tokenStore) return this.options.tokenStore;
    return typeof localStorage === "undefined" ? null : localStorage;
  }
}

/** Creates a match and returns its room code. Leave out config for a classic match. */
export async function createMatch<Config>(
  request: CreateMatchRequest<Config> = {},
  baseUrl = location.origin,
): Promise<CreateMatchResponse> {
  const response = await fetch(new URL(paths.matches, baseUrl), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });
  if (!response.ok) throw new Error(await errorText(response));
  return (await response.json()) as CreateMatchResponse;
}

/** Looks up a match by room code. Returns null if there is no such match. */
export async function getMatch(code: string, baseUrl = location.origin): Promise<MatchSummary | null> {
  const response = await fetch(new URL(paths.match(code), baseUrl));
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(await errorText(response));
  return (await response.json()) as MatchSummary;
}

/**
 * Fetches a finished match's record for a replay. Returns null when there is no
 * such match or it isn't over yet (its seed stays secret until then).
 */
export async function getMatchRecord<Config = unknown, Action = unknown, Status = unknown>(
  code: string,
  baseUrl = location.origin,
): Promise<MatchRecordResponse<Config, Action, Status> | null> {
  const response = await fetch(new URL(paths.record(code), baseUrl));
  if (response.status === 404 || response.status === 409) return null;
  if (!response.ok) throw new Error(await errorText(response));
  return (await response.json()) as MatchRecordResponse<Config, Action, Status>;
}

async function errorText(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: string };
    if (body.message) return body.message;
  } catch {
    // not JSON
  }
  return `The server answered ${response.status}.`;
}

/** Lists public rooms waiting for a second player, newest first. */
export async function listPublicRooms(baseUrl = location.origin): Promise<PublicRoomsResponse> {
  const response = await fetch(new URL(paths.rooms, baseUrl));
  if (!response.ok) throw new Error(await errorText(response));
  return (await response.json()) as PublicRoomsResponse;
}

/**
 * Finds an opponent who chose the same rules, or opens a new room to wait in.
 * Either way, open the returned room as usual.
 */
export async function findMatch<Config>(
  request: MatchmakingRequest<Config> = {},
  baseUrl = location.origin,
): Promise<MatchmakingResponse> {
  const response = await fetch(new URL(paths.matchmaking, baseUrl), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });
  if (!response.ok) throw new Error(await errorText(response));
  return (await response.json()) as MatchmakingResponse;
}
