/**
 * The Worker in front of everything: serves the browser client's files,
 * answers the small JSON API, and hands each match's WebSockets to that
 * match's Durable Object.
 *
 *   GET  /api/info                  the app's display name
 *   POST /api/matches               create a match, returns its room code
 *   GET  /api/matches/CODE          who is seated and whether it has started
 *   GET  /api/matches/CODE/socket   WebSocket for playing or watching
 *   anything else                   the client's static files (index.html for unknown paths)
 */
import { appConfig } from "@game/config";
import {
  API_PREFIX,
  makeRoomCode,
  normalizeRoomCode,
  type AppInfo,
  type CreateMatchResponse,
} from "@game/protocol";

export { Match } from "./match";

/** Largest request body the API reads, in bytes. */
const MAX_BODY_BYTES = 32 * 1024;
/** Room codes are random; a collision is rare, so a few tries is plenty. */
const CREATE_ATTEMPTS = 5;

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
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

  return notFound();
}

async function createMatch(request: Request, env: Env): Promise<Response> {
  let config: unknown;
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    return json({ error: "too-large", message: "That request is too large." }, 413);
  }
  if (text.trim() !== "") {
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: "bad-json", message: "The request body isn't valid JSON." }, 400);
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return json({ error: "bad-body", message: "Send a JSON object." }, 400);
    }
    config = (body as { config?: unknown }).config;
  }

  for (let attempt = 0; attempt < CREATE_ATTEMPTS; attempt++) {
    const code = makeRoomCode();
    const result = await env.MATCHES.getByName(code).create(code, config);
    if (result.ok) {
      const response: CreateMatchResponse = { code };
      return json(response, 201);
    }
    if (result.reason === "invalid-config") {
      return json({ error: "invalid-config", message: result.message }, 400);
    }
    // "exists": that code is taken, try another.
  }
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
