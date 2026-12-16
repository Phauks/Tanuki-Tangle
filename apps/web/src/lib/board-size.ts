import type { BoardDefinition } from "@game/rules";

/**
 * How big a board is at its widest: columns by rows. On a square board that
 * is its width and height; on a hex board, its widest row by its number of rows.
 */
export function boardSize(board: BoardDefinition): { width: number; height: number } {
  const rows = new Map<number, number>();
  for (const cell of board.cells) rows.set(cell.y, (rows.get(cell.y) ?? 0) + 1);
  if (board.topology === "hex") return { width: Math.max(0, ...rows.values()), height: rows.size };
  const xs = board.cells.map((c) => c.x);
  const ys = board.cells.map((c) => c.y);
  if (!xs.length) return { width: 0, height: 0 };
  return { width: Math.max(...xs) - Math.min(...xs) + 1, height: Math.max(...ys) - Math.min(...ys) + 1 };
}
