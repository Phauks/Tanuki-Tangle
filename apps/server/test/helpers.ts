import { exports } from "cloudflare:workers";
import type { ClientMessage, ServerMessage } from "@game/protocol";
import type { GameStatus } from "../src/rules-contract";
import type { Action } from "./stand-in-rules";

export type View = { steps: { red: number; blue: number }; toMove: string; mySecret: number | null };
export type Message = ServerMessage<View, GameStatus, Action>;

export function api(path: string, init?: RequestInit): Promise<Response> {
  return exports.default.fetch(new Request(`https://example.com${path}`, init));
}

export async function createMatch(config?: unknown): Promise<string> {
  const response = await api("/api/matches", {
    method: "POST",
    body: config === undefined ? "" : JSON.stringify({ config }),
  });
  if (response.status !== 201) throw new Error(`create failed: ${response.status} ${await response.text()}`);
  return ((await response.json()) as { code: string }).code;
}

/** A test player: a WebSocket plus a queue of the messages it received. */
export class Player {
  private readonly inbox: Message[] = [];
  private readonly waiting: Array<() => void> = [];
  closed = false;

  private constructor(readonly ws: WebSocket) {
    ws.addEventListener("message", (event) => {
      this.inbox.push(JSON.parse(event.data as string) as Message);
      this.waiting.splice(0).forEach((wake) => wake());
    });
    ws.addEventListener("close", () => {
      this.closed = true;
      this.waiting.splice(0).forEach((wake) => wake());
    });
  }

  static async connect(code: string): Promise<Player> {
    const response = await api(`/api/matches/${code}/socket`, { headers: { Upgrade: "websocket" } });
    if (!response.webSocket) throw new Error(`no socket: ${response.status} ${await response.text()}`);
    response.webSocket.accept();
    return new Player(response.webSocket);
  }

  send(message: ClientMessage<Action> | Record<string, unknown>): void {
    this.ws.send(JSON.stringify(message));
  }

  sendRaw(text: string): void {
    this.ws.send(text);
  }

  /**
   * Waits for the next message of the given type (and matching `where`, if
   * given), dropping any earlier messages that don't match.
   */
  async next<T extends Message["type"]>(
    type: T,
    where: (message: Extract<Message, { type: T }>) => boolean = () => true,
    timeoutMs = 2000,
  ): Promise<Extract<Message, { type: T }>> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      while (this.inbox.length) {
        const message = this.inbox.shift()!;
        if (message.type === type && where(message as Extract<Message, { type: T }>)) {
          return message as Extract<Message, { type: T }>;
        }
      }
      if (this.closed) throw new Error(`socket closed while waiting for ${type}`);
      const left = deadline - Date.now();
      if (left <= 0) throw new Error(`timed out waiting for ${type}`);
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, left);
        this.waiting.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }

  /** Drops everything received so far. */
  clear(): void {
    this.inbox.length = 0;
  }

  close(): void {
    this.ws.close(1000, "done");
  }
}

/** Creates a match and seats two players. Returns them with the first mover first. */
export async function startMatch(config?: unknown): Promise<{
  code: string;
  first: Player;
  second: Player;
  tokens: Record<string, string>;
}> {
  const code = await createMatch(config);
  const red = await Player.connect(code);
  red.send({ type: "join", name: "Red" });
  const redWelcome = await red.next("welcome");
  const blue = await Player.connect(code);
  blue.send({ type: "join", name: "Blue" });
  const blueWelcome = await blue.next("welcome");
  const state = await blue.next("state");
  if (state.status.kind !== "playing") throw new Error("match did not start");
  const redFirst = state.status.toMove === "red";
  red.clear();
  blue.clear();
  return {
    code,
    first: redFirst ? red : blue,
    second: redFirst ? blue : red,
    tokens: { red: redWelcome.token!, blue: blueWelcome.token! },
  };
}
