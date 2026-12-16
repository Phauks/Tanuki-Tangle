/**
 * Words for going back to an earlier move, picked in the history: straight
 * away against the computer, and with the other player's say-so otherwise.
 */
export default {
  undo: {
    rewind: "Go back to this move",
    waiting: "Asked {name} to let you go back…",
    question: {
      one: "{name} asks to take back the last move.",
      other: "{name} asks to take back the last {count} moves.",
    },
    localQuestion: {
      one: "Take back the last move? Both players need to agree.",
      other: "Take back the last {count} moves? Both players need to agree.",
    },
    allow: "Allow",
    refuse: "Keep the moves",
    allowed: "{name} agreed, so the game went back.",
    refused: "{name} said no, so the game stays as it is.",
    youAllowed: "You let {name} go back.",
    tookBack: { one: "{seat} took back a move.", other: "{seat} took back {count} moves." },
    wentBack: "Went back.",
  },
};
