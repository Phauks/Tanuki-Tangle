import type { CellId, GameEvent, PieceId, Seat, WinReason } from "@game/rules";

/**
 * A beat is one thing the scene acts out, in order. The rules engine reports
 * what happened as events; this file turns them into a short script for the
 * animation, the way a storyboard turns a script into shots.
 *
 * It is pure on purpose: no drawing, no timing. That keeps the choreography
 * testable and means the same script can drive any renderer (the current
 * hand-drawn puppets, Spine or Rive rigs later, or a replay at double speed).
 */
export type Beat =
  | { kind: "coin-flip"; winner: Seat }
  /** A piece hops to a cell. If it lands on someone, that piece is caught on landing. */
  | { kind: "hop"; piece: PieceId; from: CellId; to: CellId; catches: PieceId | null }
  /** The Wind Spirit and a Student trade places. */
  | { kind: "swap"; spirit: PieceId; student: PieceId; spiritTo: CellId; studentTo: CellId }
  /** A piece is caught without a hop to act it out (a rule module removed it). */
  | { kind: "caught"; piece: PieceId; at: CellId }
  | { kind: "reveal"; seat: Seat; piece: PieceId }
  | { kind: "pass"; seat: Seat }
  | { kind: "victory"; winner: Seat | null; reason: WinReason };

export function planBeats(events: readonly GameEvent[]): Beat[] {
  const beats: Beat[] = [];
  const caughtByHop = new Set<PieceId>();

  events.forEach((event, index) => {
    switch (event.type) {
      case "coin-flip":
        beats.push({ kind: "coin-flip", winner: event.winner });
        break;
      case "piece-moved": {
        // The engine reports the move first and the capture right after it.
        const next = events[index + 1];
        const catches = next?.type === "piece-captured" && next.at === event.to ? next.piece : null;
        if (catches) caughtByHop.add(catches);
        beats.push({ kind: "hop", piece: event.piece, from: event.from, to: event.to, catches });
        break;
      }
      case "piece-captured":
        if (!caughtByHop.has(event.piece)) beats.push({ kind: "caught", piece: event.piece, at: event.at });
        break;
      case "spirit-swapped":
        beats.push({
          kind: "swap",
          spirit: event.spirit,
          student: event.student,
          spiritTo: event.spiritTo,
          studentTo: event.studentTo,
        });
        break;
      case "ninja-revealed":
        beats.push({ kind: "reveal", seat: event.seat, piece: event.piece });
        break;
      case "passed":
        beats.push({ kind: "pass", seat: event.seat });
        break;
      case "game-over":
        beats.push({ kind: "victory", winner: event.winner, reason: event.reason });
        break;
      // Card events are acted out by the cards themselves, outside the scene.
      default:
        break;
    }
  });
  return beats;
}

/** Seconds each beat takes at normal speed. Used to speed up when beats pile up. */
export const BEAT_SECONDS: Record<Beat["kind"], number> = {
  "coin-flip": 1.6,
  hop: 0.75,
  swap: 0.8,
  caught: 0.6,
  reveal: 0.9,
  pass: 0.6,
  victory: 2.2,
};

/** How much faster to play when the scene has fallen behind the game. */
export function catchUpSpeed(secondsBehind: number): number {
  if (secondsBehind <= 1.2) return 1;
  return Math.min(4, secondsBehind / 1.2);
}
