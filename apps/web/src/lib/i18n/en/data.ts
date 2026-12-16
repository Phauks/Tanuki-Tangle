/** Names for game data: rule modules, card kinds, card sets and terrain. */
export default {
  rules: {
    "wind-spirit": {
      name: "Wind Spirit",
      description:
        "A neutral spirit both players can move. It blocks squares and swaps places with Students.",
    },
    knowledge: {
      name: "Knowledge",
      description:
        "Lose a Student, draw a reserve card. Later you may take a reserve card instead of the waiting card.",
    },
    onikage: {
      name: "OniKage",
      description:
        "Each player hides a Ninja among their Students. It alone may use a card's shuriken square, once.",
    },
    draft: {
      name: "Draft",
      description: "Five cards are laid out and the players take turns picking their hands.",
    },
    hill: {
      name: "Hold the hill",
      description:
        "End several of your turns in a row with a piece on a hill to win. Maps can mark hills; otherwise the center is the hill.",
    },
    wear: {
      name: "Worn-out cards",
      description:
        "A card played a set number of times wears out and leaves the game. A new card from the draw pile replaces it.",
    },
    terrain: {
      name: "Terrain rules",
      description:
        "Terrain changes play: stone blocks everything, water blocks pieces but not the Wind Spirit, a piece on sand moves only one step, a piece in wood can only be captured by a Master, a piece that moves into a mire is stuck through its owner's next turn, and a sinkhole caves in for a few turns after a piece leaves it. Off: terrain is only for looks.",
    },
  },
  kinds: {
    plain: {
      name: "Plain moves",
      description: "Every square works for any piece, onto an empty square or a capture.",
    },
    conditional: {
      name: "Empty or capture only",
      description: "Some squares work only onto an empty square, or only to capture.",
    },
    dual: {
      name: "Master and Students differ",
      description: "The Master and the Students move differently.",
    },
    "wind-spirit": {
      name: "Wind Spirit",
      description: "Move your piece, then the Wind Spirit. Needs the Wind Spirit rule.",
    },
    shuriken: {
      name: "Shuriken square",
      description: "One extra square only the hidden Ninja may use, once. Used by the OniKage rule.",
    },
  },
  cardSets: {
    base: { name: "Base game", description: "The 16 cards in the Onitama box." },
    "senseis-path": { name: "Sensei's Path", description: "The official expansion of 16 new move cards." },
    promo: {
      name: "Promo cards",
      description: "The 14 official promo cards, most first given to Dice Tower Kickstarter backers.",
    },
    "way-of-the-wind": {
      name: "Way of the Wind",
      description: "The official Wind Spirit expansion. Only Scorpion is printed in its rulebook so far.",
    },
    "forgotten-moves": {
      name: "Forgotten Moves",
      description:
        "A fan expansion: squares limited to empty targets or captures, dual cards and Wind Spirit cards.",
    },
    onikage: {
      name: "OniKage",
      description: "A fan variant's 48 cards, each with a shuriken square for the hidden Ninja.",
    },
    hexitama: { name: "Hexitama", description: "A fan variant's 25 cards for the hex board." },
    custom: { name: "Your cards", description: "Cards you made in the card maker." },
  },
  terrain: {
    plain: "Plain",
    grass: "Grass",
    stone: "Stone",
    wood: "Wood",
    water: "Water",
    sand: "Sand",
    mire: "Mire",
    sinkhole: "Sinkhole",
  },
  boards: { classic: "Classic", hexitama: "Basic Hex" },
  /** A board's size at its widest, columns by rows. */
  boardSize: "{width} × {height}",
  /** Card names, by card id. Empty in English: the printed names are used. */
  cards: {} as Record<string, string>,
};
