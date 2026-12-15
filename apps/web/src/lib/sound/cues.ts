import { legalActions, otherSeat, templesOf } from "@game/rules";
import type { GameEvent, GameState, Seat, Terrain } from "@game/rules";

/**
 * Every sound the game can make. Game events turn into cues here, so the sound
 * follows what happens on the board: a step sounds different on grass, stone,
 * wood, water or sand, and a capture or a reveal has its own sound.
 */
export type SoundCue =
  | `step-${Terrain | "plain"}`
  | "capture"
  | "master-captured"
  | "temple-reached"
  | "spirit-swap"
  | "card-pass"
  | "card-take-reserve"
  | "pass"
  | "coin-flip"
  | "ninja-hidden"
  | "ninja-reveal"
  | "reserve-draw"
  | "draft-pick"
  | "win"
  | "lose"
  | "select";

/** Background music follows how the game is going. */
export type MusicMood = "calm" | "tense" | "finale" | "silent";

/** The cues for one action's events, in order. `viewer` decides win or lose. */
export function cuesForEvents(events: GameEvent[], after: GameState, viewer: Seat | null): SoundCue[] {
  const terrain = new Map(after.board.cells.map((c) => [c.id, c.terrain ?? "plain"] as const));
  const cues: SoundCue[] = [];
  for (const e of events) {
    switch (e.type) {
      case "coin-flip":
        cues.push("coin-flip");
        break;
      case "piece-moved":
        cues.push(`step-${terrain.get(e.to) ?? "plain"}`);
        break;
      case "piece-captured": {
        const piece = after.captured.find((p) => p.id === e.piece);
        cues.push(piece?.role === "master" ? "master-captured" : "capture");
        break;
      }
      case "spirit-swapped":
        cues.push("spirit-swap");
        break;
      case "card-used":
        cues.push("card-pass");
        break;
      case "card-taken":
        if (e.fromReserve) cues.push("card-take-reserve");
        break;
      case "passed":
        cues.push("pass");
        break;
      case "ninja-chosen":
        cues.push("ninja-hidden");
        break;
      case "ninja-revealed":
        cues.push("ninja-reveal");
        break;
      case "reserve-drawn":
      case "card-worn":
        cues.push("reserve-draw");
        break;
      case "draft-picked":
        cues.push("draft-pick");
        break;
      case "game-over":
        if (e.reason === "reached-temple") cues.push("temple-reached");
        cues.push(viewer && e.winner && e.winner !== viewer ? "lose" : "win");
        break;
      default:
        break;
    }
  }
  return cues;
}

/**
 * Tense when the player to move could capture a Master or walk into a temple
 * right now; finale once the game ends; calm otherwise.
 */
export function moodFor(state: GameState | null): MusicMood {
  if (!state) return "calm";
  const s = state.status;
  if (s.kind === "finished") return "finale";
  if (s.kind !== "playing") return "calm";
  const threatens = (seat: Seat) =>
    legalActions(state, seat).some((a) => {
      if (a.type !== "move") return false;
      const target = state.pieces.find((p) => p.cell === a.to);
      const mover = state.pieces.find((p) => p.cell === a.from);
      return (
        (target?.role === "master" && target.owner !== seat) ||
        (mover?.role === "master" && templesOf(state.board, otherSeat(seat)).includes(a.to))
      );
    });
  return threatens(s.toMove) ? "tense" : "calm";
}
