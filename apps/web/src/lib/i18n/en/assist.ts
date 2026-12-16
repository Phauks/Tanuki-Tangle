/** Words for Assist: marks on the board for moves that win now, or let the other side win next turn. */
export default {
  assist: {
    heading: "Assist",
    toggle: "Warn about moves that end the game",
    hint: "Marks squares where a move wins at once (star), or lets the other side win on their next move (warning sign).",
    pieceWins: "This piece can win now",
    wins: {
      "captured-master": "Wins now by taking {seat}'s Master",
      "reached-temple": "Wins now by reaching {seat}'s temple",
      "held-hill": "Wins now by holding the hill",
      any: "Wins now",
    },
    loses: {
      "captured-master": "{seat} could take your Master next turn",
      "reached-temple": "{seat}'s Master could reach your temple next turn",
      "held-hill": "{seat} could win by holding the hill next turn",
      any: "{seat} could win next turn",
    },
  },
};
