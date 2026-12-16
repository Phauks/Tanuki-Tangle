import { describe, expect, it } from "vite-plus/test";
import { appConfig } from "@game/config";
import { ROOM_CODE_LENGTH, type MatchSummary } from "@game/protocol";
import { api, createMatch, startMatch } from "./helpers";

describe("HTTP API", () => {
  it("reports the display name from the one config file", async () => {
    const response = await api("/api/info");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ displayName: appConfig.displayName });
  });

  it("answers a missing build file with a 404, never the page", async () => {
    const response = await api("/assets/index-missing.css");
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type") ?? "").not.toMatch(/^text\/html/);
  });

  it("creates a match and describes it", async () => {
    const code = await createMatch();
    expect(code).toHaveLength(ROOM_CODE_LENGTH);

    const response = await api(`/api/matches/${code.toLowerCase()}`);
    expect(response.status).toBe(200);
    const summary = (await response.json()) as Record<string, unknown>;
    expect(summary).toMatchObject({
      code,
      phase: "waiting",
      players: {
        red: { claimed: false, connected: false, name: null },
        blue: { claimed: false, connected: false, name: null },
      },
    });
  });

  it("says whose turn it is and how many moves were played", async () => {
    const { code, first } = await startMatch();
    const before = (await (await api(`/api/matches/${code}`)).json()) as MatchSummary;
    expect(before.moveNumber).toBe(0);
    expect(before.status).toMatchObject({ kind: "playing" });
    const firstSeat = before.status.kind === "playing" ? before.status.toMove : null;

    first.send({ type: "action", action: { type: "step" }, moveNumber: 0 });
    await first.next("state", (m) => m.moveNumber === 1);
    const after = (await (await api(`/api/matches/${code}`)).json()) as MatchSummary;
    expect(after.moveNumber).toBe(1);
    expect(after.status).toEqual({ kind: "playing", toMove: firstSeat === "red" ? "blue" : "red" });
  });

  it("accepts a custom config and refuses an invalid one", async () => {
    await expect(createMatch({ stepsToWin: 5 })).resolves.toHaveLength(ROOM_CODE_LENGTH);

    const bad = await api("/api/matches", {
      method: "POST",
      body: JSON.stringify({ config: { stepsToWin: 0 } }),
    });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: "invalid-config" });
  });

  it("refuses bad bodies", async () => {
    const notJson = await api("/api/matches", { method: "POST", body: "{" });
    expect(notJson.status).toBe(400);
    const array = await api("/api/matches", { method: "POST", body: "[]" });
    expect(array.status).toBe(400);
    const huge = await api("/api/matches", {
      method: "POST",
      body: JSON.stringify({ config: "x".repeat(40_000) }),
    });
    expect(huge.status).toBe(413);
  });

  it("answers 404 for an unknown match and 400 for a malformed code", async () => {
    expect((await api("/api/matches/ZZZZZZ")).status).toBe(404);
    expect((await api("/api/matches/nope")).status).toBe(400);
    expect((await api("/api/nothing")).status).toBe(404);
  });

  it("checks methods and the WebSocket upgrade", async () => {
    expect((await api("/api/matches")).status).toBe(405);
    expect((await api("/api/info", { method: "POST" })).status).toBe(405);
    const code = await createMatch();
    expect((await api(`/api/matches/${code}/socket`)).status).toBe(426);
  });

  it("serves the client's page for paths outside the API", async () => {
    const response = await api("/match/ABCDEF");
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("text/html");
  });
});
