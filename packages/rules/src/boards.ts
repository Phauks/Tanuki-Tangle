import { ALL_SEATS, MAX_PLAYERS, TERRAINS, TWO_PLAYER_SEATS } from "./types";
import type { BoardCell, BoardDefinition, CellId, Seat, StartPosition, Topology } from "./types";

export function cellId(x: number, y: number): CellId {
  return `${x},${y}`;
}

/**
 * A rectangular square-grid board. Red starts on row 0 and Blue on the top row,
 * each with a Master in the middle of the back row and Students filling the rest.
 * Width must be odd so the Master has a middle square.
 */
export function rectangleBoard(
  width: number,
  height: number,
  id = `square-${width}x${height}`,
): BoardDefinition {
  if (width % 2 === 0) throw new Error("Board width must be odd so the Master starts in the middle.");
  const cells: BoardCell[] = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) cells.push({ id: cellId(x, y), x, y });
  const mid = (width - 1) / 2;
  const row = (y: number): StartPosition => ({
    master: cellId(mid, y),
    students: Array.from({ length: width }, (_, x) => x)
      .filter((x) => x !== mid)
      .map((x) => cellId(x, y)),
  });
  return {
    id,
    name: `${width} by ${height} square board`,
    topology: "square",
    cells,
    start: { red: row(0), blue: row(height - 1) },
    temples: { red: cellId(mid, 0), blue: cellId(mid, height - 1) },
    center: cellId(mid, Math.floor((height - 1) / 2)),
  };
}

/**
 * The Hexitama board: flat-topped hexes in five columns of 5, 6, 7, 6 and 5
 * (a hexagon of radius 3 with its two outer columns removed). Axial coordinates,
 * with r growing toward Red's side at the bottom. Each side starts on the end
 * cell of every column, with the Master on the temple at the end of the middle column.
 */
export function hexitamaBoard(): BoardDefinition {
  const radius = 3;
  const cells: BoardCell[] = [];
  const bottom: Record<number, number> = {};
  const top: Record<number, number> = {};
  for (let q = -2; q <= 2; q++) {
    for (let r = -radius; r <= radius; r++) {
      if (Math.abs(q + r) > radius) continue;
      cells.push({ id: cellId(q, r), x: q, y: r });
      bottom[q] = Math.max(bottom[q] ?? -Infinity, r);
      top[q] = Math.min(top[q] ?? Infinity, r);
    }
  }
  const side = (ends: Record<number, number>): StartPosition => ({
    master: cellId(0, ends[0] as number),
    students: [-2, -1, 1, 2].map((q) => cellId(q, ends[q] as number)),
  });
  return {
    id: "hexitama",
    name: "Hexitama hex board",
    topology: "hex",
    cells,
    start: { red: side(bottom), blue: side(top) },
    temples: { red: cellId(0, radius), blue: cellId(0, -radius) },
    center: cellId(0, 0),
  };
}

/**
 * A square board for four players, one on each side, like a table seen from
 * above: Red at the bottom, Green on the left, Blue at the top and Gold on the
 * right, in that turn order (clockwise). Each side starts on the middle cells
 * of its edge, Master in the middle; the four corner cells are left out so no
 * cell sits on two edges. Size must be odd and at least 5. Choose fewer seats
 * in the match configuration to play it with three (or two) players.
 */
export function fourSidedBoard(size = 7, id = `four-sided-${size}`): BoardDefinition {
  if (size % 2 === 0 || size < 5) throw new Error("A four sided board needs an odd size of at least 5.");
  const last = size - 1;
  const corner = (x: number, y: number) => (x === 0 || x === last) && (y === 0 || y === last);
  const cells: BoardCell[] = [];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) if (!corner(x, y)) cells.push({ id: cellId(x, y), x, y });
  const mid = last / 2;
  const edge = Array.from({ length: size - 2 }, (_, i) => i + 1);
  const side = (at: (i: number) => CellId): StartPosition => ({
    master: at(mid),
    students: edge.filter((i) => i !== mid).map(at),
  });
  const start = {
    red: side((i) => cellId(i, 0)),
    green: side((i) => cellId(0, i)),
    blue: side((i) => cellId(i, last)),
    gold: side((i) => cellId(last, i)),
  };
  return {
    id,
    name: `Four sided ${size} by ${size} board`,
    topology: "square",
    cells,
    seats: ["red", "green", "blue", "gold"],
    start,
    temples: {
      red: start.red.master,
      green: start.green.master,
      blue: start.blue.master,
      gold: start.gold.master,
    },
    facing: { red: 0, green: 1, blue: 2, gold: 3 },
    center: cellId(mid, mid),
  };
}

/**
 * A hexagon of hex cells for three players, seated a third of a turn apart:
 * Red at the bottom corner, Green at the upper left and Blue at the upper right,
 * in that turn order (clockwise). Each side starts as a Hexitama side does,
 * on the end cells of five columns around its corner, Master on its temple.
 */
export function threeSidedHexBoard(radius = 3, id = `three-sided-hex-${radius}`): BoardDefinition {
  if (!Number.isInteger(radius) || radius < 3 || radius > 6)
    throw new Error("A three sided hex board needs a radius from 3 to 6.");
  const cells: BoardCell[] = [];
  const bottom: Record<number, number> = {};
  for (let q = -radius; q <= radius; q++) {
    for (let r = -radius; r <= radius; r++) {
      if (Math.abs(q + r) > radius) continue;
      cells.push({ id: cellId(q, r), x: q, y: r });
      bottom[q] = Math.max(bottom[q] ?? -Infinity, r);
    }
  }
  const at = (q: number, turns: number): CellId => {
    const [x, y] = rotateOffset("hex", [q, bottom[q] as number], turns);
    return cellId(x, y);
  };
  const side = (turns: number): StartPosition => ({
    master: at(0, turns),
    students: [-2, -1, 1, 2].map((q) => at(q, turns)),
  });
  const start = { red: side(0), green: side(2), blue: side(4) };
  return {
    id,
    name: "Three sided hex board",
    topology: "hex",
    cells,
    seats: ["red", "green", "blue"],
    start,
    temples: { red: start.red.master, green: start.green.master, blue: start.blue.master },
    facing: { red: 0, green: 2, blue: 4 },
    center: cellId(0, 0),
  };
}

export const BOARD_PRESETS: Record<string, () => BoardDefinition> = {
  classic: () => ({ ...rectangleBoard(5, 5, "classic"), name: "Classic 5 by 5 board" }),
  hexitama: hexitamaBoard,
  "four-sided": () => ({ ...fourSidedBoard(7, "four-sided") }),
  "three-sided-hex": () => ({ ...threeSidedHexBoard(3, "three-sided-hex") }),
};

/** The seats a board has room for, in turn order. Boards that list none have Red and Blue. */
export function boardSeats(board: BoardDefinition): readonly Seat[] {
  return board.seats && board.seats.length > 0 ? board.seats : TWO_PLAYER_SEATS;
}

/** Turns in a full circle: four quarter turns on square boards, six sixth turns on hex boards. */
export function fullTurn(topology: Topology): number {
  return topology === "hex" ? 6 : 4;
}

/**
 * Which way a seat faces, in turns of the board (see BoardDefinition.facing).
 * Always between 0 and one less than a full turn.
 */
export function facingOf(board: BoardDefinition, seat: Seat): number {
  const full = fullTurn(board.topology);
  const given = board.facing?.[seat];
  const turns = given ?? (seat === "blue" ? full / 2 : 0);
  return ((turns % full) + full) % full;
}

/**
 * Turns an offset or a position about the board's center, clockwise as seen on
 * screen (Red at the bottom). Square: quarter turns, [x, y] with y growing
 * away from Red. Hex: sixth turns, axial [q, r] with r growing toward Red.
 */
export function rotateOffset(topology: Topology, offset: [number, number], turns: number): [number, number] {
  const full = fullTurn(topology);
  let [x, y] = offset;
  for (let i = ((turns % full) + full) % full; i > 0; i--) {
    if (topology === "hex") [x, y] = [-y, x + y];
    else [x, y] = [y, -x];
  }
  // Avoid -0, which would print as "-0" in a cell id.
  return [x + 0, y + 0];
}

/**
 * Where a card offset lands, from a cell, for the seat playing the card.
 * Red reads offsets as printed; every other seat reads them turned the way it
 * faces (Blue, across the table, flips both numbers).
 * Returns null when the target is not on the board.
 */
export function stepFrom(
  board: BoardDefinition,
  from: CellId,
  offset: [number, number],
  seat: Seat,
  index: Map<CellId, BoardCell>,
): CellId | null {
  const cell = index.get(from);
  if (!cell) return null;
  // Square offsets are [right, forward] and Red's forward is +y.
  // Hex offsets are axial [q, r] with forward = [0, -1] for Red, who sits at large r.
  const turns = facingOf(board, seat);
  let dx: number;
  let dy: number;
  if (turns === 0) [dx, dy] = offset;
  else if (turns * 2 === fullTurn(board.topology)) [dx, dy] = [-offset[0], -offset[1]];
  else [dx, dy] = rotateOffset(board.topology, offset, turns);
  const id = cellId(cell.x + dx, cell.y + dy);
  return index.has(id) ? id : null;
}

/** Every temple a seat defends: its main temple and any extra ones. Empty for a seat the board has no temple for. */
export function templesOf(board: BoardDefinition, seat: Seat): CellId[] {
  const main = board.temples[seat];
  const extra = board.extraTemples?.[seat] ?? [];
  if (main === undefined) return [...extra];
  return extra.length ? [main, ...extra.filter((c) => c !== main)] : [main];
}

/** The hill cells for the Hold the hill rule: the board's hills, or its center. */
export function hillsOf(board: BoardDefinition): CellId[] {
  return board.hills && board.hills.length ? [...board.hills] : [board.center];
}

export function boardIndex(board: BoardDefinition): Map<CellId, BoardCell> {
  return new Map(board.cells.map((c) => [c.id, c]));
}

/** Checks a board definition sent from outside. Returns a reason when it is unusable. */
export function validateBoard(board: BoardDefinition): string | null {
  if (!board || typeof board !== "object") return "Board is missing.";
  if (board.topology !== "square" && board.topology !== "hex") return "Unknown board topology.";
  if (!Array.isArray(board.cells) || board.cells.length === 0) return "Board has no cells.";
  if (board.cells.length > 400) return "Board has too many cells.";
  if (typeof board.name !== "string" || board.name.length > 60)
    return "Board name must be at most 60 characters.";
  const index = new Map<string, BoardCell>();
  for (const c of board.cells) {
    if (!Number.isInteger(c.x) || !Number.isInteger(c.y)) return "Cell coordinates must be whole numbers.";
    if (c.id !== cellId(c.x, c.y)) return `Cell id ${c.id} does not match its coordinates.`;
    if (c.terrain !== undefined && !TERRAINS.includes(c.terrain)) return `Cell ${c.id} has unknown terrain.`;
    if (index.has(c.id)) return `Cell ${c.id} appears twice.`;
    index.set(c.id, c);
  }
  if (board.seats !== undefined) {
    if (!Array.isArray(board.seats) || board.seats.length < 2 || board.seats.length > MAX_PLAYERS)
      return `A board must have from 2 to ${MAX_PLAYERS} seats.`;
    for (const seat of board.seats) if (!ALL_SEATS.includes(seat)) return `Unknown seat "${String(seat)}".`;
    if (new Set(board.seats).size !== board.seats.length) return "A seat is listed twice.";
  }
  const seats = boardSeats(board);
  for (const seat of ALL_SEATS) {
    if (seats.includes(seat)) continue;
    if (board.start?.[seat] || board.temples?.[seat] || board.extraTemples?.[seat])
      return `Board has a start or temple for ${seat}, which is not one of its seats.`;
  }
  if (board.facing !== undefined) {
    if (!board.facing || typeof board.facing !== "object") return "Seat facings must be a list by seat.";
    for (const [seat, turns] of Object.entries(board.facing)) {
      if (!seats.includes(seat as Seat))
        return `Board has a facing for ${seat}, which is not one of its seats.`;
      if (!Number.isInteger(turns) || (turns as number) < 0 || (turns as number) >= fullTurn(board.topology))
        return `Facing for ${seat} must be a whole number of turns.`;
    }
  }
  const used = new Set<string>();
  for (const seat of seats) {
    const start = board.start?.[seat];
    if (!start) return `Board has no start position for ${seat}.`;
    for (const id of [start.master, ...start.students]) {
      if (!index.has(id)) return `Start cell ${id} is not on the board.`;
      if (used.has(id)) return `Start cell ${id} is used twice.`;
      used.add(id);
    }
    if (!index.has(board.temples?.[seat] as CellId)) return `Temple for ${seat} is not on the board.`;
    const extra = board.extraTemples?.[seat] ?? [];
    if (!Array.isArray(extra) || extra.length > 64) return `Extra temples for ${seat} must be a short list.`;
    for (const id of extra) if (!index.has(id)) return `Temple ${id} for ${seat} is not on the board.`;
  }
  if (!index.has(board.center)) return "Center cell is not on the board.";
  if (board.hills !== undefined) {
    if (!Array.isArray(board.hills) || board.hills.length > 64) return "Hills must be a short list.";
    for (const id of board.hills) if (!index.has(id)) return `Hill ${id} is not on the board.`;
  }
  return null;
}
