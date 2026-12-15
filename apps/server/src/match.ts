/**
 * One Durable Object per match.
 *
 * It holds the authoritative game state in its own SQLite database, accepts
 * both players' WebSockets with the Hibernation API (so an idle match costs
 * nothing while players think), runs every move through the shared rules
 * engine, and sends each connection its own filtered view.
 */
import { DurableObject } from "cloudflare:workers";
import {
  CHAT_BURST,
  CHAT_HISTORY_LIMIT,
  CHAT_WINDOW_MS,
  PING_MESSAGE,
  PONG_MESSAGE,
  SEATS,
  isPlayerColor,
  paths,
  parseClientMessage,
  type ActionMessage,
  type ChatLine,
  type ChatPhrase,
  type ChatSendMessage,
  type JoinMessage,
  type MatchPhase,
  type MatchRecordResponse,
  type MatchSummary,
  type PlayersInfo,
  type RejectionCode,
  type Seat,
  type ServerMessage,
  type StateMessage,
  type UndoInfo,
  type UndoReplyMessage,
  type UndoRequestMessage,
} from "@game/protocol";
import type { LobbyEntry } from "./lobby";
import { rules } from "./rules";

/** How long a match is kept after its last move. */
export const KEEP_IDLE_MATCH_MS = 30 * 24 * 60 * 60 * 1000;
/** How long a finished match is kept, so players can look back at it. */
export const KEEP_FINISHED_MATCH_MS = 7 * 24 * 60 * 60 * 1000;

/** How a room is found by strangers: not at all, in the public list, or by matchmaking. */
export type Listing = "public" | "matchmaking";

export interface CreateOptions {
  listing?: Listing | null;
  /** Shown in the public list. */
  label?: string | null;
  /** Matchmaking pairs only rooms with the same key (a hash of the rules). */
  configKey?: string | null;
}

export type CreateResult =
  | { ok: true }
  | { ok: false; reason: "exists" }
  | { ok: false; reason: "invalid-config"; message: string };

/** Stored on each socket; survives hibernation. Must stay under 16 KB. */
interface SocketAttachment {
  joined: boolean;
  seat: Seat | null;
}

interface MatchRow {
  code: string;
  created_at: number;
  updated_at: number;
  seed: string;
  config: string;
  state: string;
  move_number: number;
  finished: number;
  listing: string | null;
  label: string | null;
  config_key: string | null;
  /** 1 while the lobby lists this room. */
  listed: number;
  [key: string]: SqlStorageValue;
}

interface SeatRow {
  seat: string;
  token_hash: string;
  name: string | null;
  picture: string | null;
  picture_hash: string | null;
  color: string | null;
  [key: string]: SqlStorageValue;
}

interface ChatRow {
  id: number;
  seat: string;
  text: string | null;
  phrase: string | null;
  sent_at: number;
  [key: string]: SqlStorageValue;
}

/** Bump when createTables adds columns to existing tables. */
const SCHEMA_VERSION = 3;

export class Match extends DurableObject<Env> {
  private readonly sql: SqlStorage;
  /** When each seat last sent chat, for the rate limit. Lost on hibernation, which only relaxes it. */
  private readonly chatTimes = new Map<Seat, number[]>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    // Runs again each time the object wakes from hibernation, so keep it small.
    ctx.blockConcurrencyWhile(async () => this.createTables());
    // Keep-alive pings are answered without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING_MESSAGE, PONG_MESSAGE));
  }

  private createTables(): void {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS match (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        code TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        seed TEXT NOT NULL,
        config TEXT NOT NULL,
        state TEXT NOT NULL,
        move_number INTEGER NOT NULL DEFAULT 0,
        finished INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS seats (
        seat TEXT PRIMARY KEY,
        token_hash TEXT NOT NULL UNIQUE,
        name TEXT,
        claimed_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS moves (
        move_number INTEGER PRIMARY KEY,
        seat TEXT NOT NULL,
        action TEXT NOT NULL,
        played_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS chat (
        id INTEGER PRIMARY KEY,
        seat TEXT NOT NULL,
        text TEXT,
        phrase TEXT,
        sent_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value INTEGER NOT NULL
      );
    `);
    const version =
      this.sql.exec<{ value: number }>("SELECT value FROM meta WHERE key = 'schema'").toArray()[0]?.value ??
      1;
    if (version < 2) {
      // Version 2: public rooms, matchmaking and player pictures.
      addColumn(this.sql, "match", "listing TEXT");
      addColumn(this.sql, "match", "label TEXT");
      addColumn(this.sql, "match", "config_key TEXT");
      addColumn(this.sql, "match", "listed INTEGER NOT NULL DEFAULT 0");
      addColumn(this.sql, "seats", "picture TEXT");
      addColumn(this.sql, "seats", "picture_hash TEXT");
    }
    if (version < 3) {
      // Version 3: each player picks their own color.
      addColumn(this.sql, "seats", "color TEXT");
    }
    if (version < SCHEMA_VERSION) {
      this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('schema', ?)", SCHEMA_VERSION);
    }
  }

  // ------------------------------------------------------------ RPC methods

  /** Sets up a new match under this room code. Called once, by the Worker or the lobby. */
  async create(code: string, config?: unknown, options: CreateOptions = {}): Promise<CreateResult> {
    if (this.loadMatch()) return { ok: false, reason: "exists" };

    const chosenConfig = config ?? rules.defaultMatchConfig;
    const seed = randomToken(16);
    let state: unknown;
    try {
      state = rules.createInitialState(chosenConfig, seed);
    } catch (error) {
      return { ok: false, reason: "invalid-config", message: errorMessage(error) };
    }

    const now = Date.now();
    this.sql.exec(
      `INSERT INTO match (id, code, created_at, updated_at, seed, config, state, move_number, finished,
                          listing, label, config_key, listed)
       VALUES (1, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
      code,
      now,
      now,
      seed,
      JSON.stringify(chosenConfig),
      JSON.stringify(state),
      rules.getStatus(state).kind === "finished" ? 1 : 0,
      options.listing ?? null,
      options.label ?? null,
      options.configKey ?? null,
      // The lobby lists a matchmaking room itself as it creates it.
      options.listing === "matchmaking" ? 1 : 0,
    );
    await this.ctx.storage.setAlarm(now + KEEP_IDLE_MATCH_MS);
    return { ok: true };
  }

  /** Public facts about the match, or null if there is none. */
  async summary(): Promise<MatchSummary | null> {
    const row = this.loadMatch();
    if (!row) return null;
    return {
      code: row.code,
      createdAt: row.created_at,
      public: row.listing === "public",
      phase: this.phase(row),
      players: this.players(),
    };
  }

  /**
   * The seed, config and every move of a finished match, for a replay. Null when
   * there is no match; "not-finished" while it is being played, because the
   * seed would give away the deck and any hidden choices.
   */
  async record(): Promise<MatchRecordResponse | "not-finished" | null> {
    const row = this.loadMatch();
    if (!row) return null;
    if (!row.finished) return "not-finished";
    const actions = this.sql
      .exec<{ seat: string; action: string }>("SELECT seat, action FROM moves ORDER BY move_number")
      .toArray()
      .map((move) => ({ seat: move.seat as Seat, action: JSON.parse(move.action) as unknown }));
    const names = this.players();
    return {
      code: row.code,
      config: JSON.parse(row.config) as unknown,
      seed: row.seed,
      actions,
      status: rules.getStatus(JSON.parse(row.state)),
      startedAt: row.created_at,
      updatedAt: row.updated_at,
      names: { red: names.red.name, blue: names.blue.name },
    };
  }

  /** A seated player's picture, for the Worker to serve as an image. */
  async picture(seat: Seat): Promise<{ contentType: string; base64: string } | null> {
    const row = this.sql.exec<SeatRow>("SELECT picture FROM seats WHERE seat = ?", seat).toArray()[0];
    const found = row?.picture ? /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(row.picture) : null;
    return found ? { contentType: found[1]!, base64: found[2]! } : null;
  }

  // -------------------------------------------------------------- WebSocket

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected a WebSocket upgrade", { status: 426 });
    }
    if (!this.loadMatch()) return new Response("No such match", { status: 404 });

    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    setAttachment(server, { joined: false, seat: null });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const message = typeof raw === "string" ? parseClientMessage(raw) : null;
    if (!message) return reject(ws, "bad-message", "That message could not be read.");

    const row = this.loadMatch();
    if (!row) {
      ws.close(1011, "This match no longer exists.");
      return;
    }

    if (message.type === "join") return this.handleJoin(ws, message);
    if (message.type === "chat") return this.handleChat(ws, message);
    if (message.type === "undo-request") return this.handleUndoRequest(ws, row, message);
    if (message.type === "undo-reply") return this.handleUndoReply(ws, row, message);
    return this.handleAction(ws, row, message);
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    // Finish the closing handshake, echoing the code when it is one we may send.
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
      ws.close(code, reason);
    } else {
      ws.close();
    }
    if (getAttachment(ws).seat) {
      this.broadcastPresence(ws);
      await this.syncLobby(ws);
    }
  }

  async webSocketError(ws: WebSocket, error: unknown): Promise<void> {
    console.warn("match socket error", errorMessage(error));
    if (getAttachment(ws).seat) {
      this.broadcastPresence(ws);
      await this.syncLobby(ws);
    }
  }

  // ----------------------------------------------------------------- alarm

  /** Deletes the match once it has sat unused long enough; otherwise checks again later. */
  async alarm(): Promise<void> {
    const row = this.loadMatch();
    if (!row) {
      await this.ctx.storage.deleteAll();
      this.createTables();
      return;
    }
    const keepFor = row.finished ? KEEP_FINISHED_MATCH_MS : KEEP_IDLE_MATCH_MS;
    const expiresAt = row.updated_at + keepFor;
    if (Date.now() < expiresAt) {
      await this.ctx.storage.setAlarm(expiresAt);
      return;
    }
    for (const ws of this.ctx.getWebSockets()) ws.close(1001, "This match has expired.");
    if (row.listed) await this.lobby().remove(row.code);
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    // This instance may still get requests before it leaves memory.
    this.createTables();
  }

  // -------------------------------------------------------------- handlers

  private async handleJoin(ws: WebSocket, message: JoinMessage): Promise<void> {
    if (getAttachment(ws).joined) {
      // Already joined: just resend the current state.
      this.sendState(ws);
      return;
    }

    // Hash before touching storage, so the check-and-claim below runs with
    // no await in between and two players can't take the same seat.
    const presentedHash = message.token ? await sha256(message.token) : null;
    const newToken = randomToken(32);
    const newHash = await sha256(newToken);
    const picture = message.picture ?? null;
    const pictureHash = picture ? (await sha256(picture)).slice(0, 16) : null;

    let seat: Seat | null = null;
    let issuedToken: string | undefined;

    if (presentedHash) {
      const owned = this.sql
        .exec<SeatRow>("SELECT seat, token_hash, name FROM seats WHERE token_hash = ?", presentedHash)
        .toArray()[0];
      if (!owned) return reject(ws, "bad-token", "That seat token isn't valid for this match.");
      seat = owned.seat as Seat;
      if (message.name) this.sql.exec("UPDATE seats SET name = ? WHERE seat = ?", message.name, seat);
      if (message.color) this.sql.exec("UPDATE seats SET color = ? WHERE seat = ?", message.color, seat);
      if (picture) {
        this.sql.exec(
          "UPDATE seats SET picture = ?, picture_hash = ? WHERE seat = ?",
          picture,
          pictureHash,
          seat,
        );
      }
    } else if (!message.spectate) {
      const taken = new Set(
        this.sql
          .exec<SeatRow>("SELECT seat FROM seats")
          .toArray()
          .map((r) => r.seat),
      );
      const free = SEATS.find((s) => !taken.has(s));
      if (free) {
        this.sql.exec(
          `INSERT INTO seats (seat, token_hash, name, claimed_at, picture, picture_hash, color)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          free,
          newHash,
          message.name ?? null,
          Date.now(),
          picture,
          pictureHash,
          message.color ?? null,
        );
        seat = free;
        issuedToken = newToken;
      }
    }

    setAttachment(ws, { joined: true, seat });
    send(ws, { type: "welcome", seat, ...(issuedToken ? { token: issuedToken } : {}) });
    // Everyone gets fresh state: the players list changed, and the phase may have.
    this.broadcastState();
    if (seat) {
      const lines = this.chatHistory();
      if (lines.length) send(ws, { type: "chat", lines, history: true });
    }
    if (seat) await this.syncLobby();
  }

  private handleAction(ws: WebSocket, row: MatchRow, message: ActionMessage): void {
    const { joined, seat } = getAttachment(ws);
    if (!joined || !seat) return reject(ws, "not-seated", "Only a seated player can move.");

    const phase = this.phase(row);
    if (phase === "waiting") return reject(ws, "waiting", "Waiting for the other player to join.");
    if (phase === "finished") return reject(ws, "finished", "The game is over.");
    const state: unknown = JSON.parse(row.state);
    // During setup (secret picks, a draft) both seats may act at once, so an
    // older move number is expected; the rules refuse a repeated pick. Once
    // play starts, an old move number means a resend or a double click.
    const inSetup = rules.getStatus(state).kind === "setup";
    if (!inSetup && message.moveNumber !== row.move_number) {
      reject(ws, "stale", "The game moved on before your move arrived.");
      this.sendState(ws);
      return;
    }

    let result;
    try {
      result = rules.applyAction(state, seat, message.action);
    } catch (error) {
      console.error("rules threw on an action", errorMessage(error));
      return reject(ws, "illegal", "That move isn't allowed.");
    }
    if (!result.ok) return reject(ws, "illegal", result.reason);

    const moveNumber = row.move_number + 1;
    const finished = rules.getStatus(result.state).kind === "finished";
    const now = Date.now();
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(
        "UPDATE match SET state = ?, move_number = ?, finished = ?, updated_at = ? WHERE id = 1",
        JSON.stringify(result.state),
        moveNumber,
        finished ? 1 : 0,
        now,
      );
      this.sql.exec(
        "INSERT INTO moves (move_number, seat, action, played_at) VALUES (?, ?, ?, ?)",
        moveNumber,
        seat,
        JSON.stringify(message.action),
        now,
      );
    });

    this.broadcastState({ seat, action: message.action, moveNumber });
  }

  private handleChat(ws: WebSocket, message: ChatSendMessage): void {
    const { joined, seat } = getAttachment(ws);
    if (!joined || !seat) return reject(ws, "not-seated", "Only the two players can chat.");

    const now = Date.now();
    const recent = (this.chatTimes.get(seat) ?? []).filter((at) => now - at < CHAT_WINDOW_MS);
    if (recent.length >= CHAT_BURST) {
      this.chatTimes.set(seat, recent);
      return reject(ws, "chat-too-fast", "Slow down a little before sending more chat.");
    }
    recent.push(now);
    this.chatTimes.set(seat, recent);

    const text = message.text ?? null;
    const phrase = message.phrase ?? null;
    let id = 0;
    this.ctx.storage.transactionSync(() => {
      id = this.sql
        .exec<{ id: number }>(
          "INSERT INTO chat (seat, text, phrase, sent_at) VALUES (?, ?, ?, ?) RETURNING id",
          seat,
          text,
          phrase,
          now,
        )
        .one().id;
      this.sql.exec("DELETE FROM chat WHERE id <= ?", id - CHAT_HISTORY_LIMIT);
    });

    const line = toChatLine({ id, seat, text, phrase, sent_at: now });
    for (const other of this.ctx.getWebSockets()) {
      const attachment = getAttachment(other);
      // The players' chat is for the players: spectators don't get it.
      if (attachment.joined && attachment.seat) send(other, { type: "chat", lines: [line] });
    }
  }

  /*
   * Taking back a move. A player may ask to take back the move they just
   * played, once per move, until the other player moves. The other player
   * allows or refuses it; moving instead refuses it. The request lives in the
   * meta table (undo_move: the move asked about; undo_open: 1 while waiting).
   */

  private handleUndoRequest(ws: WebSocket, row: MatchRow, message: UndoRequestMessage): void {
    const { joined, seat } = getAttachment(ws);
    if (!joined || !seat)
      return reject(ws, "not-seated", "Only a seated player can ask to take back a move.");
    if (this.phase(row) !== "playing") return reject(ws, "no-undo", "There is no move to take back.");
    const moveNumber = row.move_number;
    if (message.moveNumber !== moveNumber) {
      reject(ws, "stale", "The game moved on before your request arrived.");
      this.sendState(ws);
      return;
    }
    if (this.moveSeat(moveNumber) !== seat)
      return reject(ws, "no-undo", "You can only take back your own last move.");
    if (this.meta("undo_move") === moveNumber)
      return reject(ws, "no-undo", "You have already asked about this move.");
    // Only a move played in turn can be taken back: not a setup pick.
    const before = this.replay(moveNumber - 1);
    const status = before === null ? null : rules.getStatus(before);
    if (status?.kind !== "playing" || status.toMove !== seat) {
      return reject(ws, "no-undo", "That move can't be taken back.");
    }
    this.ctx.storage.transactionSync(() => {
      this.setMeta("undo_move", moveNumber);
      this.setMeta("undo_open", 1);
    });
    this.broadcastState();
  }

  private handleUndoReply(ws: WebSocket, row: MatchRow, message: UndoReplyMessage): void {
    const { joined, seat } = getAttachment(ws);
    if (!joined || !seat) return reject(ws, "not-seated", "Only a seated player can answer.");
    const pending = this.pendingUndo(row);
    if (!pending || pending.moveNumber !== message.moveNumber || pending.seat === seat) {
      return reject(ws, "no-undo", "There is no request to answer.");
    }
    if (!message.accept) {
      this.setMeta("undo_open", 0);
      this.broadcastState(undefined, { ...pending, answer: "declined" });
      return;
    }
    const before = this.replay(pending.moveNumber - 1);
    if (before === null) {
      this.setMeta("undo_open", 0);
      return reject(ws, "no-undo", "That move can't be taken back.");
    }
    const now = Date.now();
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(
        "UPDATE match SET state = ?, move_number = ?, finished = 0, updated_at = ? WHERE id = 1",
        JSON.stringify(before),
        pending.moveNumber - 1,
        now,
      );
      this.sql.exec("DELETE FROM moves WHERE move_number >= ?", pending.moveNumber);
      // The move number will be used again, so forget the request entirely.
      this.sql.exec("DELETE FROM meta WHERE key IN ('undo_move', 'undo_open')");
    });
    this.broadcastState(undefined, { ...pending, answer: "accepted" });
  }

  /** The request waiting for an answer, if any. It lapses once another move is played. */
  private pendingUndo(row: MatchRow): UndoInfo | null {
    const moveNumber = row.move_number;
    if (row.finished || this.meta("undo_open") !== 1 || this.meta("undo_move") !== moveNumber) return null;
    const seat = this.moveSeat(moveNumber);
    return seat ? { seat, moveNumber, answer: "asked" } : null;
  }

  /** The game after the first `moves` moves, played again from the start; null if the rules refuse one. */
  private replay(moves: number): unknown {
    const row = this.loadMatch();
    if (!row) return null;
    try {
      let state: unknown = rules.createInitialState(JSON.parse(row.config), row.seed);
      const played = this.sql
        .exec<{ seat: string; action: string }>(
          "SELECT seat, action FROM moves WHERE move_number <= ? ORDER BY move_number",
          moves,
        )
        .toArray();
      for (const move of played) {
        const result = rules.applyAction(state, move.seat as Seat, JSON.parse(move.action));
        if (!result.ok) return null;
        state = result.state;
      }
      return state;
    } catch (error) {
      console.error("could not replay the match", errorMessage(error));
      return null;
    }
  }

  private moveSeat(moveNumber: number): Seat | null {
    const found = this.sql
      .exec<{ seat: string }>("SELECT seat FROM moves WHERE move_number = ?", moveNumber)
      .toArray()[0];
    return (found?.seat as Seat | undefined) ?? null;
  }

  private meta(key: string): number | null {
    return (
      this.sql.exec<{ value: number }>("SELECT value FROM meta WHERE key = ?", key).toArray()[0]?.value ??
      null
    );
  }

  private setMeta(key: string, value: number): void {
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, value);
  }

  // ---------------------------------------------------------------- helpers

  private chatHistory(): ChatLine[] {
    return this.sql
      .exec<ChatRow>("SELECT id, seat, text, phrase, sent_at FROM chat ORDER BY id")
      .toArray()
      .map(toChatLine);
  }

  private loadMatch(): MatchRow | null {
    return this.sql.exec<MatchRow>("SELECT * FROM match WHERE id = 1").toArray()[0] ?? null;
  }

  private phase(row: MatchRow): MatchPhase {
    if (row.finished) return "finished";
    const seated = this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM seats").one().n;
    return seated < SEATS.length ? "waiting" : "playing";
  }

  /** Who holds each seat and whether they are connected. Leave out a socket that is closing. */
  private players(closing?: WebSocket): PlayersInfo {
    const connected = new Set<Seat>();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === closing) continue;
      const { joined, seat } = getAttachment(ws);
      if (joined && seat) connected.add(seat);
    }
    const code = this.loadMatch()?.code ?? "";
    const seats = this.sql.exec<SeatRow>("SELECT seat, name, picture_hash, color FROM seats").toArray();
    const info = {} as PlayersInfo;
    for (const seat of SEATS) {
      const row = seats.find((r) => r.seat === seat);
      info[seat] = {
        claimed: Boolean(row),
        connected: connected.has(seat),
        name: row?.name ?? null,
        // The hash in the address changes with the picture, so browsers can cache it forever.
        picture: row?.picture_hash ? `${paths.picture(code, seat)}?v=${row.picture_hash}` : null,
        color: isPlayerColor(row?.color) ? row.color : null,
      };
    }
    return info;
  }

  /**
   * Keeps the lobby's entry for a public or matchmaking room up to date: listed
   * while the room waits for a second player and its host is connected.
   */
  private async syncLobby(closing?: WebSocket): Promise<void> {
    const row = this.loadMatch();
    if (!row?.listing) return;
    const players = this.players(closing);
    const host = SEATS.map((seat) => players[seat]).find((p) => p.claimed);
    const open = this.phase(row) === "waiting" && Boolean(host?.connected);
    if (open && host) {
      const entry: LobbyEntry = {
        code: row.code,
        kind: row.listing as Listing,
        configKey: row.config_key,
        label: row.label,
        hostName: host.name,
        hostPicture: host.picture,
        createdAt: row.created_at,
      };
      this.sql.exec("UPDATE match SET listed = 1 WHERE id = 1");
      await this.lobby().upsert(entry);
    } else if (row.listed) {
      this.sql.exec("UPDATE match SET listed = 0 WHERE id = 1");
      await this.lobby().remove(row.code);
    }
  }

  private lobby() {
    return this.env.LOBBY.getByName(LOBBY_NAME);
  }

  private stateFor(
    row: MatchRow,
    seat: Seat | null,
    lastMove?: StateMessage["lastMove"],
    undo: UndoInfo | null = this.pendingUndo(row),
  ): StateMessage {
    const state: unknown = JSON.parse(row.state);
    return {
      type: "state",
      phase: this.phase(row),
      moveNumber: row.move_number,
      view: rules.viewFor(state, seat ?? "spectator"),
      status: rules.getStatus(state),
      players: this.players(),
      ...(lastMove ? { lastMove } : {}),
      ...(undo ? { undo } : {}),
    };
  }

  private sendState(ws: WebSocket): void {
    const row = this.loadMatch();
    if (row) send(ws, this.stateFor(row, getAttachment(ws).seat));
  }

  /** Sends everyone fresh state. Pass `undo` to announce an answer to a request. */
  private broadcastState(lastMove?: StateMessage["lastMove"], undo?: UndoInfo): void {
    const row = this.loadMatch();
    if (!row) return;
    const undoShown = undo ?? this.pendingUndo(row);
    // Build each viewer's message once, not once per socket.
    const cache = new Map<Seat | null, StateMessage>();
    for (const ws of this.ctx.getWebSockets()) {
      const { joined, seat } = getAttachment(ws);
      if (!joined) continue;
      let message = cache.get(seat);
      if (!message) {
        // The action can hold a secret, so only the seat that played it sees it.
        const shown =
          lastMove && seat !== lastMove.seat
            ? { seat: lastMove.seat, moveNumber: lastMove.moveNumber }
            : lastMove;
        message = this.stateFor(row, seat, shown, undoShown);
        cache.set(seat, message);
      }
      send(ws, message);
    }
  }

  private broadcastPresence(closing?: WebSocket): void {
    const message: ServerMessage = { type: "presence", players: this.players(closing) };
    for (const ws of this.ctx.getWebSockets()) {
      if (ws !== closing && getAttachment(ws).joined) send(ws, message);
    }
  }
}

// ------------------------------------------------------------------ utilities

/** There is one lobby for the whole game. */
export const LOBBY_NAME = "main";

/** Adds a column to a table that was created before the column existed. */
function addColumn(sql: SqlStorage, table: string, definition: string): void {
  try {
    sql.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
  } catch (error) {
    // Already there: a new table got it from CREATE TABLE.
    if (!/duplicate column/i.test(errorMessage(error))) throw error;
  }
}

function toChatLine(row: ChatRow): ChatLine {
  return {
    id: row.id,
    seat: row.seat as Seat,
    sentAt: row.sent_at,
    ...(row.phrase ? { phrase: row.phrase as ChatPhrase } : { text: row.text ?? "" }),
  };
}

function getAttachment(ws: WebSocket): SocketAttachment {
  return (ws.deserializeAttachment() as SocketAttachment | null) ?? { joined: false, seat: null };
}

function setAttachment(ws: WebSocket, attachment: SocketAttachment): void {
  ws.serializeAttachment(attachment);
}

function send(ws: WebSocket, message: ServerMessage): void {
  try {
    ws.send(JSON.stringify(message));
  } catch {
    // The socket closed between our check and the send; its close handler tidies up.
  }
}

function reject(ws: WebSocket, code: RejectionCode, reason: string): void {
  send(ws, { type: "rejected", code, reason });
}

function randomToken(bytes: number): string {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  let text = "";
  for (const byte of data) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
