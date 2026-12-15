import type { CardDefinition } from "../types";

/**
 * The 16 move cards of the base game. Offsets are [right, forward] from the
 * moving piece, as printed on the card (Onitama rulebook, Arcane Wonders 2015).
 * Transcribed from the card images in the OniKage variant sheet and checked
 * against the card-similarity chart by chripan.
 */
export const BASE_CARDS: CardDefinition[] = [
  {
    id: "base/tiger",
    name: "Tiger",
    set: "base",
    topology: "square",
    moves: [{ offset: [0, 2] }, { offset: [0, -1] }],
  },
  {
    id: "base/dragon",
    name: "Dragon",
    set: "base",
    topology: "square",
    moves: [{ offset: [-2, 1] }, { offset: [2, 1] }, { offset: [-1, -1] }, { offset: [1, -1] }],
  },
  {
    id: "base/frog",
    name: "Frog",
    set: "base",
    topology: "square",
    moves: [{ offset: [-1, 1] }, { offset: [-2, 0] }, { offset: [1, -1] }],
  },
  {
    id: "base/rabbit",
    name: "Rabbit",
    set: "base",
    topology: "square",
    moves: [{ offset: [1, 1] }, { offset: [2, 0] }, { offset: [-1, -1] }],
  },
  {
    id: "base/crab",
    name: "Crab",
    set: "base",
    topology: "square",
    moves: [{ offset: [0, 1] }, { offset: [-2, 0] }, { offset: [2, 0] }],
  },
  {
    id: "base/elephant",
    name: "Elephant",
    set: "base",
    topology: "square",
    moves: [{ offset: [-1, 1] }, { offset: [1, 1] }, { offset: [-1, 0] }, { offset: [1, 0] }],
  },
  {
    id: "base/goose",
    name: "Goose",
    set: "base",
    topology: "square",
    moves: [{ offset: [-1, 1] }, { offset: [-1, 0] }, { offset: [1, 0] }, { offset: [1, -1] }],
  },
  {
    id: "base/rooster",
    name: "Rooster",
    set: "base",
    topology: "square",
    moves: [{ offset: [1, 1] }, { offset: [-1, 0] }, { offset: [1, 0] }, { offset: [-1, -1] }],
  },
  {
    id: "base/monkey",
    name: "Monkey",
    set: "base",
    topology: "square",
    moves: [{ offset: [-1, 1] }, { offset: [1, 1] }, { offset: [-1, -1] }, { offset: [1, -1] }],
  },
  {
    id: "base/mantis",
    name: "Mantis",
    set: "base",
    topology: "square",
    moves: [{ offset: [-1, 1] }, { offset: [1, 1] }, { offset: [0, -1] }],
  },
  {
    id: "base/horse",
    name: "Horse",
    set: "base",
    topology: "square",
    moves: [{ offset: [0, 1] }, { offset: [-1, 0] }, { offset: [0, -1] }],
  },
  {
    id: "base/ox",
    name: "Ox",
    set: "base",
    topology: "square",
    moves: [{ offset: [0, 1] }, { offset: [1, 0] }, { offset: [0, -1] }],
  },
  {
    id: "base/crane",
    name: "Crane",
    set: "base",
    topology: "square",
    moves: [{ offset: [0, 1] }, { offset: [-1, -1] }, { offset: [1, -1] }],
  },
  {
    id: "base/boar",
    name: "Boar",
    set: "base",
    topology: "square",
    moves: [{ offset: [0, 1] }, { offset: [-1, 0] }, { offset: [1, 0] }],
  },
  {
    id: "base/eel",
    name: "Eel",
    set: "base",
    topology: "square",
    moves: [{ offset: [-1, 1] }, { offset: [1, 0] }, { offset: [-1, -1] }],
  },
  {
    id: "base/cobra",
    name: "Cobra",
    set: "base",
    topology: "square",
    moves: [{ offset: [1, 1] }, { offset: [-1, 0] }, { offset: [1, -1] }],
  },
];
