import { env } from "cloudflare:workers";
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vite-plus/test";
import { MAX_PICTURE_LENGTH, type MatchmakingResponse, type PublicRoomsResponse } from "@game/protocol";
import { LOBBY_NAME } from "../src/match";
import { Player, api, createMatch } from "./helpers";

/** A 1 by 1 pixel PNG. */
const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const PNG = `data:image/png;base64,${PNG_BASE64}`;
const OTHER_PICTURE = "data:image/webp;base64,UklGRiQAAABXRUJQ";

async function publicRooms(): Promise<PublicRoomsResponse["rooms"]> {
  const response = await api("/api/rooms");
  expect(response.status).toBe(200);
  return ((await response.json()) as PublicRoomsResponse).rooms;
}

async function findMatch(config?: unknown): Promise<MatchmakingResponse> {
  const response = await api("/api/matchmaking", {
    method: "POST",
    body: config === undefined ? "" : JSON.stringify({ config }),
  });
  expect(response.status).toBe(200);
  return (await response.json()) as MatchmakingResponse;
}

/** The match tells the lobby after it answers the player, so wait for the lobby to catch up. */
async function eventually(check: () => Promise<void>, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      return await check();
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }
}

async function seat(
  code: string,
  join: Record<string, unknown> = {},
): Promise<{ player: Player; token: string }> {
  const player = await Player.connect(code);
  player.send({ type: "join", ...join });
  const welcome = await player.next("welcome");
  return { player, token: welcome.token! };
}

describe("player pictures", () => {
  it("serves a seated player's picture at the address in the players list", async () => {
    const code = await createMatch();
    const { player } = await seat(code, { name: "Ada", picture: PNG });
    const state = await player.next("state");
    const address = state.players.red.picture!;
    expect(address).toMatch(new RegExp(`^/api/matches/${code}/pictures/red\\?v=[0-9a-f]{16}$`));
    expect(state.players.blue.picture).toBeNull();

    const image = await api(address);
    expect(image.status).toBe(200);
    expect(image.headers.get("Content-Type")).toBe("image/png");
    expect(image.headers.get("Cache-Control")).toContain("immutable");
    expect(image.headers.get("X-Content-Type-Options")).toBe("nosniff");
    const bytes = new Uint8Array(await image.arrayBuffer());
    expect(bytes).toEqual(Uint8Array.from(atob(PNG_BASE64), (c) => c.charCodeAt(0)));

    expect((await api(`/api/matches/${code}/pictures/blue`)).status).toBe(404);
    expect((await api(`/api/matches/${code}/pictures/green`)).status).toBe(404);
    expect((await api(`/api/matches/${code}/pictures/red`, { method: "POST" })).status).toBe(405);
  });

  it("gives a new address when a player rejoins with a new picture", async () => {
    const code = await createMatch();
    const { player, token } = await seat(code, { picture: PNG });
    const before = (await player.next("state")).players.red.picture;

    const again = await Player.connect(code);
    again.send({ type: "join", token, picture: OTHER_PICTURE });
    await again.next("welcome");
    const after = (await again.next("state")).players.red.picture;
    expect(after).not.toBe(before);
    expect(after).toMatch(/\?v=[0-9a-f]{16}$/);
  });

  it("refuses a picture that isn't a small PNG, JPEG or WebP data URL", async () => {
    const code = await createMatch();
    for (const picture of [
      "https://example.com/me.png",
      "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
      `data:image/png;base64,${"A".repeat(MAX_PICTURE_LENGTH)}`,
    ]) {
      const player = await Player.connect(code);
      player.send({ type: "join", picture });
      expect((await player.next("rejected")).code).toBe("bad-message");
      player.close();
    }
  });
});

describe("public rooms", () => {
  it("lists a public room while its host waits, and drops it once it fills", async () => {
    const response = await api("/api/matches", {
      method: "POST",
      body: JSON.stringify({ public: true, label: "  Classic cards\n " }),
    });
    expect(response.status).toBe(201);
    const { code } = (await response.json()) as { code: string };
    expect(await (await api(`/api/matches/${code}`)).json()).toMatchObject({ public: true });

    // Not listed until the host is in the room.
    expect((await publicRooms()).map((r) => r.code)).not.toContain(code);

    const host = await seat(code, { name: "Ada", picture: PNG });
    await eventually(async () => {
      const room = (await publicRooms()).find((r) => r.code === code);
      expect(room).toMatchObject({
        code,
        label: "Classic cards",
        host: { name: "Ada", picture: expect.stringMatching(`/api/matches/${code}/pictures/red`) },
      });
    });

    await seat(code, { name: "Bea" });
    await eventually(async () => expect((await publicRooms()).map((r) => r.code)).not.toContain(code));
    host.player.close();
  });

  it("drops a public room while its host is away and lists it again when they return", async () => {
    const code = await createRoom({ public: true });
    const host = await seat(code);
    await eventually(async () => expect((await publicRooms()).map((r) => r.code)).toContain(code));

    host.player.close();
    await eventually(async () => expect((await publicRooms()).map((r) => r.code)).not.toContain(code));

    await seat(code, { token: host.token });
    await eventually(async () => expect((await publicRooms()).map((r) => r.code)).toContain(code));
  });

  it("never lists a private room", async () => {
    const code = await createMatch();
    await seat(code);
    expect(await (await api(`/api/matches/${code}`)).json()).toMatchObject({ public: false });
    // Give a wrong listing time to show up before checking.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect((await publicRooms()).map((r) => r.code)).not.toContain(code);
  });

  it("checks the method", async () => {
    expect((await api("/api/rooms", { method: "POST" })).status).toBe(405);
  });
});

describe("matchmaking", () => {
  it("pairs players two by two", async () => {
    const config = { stepsToWin: 11 };
    const first = await findMatch(config);
    expect(first.waiting).toBe(true);
    const second = await findMatch(config);
    expect(second).toEqual({ code: first.code, waiting: false });
    const third = await findMatch(config);
    expect(third.waiting).toBe(true);
    expect(third.code).not.toBe(first.code);

    // The room is a normal match with the chosen rules, and never public.
    const summary = await (await api(`/api/matches/${first.code}`)).json();
    expect(summary).toMatchObject({ public: false, phase: "waiting" });
  });

  it("pairs only players who chose the same rules, in any key order", async () => {
    const a = await findMatch({ stepsToWin: 12, setupPicks: true });
    const b = await findMatch({ stepsToWin: 13, setupPicks: true });
    expect(b.waiting).toBe(true);
    expect(b.code).not.toBe(a.code);
    const c = await findMatch({ setupPicks: true, stepsToWin: 12 });
    expect(c).toEqual({ code: a.code, waiting: false });
  });

  it("hands a room to someone else if the paired player never arrives", async () => {
    const config = { stepsToWin: 14 };
    const host = await findMatch(config);
    await seat(host.code);
    const late = await findMatch(config);
    expect(late.code).toBe(host.code);

    // While the room is held, the next seeker waits in a new room.
    const meanwhile = await findMatch(config);
    expect(meanwhile.code).not.toBe(host.code);

    // The hold runs out.
    await runInDurableObject(env.LOBBY.getByName(LOBBY_NAME), async (_instance, state) => {
      state.storage.sql.exec("UPDATE rooms SET reserved_until = ? WHERE code = ?", Date.now() - 1, host.code);
    });
    expect(await findMatch(config)).toEqual({ code: host.code, waiting: false });
  });

  it("stops offering a room once both seats are taken", async () => {
    const config = { stepsToWin: 15 };
    const host = await findMatch(config);
    await seat(host.code);
    await findMatch(config);
    await seat(host.code);
    await eventually(async () => {
      const rows = await runInDurableObject(env.LOBBY.getByName(LOBBY_NAME), (_instance, state) =>
        state.storage.sql.exec("SELECT code FROM rooms WHERE code = ?", host.code).toArray(),
      );
      expect(rows).toEqual([]);
    });
    expect((await findMatch(config)).waiting).toBe(true);
  });

  it("refuses invalid rules and checks the method", async () => {
    const bad = await api("/api/matchmaking", {
      method: "POST",
      body: JSON.stringify({ config: { stepsToWin: 0 } }),
    });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: "invalid-config" });
    expect((await api("/api/matchmaking")).status).toBe(405);
  });
});

describe("older matches", () => {
  it("adds the new columns to a match stored before pictures and listings", async () => {
    const code = await createMatch();
    const stub = env.MATCHES.getByName(code);
    // Make the storage look like it did before schema version 2.
    await runInDurableObject(stub, async (_instance, state) => {
      const sql = state.storage.sql;
      for (const column of ["listing", "label", "config_key", "listed"]) {
        sql.exec(`ALTER TABLE match DROP COLUMN ${column}`);
      }
      for (const column of ["picture", "picture_hash", "color"])
        sql.exec(`ALTER TABLE seats DROP COLUMN ${column}`);
      sql.exec("DROP TABLE meta");
    });
    await evictDurableObject(stub);

    expect(await stub.summary()).toMatchObject({ code, public: false });
    const { player } = await seat(code, { picture: PNG, color: "pink" });
    const state = await player.next("state");
    expect(state.players.red.picture).toMatch(/\?v=/);
    expect(state.players.red.color).toBe("pink");
  });
});

async function createRoom(body: Record<string, unknown>): Promise<string> {
  const response = await api("/api/matches", { method: "POST", body: JSON.stringify(body) });
  expect(response.status).toBe(201);
  return ((await response.json()) as { code: string }).code;
}
