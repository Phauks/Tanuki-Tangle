/**
 * The lobby: one Durable Object for the whole game that knows which rooms are
 * waiting for a second player.
 *
 * It is only an index. Each match object stays the source of truth and tells
 * the lobby when its room opens (host seated and connected, second seat free)
 * or closes. The lobby answers the public room list and pairs players for
 * matchmaking.
 */
import { DurableObject } from "cloudflare:workers";
import { makeRoomCode, type MatchmakingResponse, type PublicRoom } from "@game/protocol";
import type { Listing } from "./match";

export interface LobbyEntry {
  code: string;
  kind: Listing;
  configKey: string | null;
  label: string | null;
  hostName: string | null;
  hostPicture: string | null;
  createdAt: number;
}

export type FindMatchResult =
  | ({ ok: true } & MatchmakingResponse)
  | { ok: false; reason: "invalid-config"; message: string }
  | { ok: false; reason: "no-code" };

/** How long a matchmaking room is held for the player it was handed to. */
export const RESERVATION_MS = 30_000;
/** A matchmaking room whose host never connected is dropped after this long. */
export const UNCONFIRMED_ROOM_MS = 60_000;
/** A listed room not heard from in this long is dropped, in case a close was missed. */
export const STALE_ROOM_MS = 6 * 60 * 60 * 1000;
/** The most public rooms returned at once. */
export const MAX_LISTED_ROOMS = 50;

const CREATE_ATTEMPTS = 5;

interface RoomRow {
  code: string;
  kind: string;
  config_key: string | null;
  label: string | null;
  host_name: string | null;
  host_picture: string | null;
  created_at: number;
  updated_at: number;
  confirmed: number;
  reserved_until: number | null;
  [key: string]: SqlStorageValue;
}

export class Lobby extends DurableObject<Env> {
  private readonly sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS rooms (
          code TEXT PRIMARY KEY,
          kind TEXT NOT NULL,
          config_key TEXT,
          label TEXT,
          host_name TEXT,
          host_picture TEXT,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          confirmed INTEGER NOT NULL DEFAULT 0,
          reserved_until INTEGER
        );
        CREATE INDEX IF NOT EXISTS rooms_by_kind ON rooms (kind, config_key, created_at);
      `);
    });
  }

  /** A match reports that its room is open. */
  async upsert(entry: LobbyEntry): Promise<void> {
    this.sql.exec(
      `INSERT INTO rooms (code, kind, config_key, label, host_name, host_picture, created_at, updated_at, confirmed)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
       ON CONFLICT (code) DO UPDATE SET
         host_name = excluded.host_name,
         host_picture = excluded.host_picture,
         label = excluded.label,
         updated_at = excluded.updated_at,
         confirmed = 1`,
      entry.code,
      entry.kind,
      entry.configKey,
      entry.label,
      entry.hostName,
      entry.hostPicture,
      entry.createdAt,
      Date.now(),
    );
  }

  /** A match reports that its room closed (full, host gone, or deleted). */
  async remove(code: string): Promise<void> {
    this.sql.exec("DELETE FROM rooms WHERE code = ?", code);
  }

  /** Public rooms waiting for a second player, newest first. */
  async listPublic(): Promise<PublicRoom[]> {
    this.prune();
    return this.sql
      .exec<RoomRow>(
        "SELECT * FROM rooms WHERE kind = 'public' AND confirmed = 1 ORDER BY created_at DESC LIMIT ?",
        MAX_LISTED_ROOMS,
      )
      .toArray()
      .map((row) => ({
        code: row.code,
        label: row.label,
        host: { name: row.host_name, picture: row.host_picture },
        createdAt: row.created_at,
      }));
  }

  /**
   * Pairs the caller with the longest-waiting matchmaking room for the same
   * rules, or creates a new room for them to wait in.
   */
  async findMatch(configKey: string, config: unknown): Promise<FindMatchResult> {
    // One request at a time, so two players can't be handed the same room and
    // two lone players can't each open a room for the same rules. Matchmaking
    // requests are rare enough that this costs nothing noticeable.
    return this.ctx.blockConcurrencyWhile(async () => {
      this.prune();
      const now = Date.now();
      const waiting = this.sql
        .exec<RoomRow>(
          `SELECT code FROM rooms
           WHERE kind = 'matchmaking' AND config_key = ? AND (reserved_until IS NULL OR reserved_until < ?)
           ORDER BY created_at LIMIT 1`,
          configKey,
          now,
        )
        .toArray()[0];
      if (waiting) {
        this.sql.exec(
          "UPDATE rooms SET reserved_until = ? WHERE code = ?",
          now + RESERVATION_MS,
          waiting.code,
        );
        return { ok: true, code: waiting.code, waiting: false };
      }

      for (let attempt = 0; attempt < CREATE_ATTEMPTS; attempt++) {
        const code = makeRoomCode();
        const result = await this.env.MATCHES.getByName(code).create(code, config, {
          listing: "matchmaking",
          configKey,
        });
        if (result.ok) {
          this.sql.exec(
            `INSERT INTO rooms (code, kind, config_key, created_at, updated_at, confirmed)
             VALUES (?, 'matchmaking', ?, ?, ?, 0)`,
            code,
            configKey,
            now,
            now,
          );
          return { ok: true, code, waiting: true };
        }
        if (result.reason === "invalid-config") return result;
      }
      return { ok: false, reason: "no-code" };
    });
  }

  /** Drops rooms whose host never arrived and rooms not heard from in a long time. */
  private prune(): void {
    const now = Date.now();
    this.sql.exec(
      "DELETE FROM rooms WHERE (confirmed = 0 AND created_at < ?) OR updated_at < ?",
      now - UNCONFIRMED_ROOM_MS,
      now - STALE_ROOM_MS,
    );
  }
}
