import { TERRAINS } from "./types";
import type { BoardCell, BoardDefinition, CellId, Seat, StartPosition } from "./types";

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

export const BOARD_PRESETS: Record<string, () => BoardDefinition> = {
  classic: () => ({ ...rectangleBoard(5, 5, "classic"), name: "Classic 5 by 5 board" }),
  hexitama: hexitamaBoard,
};

/**
 * Where a card offset lands, from a cell, for the seat playing the card.
 * Red reads offsets as printed; Blue sits opposite, so both axes flip.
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
  const sign = seat === "red" ? 1 : -1;
  // Square offsets are [right, forward] and Red's forward is +y.
  // Hex offsets are axial [q, r] with forward = [0, -1] for Red, who sits at large r.
  // Either way Blue's view is a half turn of Red's, which flips both numbers.
  const id = cellId(cell.x + sign * offset[0], cell.y + sign * offset[1]);
  return index.has(id) ? id : null;
}

/** Every temple a seat defends: its main temple and any extra ones. */
export function templesOf(board: BoardDefinition, seat: Seat): CellId[] {
  const extra = board.extraTemples?.[seat] ?? [];
  return extra.length
    ? [board.temples[seat], ...extra.filter((c) => c !== board.temples[seat])]
    : [board.temples[seat]];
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
  const used = new Set<string>();
  for (const seat of ["red", "blue"] as const) {
    const start = board.start?.[seat];
    if (!start) return `Board has no start position for ${seat}.`;
    for (const id of [start.master, ...start.students]) {
      if (!index.has(id)) return `Start cell ${id} is not on the board.`;
      if (used.has(id)) return `Start cell ${id} is used twice.`;
      used.add(id);
    }
    if (!index.has(board.temples?.[seat])) return `Temple for ${seat} is not on the board.`;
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
