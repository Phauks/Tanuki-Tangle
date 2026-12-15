import type { CardDefinition } from "../types";

/**
 * Forgotten Moves, a 14-card fan expansion (the upload named "rulebook.pdf").
 * Some squares only count when the target is empty ("move-only") or holds an
 * opponent's piece ("capture-only"). Dual cards (Koala, Koi) move the Master and
 * the Students differently; when one moves the Wind Spirit, it uses the Student
 * squares. Whale and Owl are Wind Spirit cards and need the Wind Spirit module.
 *
 * The cards are printed upright for a landscape card with the name on the left.
 * The rulebook's Wolf example (move left, capture right) fixes that reading, and
 * Peacock and Pheasant then match the OniKage cards of the same name.
 * Offsets are [right, forward].
 */
const any = (x: number, y: number) => ({ offset: [x, y] as [number, number] });
const moveOnly = (x: number, y: number) => ({
  offset: [x, y] as [number, number],
  when: "move-only" as const,
});
const captureOnly = (x: number, y: number) => ({
  offset: [x, y] as [number, number],
  when: "capture-only" as const,
});
const student = <T extends object>(m: T) => ({ ...m, piece: "student" as const });
const master = <T extends object>(m: T) => ({ ...m, piece: "master" as const });

export const FORGOTTEN_MOVES_CARDS: CardDefinition[] = [
  {
    id: "forgotten-moves/stork",
    name: "Stork",
    set: "forgotten-moves",
    topology: "square",
    moves: [any(-1, 1), any(3, 0), any(0, -1)],
  },
  {
    id: "forgotten-moves/flamingo",
    name: "Flamingo",
    set: "forgotten-moves",
    topology: "square",
    moves: [any(1, 1), any(-3, 0), any(0, -1)],
  },
  {
    id: "forgotten-moves/peacock",
    name: "Peacock",
    set: "forgotten-moves",
    topology: "square",
    moves: [any(-2, 1), any(-2, 0), any(-1, -1)],
  },
  {
    id: "forgotten-moves/pheasant",
    name: "Pheasant",
    set: "forgotten-moves",
    topology: "square",
    moves: [any(2, 1), any(2, 0), any(1, -1)],
  },
  {
    id: "forgotten-moves/wolf",
    name: "Wolf",
    set: "forgotten-moves",
    topology: "square",
    moves: [
      moveOnly(-1, 1),
      captureOnly(1, 1),
      moveOnly(-1, 0),
      captureOnly(1, 0),
      moveOnly(-1, -1),
      captureOnly(1, -1),
    ],
  },
  {
    id: "forgotten-moves/deer",
    name: "Deer",
    set: "forgotten-moves",
    topology: "square",
    moves: [
      captureOnly(-1, 1),
      moveOnly(1, 1),
      captureOnly(-1, 0),
      moveOnly(1, 0),
      captureOnly(-1, -1),
      moveOnly(1, -1),
    ],
  },
  {
    id: "forgotten-moves/crocodile",
    name: "Crocodile",
    set: "forgotten-moves",
    topology: "square",
    moves: [any(0, 1), captureOnly(1, 1), moveOnly(-1, 0), any(0, -1)],
  },
  {
    id: "forgotten-moves/shark",
    name: "Shark",
    set: "forgotten-moves",
    topology: "square",
    moves: [captureOnly(-1, 1), any(0, 1), moveOnly(1, 0), any(0, -1)],
  },
  {
    id: "forgotten-moves/puma",
    name: "Puma",
    set: "forgotten-moves",
    topology: "square",
    moves: [captureOnly(0, 2), moveOnly(0, 1), moveOnly(-1, 0), moveOnly(1, 0), moveOnly(0, -1)],
  },
  {
    id: "forgotten-moves/cat",
    name: "Cat",
    set: "forgotten-moves",
    topology: "square",
    moves: [moveOnly(-2, 1), any(0, 1), moveOnly(2, 1), captureOnly(-2, 0), captureOnly(2, 0)],
  },
  {
    id: "forgotten-moves/koala",
    name: "Koala",
    set: "forgotten-moves",
    topology: "square",
    moves: [
      master(any(-1, 1)),
      master(any(1, 1)),
      student(moveOnly(-2, -1)),
      student(any(-1, -1)),
      student(any(1, -1)),
      student(moveOnly(2, -1)),
    ],
  },
  {
    id: "forgotten-moves/koi",
    name: "Koi",
    set: "forgotten-moves",
    topology: "square",
    moves: [
      student(captureOnly(-1, 1)),
      student(moveOnly(0, 1)),
      student(captureOnly(1, 1)),
      master(moveOnly(-1, 1)),
      master(captureOnly(0, 1)),
      master(moveOnly(1, 1)),
    ],
  },
  {
    id: "forgotten-moves/whale",
    name: "Whale",
    set: "forgotten-moves",
    topology: "square",
    moves: [moveOnly(0, 1), any(-2, 0), any(2, 0)],
    spiritMoves: [any(-1, 1), any(1, 1), any(-1, -1), any(1, -1)],
    requires: ["wind-spirit"],
  },
  {
    id: "forgotten-moves/owl",
    name: "Owl",
    set: "forgotten-moves",
    topology: "square",
    moves: [any(0, 1), captureOnly(-1, 0), captureOnly(1, 0)],
    spiritMoves: [any(-2, 1), any(2, 1), any(-1, 0), any(1, 0)],
    requires: ["wind-spirit"],
  },
];
