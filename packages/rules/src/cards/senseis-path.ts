import type { CardDefinition } from "../types";

/**
 * The 16 cards of the Sensei's Path expansion, plus the two promo cards (Goat and Sheep).
 * Transcribed from the OniKage variant sheet and the card-similarity chart by chripan.
 */
export const SENSEIS_PATH_CARDS: CardDefinition[] = [
  {
    id: "senseis-path/fox",
    name: "Fox",
    set: "senseis-path",
    topology: "square",
    moves: [{ offset: [1, 1] }, { offset: [1, 0] }, { offset: [1, -1] }],
  },
  {
    id: "senseis-path/dog",
    name: "Dog",
    set: "senseis-path",
    topology: "square",
    moves: [{ offset: [-1, 1] }, { offset: [-1, 0] }, { offset: [-1, -1] }],
  },
  {
    id: "senseis-path/giraffe",
    name: "Giraffe",
    set: "senseis-path",
    topology: "square",
    moves: [{ offset: [-2, 1] }, { offset: [2, 1] }, { offset: [0, -1] }],
  },
  {
    id: "senseis-path/panda",
    name: "Panda",
    set: "senseis-path",
    topology: "square",
    moves: [{ offset: [0, 1] }, { offset: [1, 1] }, { offset: [-1, -1] }],
  },
  {
    id: "senseis-path/bear",
    name: "Bear",
    set: "senseis-path",
    topology: "square",
    moves: [{ offset: [-1, 1] }, { offset: [0, 1] }, { offset: [1, -1] }],
  },
  {
    id: "senseis-path/kirin",
    name: "Kirin",
    set: "senseis-path",
    topology: "square",
    moves: [{ offset: [-1, 2] }, { offset: [1, 2] }, { offset: [0, -2] }],
  },
  {
    id: "senseis-path/sea-snake",
    name: "Sea Snake",
    set: "senseis-path",
    topology: "square",
    moves: [{ offset: [0, 1] }, { offset: [2, 0] }, { offset: [-1, -1] }],
  },
  {
    id: "senseis-path/viper",
    name: "Viper",
    set: "senseis-path",
    topology: "square",
    moves: [{ offset: [0, 1] }, { offset: [-2, 0] }, { offset: [1, -1] }],
  },
  {
    id: "senseis-path/phoenix",
    name: "Phoenix",
    set: "senseis-path",
    topology: "square",
    moves: [{ offset: [-1, 1] }, { offset: [1, 1] }, { offset: [-2, 0] }, { offset: [2, 0] }],
  },
  {
    id: "senseis-path/mouse",
    name: "Mouse",
    set: "senseis-path",
    topology: "square",
    moves: [{ offset: [0, 1] }, { offset: [1, 0] }, { offset: [-1, -1] }],
  },
  {
    id: "senseis-path/rat",
    name: "Rat",
    set: "senseis-path",
    topology: "square",
    moves: [{ offset: [0, 1] }, { offset: [-1, 0] }, { offset: [1, -1] }],
  },
  {
    id: "senseis-path/turtle",
    name: "Turtle",
    set: "senseis-path",
    topology: "square",
    moves: [{ offset: [-2, 0] }, { offset: [2, 0] }, { offset: [-1, -1] }, { offset: [1, -1] }],
  },
  {
    id: "senseis-path/tanuki",
    name: "Tanuki",
    set: "senseis-path",
    topology: "square",
    moves: [{ offset: [0, 1] }, { offset: [2, 1] }, { offset: [-1, -1] }],
  },
  {
    id: "senseis-path/iguana",
    name: "Iguana",
    set: "senseis-path",
    topology: "square",
    moves: [{ offset: [-2, 1] }, { offset: [0, 1] }, { offset: [1, -1] }],
  },
  {
    id: "senseis-path/sable",
    name: "Sable",
    set: "senseis-path",
    topology: "square",
    moves: [{ offset: [1, 1] }, { offset: [-2, 0] }, { offset: [-1, -1] }],
  },
  {
    id: "senseis-path/otter",
    name: "Otter",
    set: "senseis-path",
    topology: "square",
    moves: [{ offset: [-1, 1] }, { offset: [2, 0] }, { offset: [1, -1] }],
  },
];

export const PROMO_CARDS: CardDefinition[] = [
  {
    id: "promo/goat",
    name: "Goat",
    set: "promo",
    topology: "square",
    moves: [{ offset: [1, 1] }, { offset: [-1, 0] }, { offset: [0, -1] }],
  },
  {
    id: "promo/sheep",
    name: "Sheep",
    set: "promo",
    topology: "square",
    moves: [{ offset: [-1, 1] }, { offset: [1, 0] }, { offset: [0, -1] }],
  },
];
