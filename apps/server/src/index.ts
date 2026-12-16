/**
 * The Worker in front of everything: serves the browser client's files,
 * answers the small JSON API, and hands each match's WebSockets to that
 * match's Durable Object.
 *
 *   GET  /api/info                  the app's display name
 *   POST /api/matches               create a match, returns its room code
 *   GET  /api/matches/CODE          who is seated and whether it has started
 *   GET  /api/matches/CODE/socket   WebSocket for playing or watching
 *   GET  /api/matches/CODE/pictures/SEAT   a seated player's picture
 *   GET  /api/matches/CODE/record   a finished match's seed and moves, for a replay
 *   GET  /api/rooms                 public rooms waiting for a second player
 *   POST /api/matchmaking           pair with someone waiting, or open a room to wait in
 *   GET  /assets/...                the client's hashed build files; a missing one is a 404
 *   anything else                   the client's static files (index.html for unknown paths)
 */
import { appConfig } from "@game/config";
import {
  API_PREFIX,
  SEATS,
  cleanLabel,
  makeRoomCode,
  normalizeRoomCode,
  type AppInfo,
  type CreateMatchResponse,
  type MatchmakingResponse,
  type PublicRoomsResponse,
  type Seat,
} from "@game/protocol";
import { LOBBY_NAME } from "./match";
import { rules } from "./rules";

export { Lobby } from "./lobby";
export { Match } from "./match";

/** Largest request body the API reads, in bytes. */
const MAX_BODY_BYTES = 32 * 1024;
/** Room codes are random; a collision is rare, so a few tries is plenty. */
const CREATE_ATTEMPTS = 5;

/** Where Vite puts the client's hashed build files (stylesheets, scripts, fonts). */
const ASSETS_PREFIX = "/assets";

/**
 * A hashed build file, or a 404. The single-page fallback would answer a
 * missing file with index.html and a 200, and a browser that asked for an old
 * or new stylesheet while a deploy rolls out would then load a page with no
 * styles. Worse, the offline service worker would save that page as the
 * stylesheet and serve it on every visit. A 404 makes the browser and the
 * service worker treat the file as missing and try again later instead.
 */
async function buildFile(request: Request, env: Env): Promise<Response> {
  const response = await env.ASSETS.fetch(request);
  const type = response.headers.get("content-type") ?? "";
  if (response.ok && type.startsWith("text/html")) {
    return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  }
  return response;
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith(`${ASSETS_PREFIX}/`)) return buildFile(request, env);
    if (url.pathname !== API_PREFIX && !url.pathname.startsWith(`${API_PREFIX}/`)) {
      return env.ASSETS.fetch(request);
    }
    try {
      return await handleApi(request, env, url);
    } catch (error) {
      console.error("API error", error instanceof Error ? error.stack : error);
      return json({ error: "server-error", message: "Something went wrong on the server." }, 500);
    }
  },
} satisfies ExportedHandler<Env>;

async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
  const parts = url.pathname.slice(API_PREFIX.length + 1).split("/");

  // /api/info
  if (parts.length === 1 && parts[0] === "info") {
    if (request.method !== "GET") return methodNotAllowed("GET");
    const info: AppInfo = { displayName: appConfig.displayName };
    return json(info);
  }

  // /api/rooms
  if (parts.length === 1 && parts[0] === "rooms") {
    if (request.method !== "GET") return methodNotAllowed("GET");
    const response: PublicRoomsResponse = { rooms: await lobby(env).listPublic() };
    return json(response);
  }

  // /api/matchmaking
  if (parts.length === 1 && parts[0] === "matchmaking") {
    if (request.method !== "POST") return methodNotAllowed("POST");
    return findMatch(request, env);
  }

  if (parts[0] !== "matches") return notFound();

  // /api/matches
  if (parts.length === 1) {
    if (request.method !== "POST") return methodNotAllowed("POST");
    return createMatch(request, env);
  }

  const code = normalizeRoomCode(parts[1] ?? "");
  if (!code) return json({ error: "bad-code", message: "That isn't a room code." }, 400);
  const match = env.MATCHES.getByName(code);

  // /api/matches/CODE
  if (parts.length === 2) {
    if (request.method !== "GET") return methodNotAllowed("GET");
    const summary = await match.summary();
    return summary ? json(summary) : json({ error: "not-found", message: "No match has that code." }, 404);
  }

  // /api/matches/CODE/socket
  if (parts.length === 3 && parts[2] === "socket") {
    if (request.method !== "GET") return methodNotAllowed("GET");
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return json({ error: "upgrade-required", message: "Connect with a WebSocket." }, 426);
    }
    return match.fetch(request);
  }

  // /api/matches/CODE/record
  if (parts.length === 3 && parts[2] === "record") {
    if (request.method !== "GET") return methodNotAllowed("GET");
    const record = await match.record();
    if (!record) return json({ error: "not-found", message: "No match has that code." }, 404);
    if (record === "not-finished") {
      return json({ error: "not-finished", message: "The game isn't over yet." }, 409);
    }
    return json(record);
  }

  // /api/matches/CODE/pictures/SEAT
  if (parts.length === 4 && parts[2] === "pictures") {
    if (request.method !== "GET") return methodNotAllowed("GET");
    const seat = SEATS.find((s) => s === parts[3]);
    if (!seat) return notFound();
    return pictureResponse(await match.picture(seat as Seat));
  }

  return notFound();
}

async function createMatch(request: Request, env: Env): Promise<Response> {
  const body = await readBody(request);
  if (body instanceof Response) return body;
  const listing = body.public === true ? "public" : null;
  const label = listing ? cleanLabel(body.label) : null;

  for (let attempt = 0; attempt < CREATE_ATTEMPTS; attempt++) {
    const code = makeRoomCode();
    const result = await env.MATCHES.getByName(code).create(code, body.config, { listing, label });
    if (result.ok) {
      const response: CreateMatchResponse = { code };
      return json(response, 201);
    }
    if (result.reason === "invalid-config") {
      return json({ error: "invalid-config", message: result.message }, 400);
    }
    // "exists": that code is taken, try another.
  }
  return noCode();
}

async function findMatch(request: Request, env: Env): Promise<Response> {
  const body = await readBody(request);
  if (body instanceof Response) return body;
  // Players are paired only with someone who chose exactly the same rules.
  const configKey = await sha256(canonicalJson(body.config ?? rules.defaultMatchConfig));
  const result = await lobby(env).findMatch(configKey, body.config);
  if (result.ok) {
    const response: MatchmakingResponse = { code: result.code, waiting: result.waiting };
    return json(response);
  }
  if (result.reason === "invalid-config") {
    return json({ error: "invalid-config", message: result.message }, 400);
  }
  return noCode();
}

/** Reads an optional JSON object body. Returns an error response if it's unusable. */
async function readBody(request: Request): Promise<Record<string, unknown> | Response> {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    return json({ error: "too-large", message: "That request is too large." }, 413);
  }
  if (text.trim() === "") return {};
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ error: "bad-json", message: "The request body isn't valid JSON." }, 400);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return json({ error: "bad-body", message: "Send a JSON object." }, 400);
  }
  return body as Record<string, unknown>;
}

function pictureResponse(picture: { contentType: string; base64: string } | null): Response {
  if (!picture) return json({ error: "not-found", message: "That player has no picture." }, 404);
  const bytes = Uint8Array.from(atob(picture.base64), (c) => c.charCodeAt(0));
  return new Response(bytes, {
    headers: {
      "Content-Type": picture.contentType,
      // The address carries a hash of the picture, so a new picture gets a new address.
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function lobby(env: Env) {
  return env.LOBBY.getByName(LOBBY_NAME);
}

/** JSON with object keys sorted, so the same rules always give the same text. */
function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    inner && typeof inner === "object" && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : inner,
  );
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function noCode(): Response {
  return json({ error: "no-code", message: "Couldn't find a free room code. Please try again." }, 503);
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function notFound(): Response {
  return json({ error: "not-found", message: "There's nothing here." }, 404);
}

function methodNotAllowed(allow: string): Response {
  return new Response(JSON.stringify({ error: "method-not-allowed" }), {
    status: 405,
    headers: { Allow: allow, "Content-Type": "application/json; charset=utf-8" },
  });
}
