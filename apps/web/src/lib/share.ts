/**
 * Shared game links. A finished game travels inside its own link: the record
 * (rules, seed and every move) is squeezed with the browser's built-in
 * deflate and written into the part of the address after "#", which browsers
 * never send to the server. So a shared game needs no storage anywhere, still
 * opens offline, and replays exactly, because the rules are deterministic.
 *
 *   https://<site>/replay#g1.<base64url of deflate-raw(JSON of the record)>
 */
import { RULES_VERSION, replayRecord } from "@game/rules";
import type { GameRecord, Seat } from "@game/rules";

/** The page a shared game opens on. */
export const REPLAY_PATH = "/replay";
/** Marks the format, so a later change can still read older links. */
const FORMAT = "g1";
/** A shared record that unpacks to more than this is refused, so a hostile link can't exhaust memory. */
const MAX_UNPACKED_BYTES = 512 * 1024;

/** What a shared link carries: the record, and the players' names when they gave them. */
export interface SharedGame {
  record: GameRecord;
  names?: Partial<Record<Seat, string>>;
}

/** The full address of a link that opens this game as a replay. */
export async function shareLink(game: SharedGame, origin = location.origin): Promise<string> {
  return `${origin}${REPLAY_PATH}#${await encodeGame(game)}`;
}

export async function encodeGame(game: SharedGame): Promise<string> {
  const { record } = game;
  // Only what a replay needs; the list of games rebuilds the rest.
  const packed = {
    v: record.rulesVersion,
    c: record.config,
    s: record.seed,
    a: record.actions.map(({ seat, action }) => [seat, action]),
    t: record.startedAt,
    // When each move was played, in whole seconds after the start; null where unknown.
    ...(record.actions.some((x) => x.at)
      ? { m: record.actions.map((x) => secondsAfter(record.startedAt, x.at)) }
      : {}),
    u: record.updatedAt,
    ...(game.names && Object.keys(game.names).length ? { n: game.names } : {}),
  };
  const bytes = await squeeze(
    new TextEncoder().encode(JSON.stringify(packed)),
    new CompressionStream("deflate-raw"),
  );
  return `${FORMAT}.${toBase64Url(bytes)}`;
}

/**
 * Reads a shared game from the text after "#". Returns null for anything that
 * isn't one: the link was cut short, edited, or made by something else.
 * The moves themselves are checked later, when the replay runs them through the rules.
 */
export async function decodeGame(hash: string): Promise<SharedGame | null> {
  const text = hash.startsWith("#") ? hash.slice(1) : hash;
  const dot = text.indexOf(".");
  if (dot < 0 || text.slice(0, dot) !== FORMAT) return null;
  try {
    const bytes = fromBase64Url(text.slice(dot + 1));
    const json = new TextDecoder().decode(
      await squeeze(bytes, new DecompressionStream("deflate-raw"), MAX_UNPACKED_BYTES),
    );
    return unpack(JSON.parse(json));
  } catch {
    return null;
  }
}

function unpack(value: unknown): SharedGame | null {
  if (!isObject(value)) return null;
  const { v, c, s, a, t, u, n, m } = value;
  if (!isObject(c) || typeof s !== "string" || !Array.isArray(a)) return null;
  const actions: GameRecord["actions"] = [];
  for (const entry of a) {
    if (!Array.isArray(entry) || entry.length !== 2) return null;
    const [seat, action] = entry as unknown[];
    if ((seat !== "red" && seat !== "blue") || !isObject(action)) return null;
    actions.push({ seat, action: action as GameRecord["actions"][number]["action"] });
  }
  const startedAt = typeof t === "string" ? t : new Date(0).toISOString();
  // Move times, when the link has them: seconds after the start.
  if (Array.isArray(m) && typeof t === "string" && Number.isFinite(Date.parse(t))) {
    actions.forEach((entry, i) => {
      const seconds = m[i];
      if (typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0)
        entry.at = new Date(Date.parse(t) + seconds * 1000).toISOString();
    });
  }
  const record: GameRecord = {
    rulesVersion: typeof v === "number" ? v : RULES_VERSION,
    config: c as unknown as GameRecord["config"],
    seed: s,
    actions,
    status: { kind: "setup", waitingFor: [] },
    startedAt,
    updatedAt: typeof u === "string" ? u : startedAt,
  };
  // Play the moves through the rules to learn how the game ended. A record whose
  // rules can't even set up the opening position isn't a game.
  const last = replayRecord(record).states.at(-1);
  if (!last) return null;
  record.status = last.status;
  const names: Partial<Record<Seat, string>> = {};
  if (isObject(n)) {
    for (const seat of ["red", "blue"] as const) {
      const name = n[seat];
      if (typeof name === "string" && name.trim()) names[seat] = name.trim().slice(0, 40);
    }
  }
  return Object.keys(names).length ? { record, names } : { record };
}

function secondsAfter(start: string, at: string | undefined): number | null {
  if (!at) return null;
  const seconds = Math.round((Date.parse(at) - Date.parse(start)) / 1000);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Runs bytes through a compression or decompression stream, stopping past `limit` bytes out. */
async function squeeze(
  input: Uint8Array,
  stream: CompressionStream | DecompressionStream,
  limit = Infinity,
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  // Errors surface through the reader below; don't leave this promise unhandled.
  void writer
    .write(input as Uint8Array<ArrayBuffer>)
    .then(() => writer.close())
    .catch(() => {});
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Error("too large");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error("not base64url");
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}
