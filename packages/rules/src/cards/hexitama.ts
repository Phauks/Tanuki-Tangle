import type { CardDefinition } from "../types";

/**
 * The 25 Hexitama hex move cards. Offsets are axial [q, r] on flat-topped hexes,
 * where [0, -1] is straight forward, [1, -1] forward right and [-1, 0] forward left.
 * Read from the card sheet in Hexitama.pdf by sampling each card's shaded hexes.
 */
export const HEXITAMA_CARDS: CardDefinition[] = [
  { id: "hexitama/rhino", name: "Rhino", set: "hexitama", topology: "hex", moves: [{ offset: [-1, 0] }, { offset: [0, -1] }, { offset: [1, -1] }] },
  { id: "hexitama/monkey", name: "Monkey", set: "hexitama", topology: "hex", moves: [{ offset: [0, 1] }, { offset: [-1, 0] }, { offset: [1, -1] }] },
  { id: "hexitama/horse", name: "Horse", set: "hexitama", topology: "hex", moves: [{ offset: [0, 1] }, { offset: [1, 0] }, { offset: [1, -1] }] },
  { id: "hexitama/eagle", name: "Eagle", set: "hexitama", topology: "hex", moves: [{ offset: [0, 1] }, { offset: [-2, 0] }, { offset: [-1, 0] }, { offset: [1, -1] }, { offset: [2, -2] }] },
  { id: "hexitama/boar", name: "Boar", set: "hexitama", topology: "hex", moves: [{ offset: [0, 1] }, { offset: [0, -1] }] },
  { id: "hexitama/snake", name: "Snake", set: "hexitama", topology: "hex", moves: [{ offset: [-2, 1] }, { offset: [-1, 0] }, { offset: [1, 0] }] },
  { id: "hexitama/rabbit", name: "Rabbit", set: "hexitama", topology: "hex", moves: [{ offset: [-1, 1] }, { offset: [1, 0] }, { offset: [0, -1] }] },
  { id: "hexitama/ox", name: "Ox", set: "hexitama", topology: "hex", moves: [{ offset: [-1, 1] }, { offset: [0, 1] }, { offset: [-1, 0] }] },
  { id: "hexitama/dragon", name: "Dragon", set: "hexitama", topology: "hex", moves: [{ offset: [-1, 1] }, { offset: [1, 0] }, { offset: [-1, -1] }, { offset: [1, -2] }] },
  { id: "hexitama/bull", name: "Bull", set: "hexitama", topology: "hex", moves: [{ offset: [-1, 1] }, { offset: [-1, 0] }, { offset: [1, 0] }, { offset: [1, -1] }] },
  { id: "hexitama/raven", name: "Raven", set: "hexitama", topology: "hex", moves: [{ offset: [-2, 1] }, { offset: [-1, 0] }, { offset: [1, -1] }, { offset: [2, -1] }] },
  { id: "hexitama/cobra", name: "Cobra", set: "hexitama", topology: "hex", moves: [{ offset: [-1, 1] }, { offset: [-2, 0] }, { offset: [1, 0] }, { offset: [2, -2] }] },
  { id: "hexitama/panther", name: "Panther", set: "hexitama", topology: "hex", moves: [{ offset: [-1, 1] }, { offset: [1, 0] }, { offset: [0, -2] }] },
  { id: "hexitama/mouse", name: "Mouse", set: "hexitama", topology: "hex", moves: [{ offset: [-2, 1] }, { offset: [0, -1] }, { offset: [2, -1] }] },
  { id: "hexitama/cheetah", name: "Cheetah", set: "hexitama", topology: "hex", moves: [{ offset: [0, -1] }, { offset: [0, -2] }] },
  { id: "hexitama/frog", name: "Frog", set: "hexitama", topology: "hex", moves: [{ offset: [-1, 1] }, { offset: [1, -1] }, { offset: [2, -1] }] },
  { id: "hexitama/tortoise", name: "Tortoise", set: "hexitama", topology: "hex", moves: [{ offset: [-2, 2] }, { offset: [0, 1] }, { offset: [2, 0] }, { offset: [0, -1] }] },
  { id: "hexitama/goose", name: "Goose", set: "hexitama", topology: "hex", moves: [{ offset: [-1, 0] }, { offset: [1, 0] }, { offset: [0, -1] }] },
  { id: "hexitama/deer", name: "Deer", set: "hexitama", topology: "hex", moves: [{ offset: [-1, 1] }, { offset: [0, 1] }, { offset: [1, -1] }] },
  { id: "hexitama/dog", name: "Dog", set: "hexitama", topology: "hex", moves: [{ offset: [1, 0] }, { offset: [0, -1] }, { offset: [1, -1] }] },
  { id: "hexitama/hydra", name: "Hydra", set: "hexitama", topology: "hex", moves: [{ offset: [0, 1] }, { offset: [-2, 0] }, { offset: [0, -1] }, { offset: [2, -2] }] },
  { id: "hexitama/turtle", name: "Turtle", set: "hexitama", topology: "hex", moves: [{ offset: [-1, 1] }, { offset: [0, 1] }, { offset: [1, 0] }, { offset: [0, -1] }] },
  { id: "hexitama/rooster", name: "Rooster", set: "hexitama", topology: "hex", moves: [{ offset: [-1, 1] }, { offset: [0, -1] }, { offset: [1, -1] }] },
  { id: "hexitama/antelope", name: "Antelope", set: "hexitama", topology: "hex", moves: [{ offset: [0, 1] }, { offset: [-1, 0] }, { offset: [1, 0] }] },
  { id: "hexitama/fox", name: "Fox", set: "hexitama", topology: "hex", moves: [{ offset: [-1, 1] }, { offset: [-1, 0] }, { offset: [0, -1] }] },
];
