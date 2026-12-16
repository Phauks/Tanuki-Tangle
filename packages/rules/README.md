# Rules engine (`@game/rules`)

One pure function runs the game, in the browser and on the match server alike.
The state is plain JSON, so it can be stored, sent over a socket and replayed.

```ts
import {
  applyAction,
  createInitialState,
  defaultMatchConfig,
  getStatus,
  legalActions,
  viewFor,
} from "@game/rules";

const state = createInitialState(defaultMatchConfig, seed); // the coin flip for the first player comes from the seed
const result = applyAction(state, "red", { type: "move", card: "base/tiger", from: "2,0", to: "2,2" });
if (result.ok) {
  result.events; // what happened, in order, for animation
  viewFor(result.state, "blue"); // what Blue may see: no deck order, no hidden Ninja
  getStatus(result.state); // { kind: "playing", toMove: "blue" }
}
```

- `createInitialState(config, seed)` throws on an invalid configuration. `validateConfig` lists problems without throwing.
- `applyAction(state, seat, action)` never throws on bad input: it returns `{ ok: false, reason }`. It refuses a move from the wrong seat.
- `legalActions(state, seat)` lists what a seat can do now (resigning is always allowed). It works on a view too.
- `takeChoices(state, seat)` lists the cards a seat may take after playing (more than one only with Knowledge).
- `getStatus(state)` is `setup` (waiting on secret or draft choices), `playing` or `finished`.
- `chooseBotAction(state, seat, roll)` is a simple computer opponent.

## How it is built

- **Boards are cell graphs.** A board is a list of cells with coordinates, each side's start cells and temple, and a center cell. Square boards read card offsets as `[right, forward]`; hex boards as axial `[q, r]` with forward `[0, -1]`. Blue sits opposite, so its offsets turn half a circle. Presets: `classic` (5 by 5) and `hexitama` (29 hexes in columns of 5, 6, 7, 6, 5). `rectangleBoard(width, height)` makes other sizes, and any `BoardDefinition` can be passed inline for odd shapes.
- **Two to four players.** Seats are `red`, `blue`, `green` and `gold`. A board lists the seats it has in turn order (clockwise; Red and Blue when it lists none) and which way each faces (`facing`, in quarter turns on square boards or sixth turns on hex boards); every seat reads its cards turned that way. Presets `four-sided` (7 by 7 without corners, one side each, Red, Green, Blue, Gold) and `three-sided-hex` (a hexagon of 37 hexes, Red, Green, Blue a third of a turn apart). `MatchConfig.seats` picks fewer seats, `teams` makes partners (they never capture each other and win together), and `ending` picks how a game of three or more ends: `last-standing` (default: a player whose Master is captured, or whose temple is reached, is out, its pieces and cards leave the game, the last side left wins) or `first-win` (the first such capture or temple wins). The deal is two cards each plus one waiting card, the used card passes to the next player as it does with two, and the first player is rolled among all seats. Two player games play exactly as before. Read seats with `seatsOf`, `activeSeats`, `nextSeat`, `opponentsOf`, `handOf` and `winnersOf`. Online play and the screen still handle two players; the computer opponent plays three and four player games with the simple player only.
- **Cards are data.** Each card square can be limited to empty targets or captures, and to the Master or Students. Wind Spirit cards add a second grid for the Spirit; OniKage cards add a shuriken square.
- **Variants are rule modules** with hooks for setup, extra moves, captures, the card exchange and hiding secrets (`src/modules`).

| Module        | What it does                                                                                                                                                      |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `knowledge`   | Lose a Student, draw a face-up reserve card; later take a reserve card instead of the waiting card.                                                               |
| `onikage`     | Each player secretly picks a Student as a Ninja; it alone may use a card's shuriken square, once, revealing itself. OniKage cards only.                           |
| `draft`       | Five cards face up; the second player picks first, alternating; the last card waits beside the board.                                                             |
| `wind-spirit` | A neutral Spirit in the center. Either player may move it instead of a piece. It never lands on a Master, swaps with Students, blocks squares and cannot capture. |

## Card sets and where the data came from

| Set                 | Cards | Source                                                                          |
| ------------------- | ----- | ------------------------------------------------------------------------------- |
| Base game           | 16    | Onitama rulebook (Arcane Wonders, 2015); grids read from the OniKage card sheet |
| Sensei's Path       | 16    | OniKage card sheet, checked against the card-similarity chart by chripan        |
| Promo (Goat, Sheep) | 2     | Card-similarity chart by chripan                                                |
| Hexitama            | 25    | Hexitama.pdf card sheet, read by sampling each shaded hex                       |
| Forgotten Moves     | 14    | Forgotten Moves rulebook (fan expansion)                                        |
| OniKage             | 48    | OniKage_Variant_-_1.1.pdf (HmmNess), read by sampling each colored square       |

Notes on reading the cards:

- OniKage and Forgotten Moves print their grids on a portrait page, but the card is played landscape with the name on the left. The Forgotten Moves rulebook's Wolf example (move left, capture right) fixes that reading, and with it Peacock and Pheasant match their OniKage twins and every OniKage card matches its base-game twin. Tests check those matches.
- The red and blue squares on printed cards only pick the first player. This game flips a coin instead, so they are dropped.
- The eight official Way of the Wind cards are not included, because no source we have shows their grids. Whale and Owl from Forgotten Moves are the only Wind Spirit cards so far.
- Light and Shadow's hidden Ninja movement is not built yet.

## Tests

`npm test -w packages/rules` runs rule tests for every module and plays random full games of each variant, checking that pieces never overlap, cards are never lost, states stay plain JSON and player views offer the same moves as the full state.
