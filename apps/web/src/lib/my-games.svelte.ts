/**
 * The online games this browser holds a seat in, so a player can keep several
 * going at once and come back to any of them: after a refresh, from the main
 * menu, or from the in-game menu.
 *
 * The seat itself is the seat token MatchConnection keeps per room; this list
 * only remembers which rooms to offer, and what each looked like last time.
 */
import type { MatchStatus, MatchSummary, Seat } from "@game/protocol";
import { getMatch } from "@game/protocol/client";

/** Generic on purpose: the app's name may change. */
const KEY = "game:my-games:v1";
/** The most games remembered; the oldest drop off first. */
const LIMIT = 20;

export interface MyGame {
  code: string;
  seat: Seat;
  /** When this browser last had the game open. */
  openedAt: number;
  /** The move number seen when the game was last open, to tell when the other player has moved. */
  seenMove: number;
}

/** What the server says about a game, fetched when a list is shown. */
export type GameCheck =
  | { state: "loading" }
  | { state: "gone" }
  | { state: "unknown" }
  | { state: "found"; summary: MatchSummary };

function load(): MyGame[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (g): g is MyGame =>
        typeof g === "object" &&
        g !== null &&
        typeof g.code === "string" &&
        (g.seat === "red" || g.seat === "blue") &&
        typeof g.openedAt === "number" &&
        typeof g.seenMove === "number",
    );
  } catch {
    return [];
  }
}

class MyGames {
  /** Most recently opened first. */
  list = $state<MyGame[]>(typeof localStorage === "undefined" ? [] : load());
  /** The latest server answer for each room code. */
  checks = $state<Record<string, GameCheck>>({});

  /** Called when the server seats this browser in a room. */
  remember(code: string, seat: Seat, moveNumber: number): void {
    const others = this.list.filter((g) => g.code !== code);
    this.list = [{ code, seat, openedAt: Date.now(), seenMove: moveNumber }, ...others].slice(0, LIMIT);
    this.save();
  }

  /** Called as moves arrive in the open game, so the list doesn't call them new. */
  seen(code: string, moveNumber: number): void {
    const game = this.list.find((g) => g.code === code);
    if (!game || game.seenMove === moveNumber) return;
    game.seenMove = moveNumber;
    this.save();
  }

  /** Takes a game off the list. The seat token stays, so the room code still gets the seat back. */
  forget(code: string): void {
    this.list = this.list.filter((g) => g.code !== code);
    delete this.checks[code];
    this.save();
  }

  /** Asks the server how each game stands. Games the server no longer has are dropped. */
  async refresh(): Promise<void> {
    await Promise.all(
      this.list.map(async ({ code }) => {
        if (!this.checks[code]) this.checks[code] = { state: "loading" };
        try {
          const summary = await getMatch(code);
          if (summary) {
            this.checks[code] = { state: "found", summary };
          } else {
            // Expired or deleted: nothing to go back to.
            this.forget(code);
          }
        } catch {
          this.checks[code] = { state: "unknown" };
        }
      }),
    );
  }

  private save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify($state.snapshot(this.list)));
    } catch {
      // Storage full or blocked: the list just won't survive a reload.
    }
  }
}

export const myGames = new MyGames();

/** How a game stands for this player, as a key under "myGames." in the words. */
export type Standing =
  | "yourTurn"
  | "theirTurn"
  | "waiting"
  | "setup"
  | "won"
  | "lost"
  | "drawn"
  | "checking"
  | "unknown";

export function standing(game: MyGame, check: GameCheck | undefined): Standing {
  if (!check || check.state === "loading") return "checking";
  if (check.state !== "found") return "unknown";
  const { summary } = check;
  if (summary.phase === "waiting") return "waiting";
  return statusStanding(summary.status, game.seat);
}

function statusStanding(status: MatchStatus, seat: Seat): Standing {
  switch (status.kind) {
    case "setup":
      return status.waitingFor.includes(seat) ? "yourTurn" : "setup";
    case "playing":
      return status.toMove === seat ? "yourTurn" : "theirTurn";
    case "finished":
      return status.winner === null ? "drawn" : status.winner === seat ? "won" : "lost";
  }
}

/** True when the other player has moved since this browser last had the game open. */
export function hasNews(game: MyGame, check: GameCheck | undefined): boolean {
  return check?.state === "found" && check.summary.moveNumber > game.seenMove;
}

/** The other player's name in a game, if they have one. */
export function opponentName(game: MyGame, check: GameCheck | undefined): string | null {
  if (check?.state !== "found") return null;
  return check.summary.players[game.seat === "red" ? "blue" : "red"].name;
}
