# Computer opponent (`@game/opponent`)

A computer player for every board, card set and rule module the rules engine supports.
Plain synchronous TypeScript with a time limit: the browser runs it in a Web Worker
(`apps/web/src/lib/opponent`), and the match server could run it in a Durable Object.

```ts
import { chooseAction } from "@game/opponent";
import { viewFor } from "@game/rules";

const { action } = chooseAction(viewFor(state, "blue"), "blue", { level: "hard" });
```

Give it the seat's own view, never the full state, so it sees no more than a person in that seat.

## Levels

| Level    | Looks ahead                   | Picks                                               |
| -------- | ----------------------------- | --------------------------------------------------- |
| beginner | 1 move                        | loosely among good moves; a quarter of moves random |
| easy     | 2 moves                       | loosely; 8 in 100 moves random                      |
| medium   | 4 moves, at most 0.6 seconds  | nearly always the best it found                     |
| hard     | as deep as 1.5 seconds allows | the best                                            |
| expert   | as deep as 4 seconds allows   | the best                                            |

In the development container, from the opening position the search finishes about 6 moves deep at hard
and 6 to 7 at expert, around 50,000 positions a second (measured with the tests' setup).

## How it works

- **Search**: negamax alpha-beta with iterative deepening, a transposition table,
  killer moves and the history heuristic ([Alpha-Beta](https://www.chessprogramming.org/Alpha-Beta),
  [Iterative Deepening](https://www.chessprogramming.org/Iterative_Deepening)). Positions that repeat
  along a line count as even, so it does not chase circles.
- **Rules**: every move is generated and played by the real engine (`legalActions`, `applyAction`),
  so hex boards, custom maps, custom cards, Knowledge, the Draft, the Wind Spirit and the
  Terrain rules are searched with exactly the rules the game uses, and so will any rule module added later.
- **Evaluation** (`src/evaluate.ts`): Students left, the Master's walking distance to the other
  temple, Student advance, mobility from the cards in hand, danger to the Master, Knowledge reserve
  cards and a still hidden Ninja. Distances come from the board's cell graph, walking around cells a rule module blocks (stone and
  water under the Terrain rules), so odd shapes work. Mobility counts only moves the modules allow.
  At the search's last step it also checks whether the side to move can win at once.
- **Hidden information**: in OniKage the other Ninja is secret. The opponent guesses a few
  Students, searches each guess and lets them vote ([perfect-information Monte Carlo sampling,
  Long and others 2010](https://ojs.aaai.org/index.php/AAAI/article/view/7562);
  [ensemble determinization, Cowling and others 2012](https://eprints.whiterose.ac.uk/75050/)).
  Undealt cards stay unknown: in a view the deck is empty, so a Knowledge capture draws nothing
  during the search.
- **Setup**: the Ninja is chosen at random (so it cannot be guessed); draft picks take the card
  with the most and most forward squares.

## Why alpha-beta and not Monte Carlo tree search or a trained network

- Onitama is a two-player game with no dice and, in the base game, no hidden cards, the kind of game
  alpha-beta handles best. A comparable Onitama program uses alpha-beta with difficulty levels
  ([TrippW/onitama](https://github.com/TrippW/onitama)).
- Monte Carlo tree search does play Onitama well (Arntzenius, Leiden 2021,
  [thesis](https://theses.liacs.nl/pdf/2020-2021-ArntzeniusR.pdf): over 90% wins against flat
  Monte Carlo at 100,000 playouts), but needs many random playouts per move; games average about
  36 turns there, which makes each playout slow in a browser.
- An AlphaZero-style network ([Silver and others 2017](https://arxiv.org/abs/1712.01815);
  [an Onitama write-up](https://medium.com/analytics-vidhya/part-1-alphazero-implementation-for-the-game-onitama-370afb1259e6))
  would have to be retrained for every board shape, card set and rule module, while the search here
  works on any of them at once. A network could later replace `evaluate` for the classic board.
- The classic 5 by 5 game has not been solved; exact solving has reached only boards up to
  3 by 4 (Elderbroek, Leiden 2025, [thesis](https://studenttheses.universiteitleiden.nl/access/item%3A4262355/view)).

## Tests

`npm test -w packages/opponent`: it takes a win on the spot, gets its Master out of danger, plays
out a forced win, plays legal games of every variant from a player's view, beats the beginner level
at hard, keeps to its thinking time, and repeats its choice for a given seed.
