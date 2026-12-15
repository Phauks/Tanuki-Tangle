import type { BoardCell, BoardDefinition } from "@game/rules";

/** Board drawing units. The SVG board and the animated scene share them, so both line up exactly. */
export const SQUARE = 80;
export const HEX = 46;
const SQRT3 = Math.sqrt(3);

export interface BoardLayout {
  /** Center of a cell, in board units. */
  pos: (cell: BoardCell) => { x: number; y: number };
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** How wide one cell is, in board units. Pieces and effects scale with it. */
  cellSize: number;
}

/**
 * Where each cell is drawn. Red's home row is at the bottom; with `upsideDown`
 * the board is turned half a turn so Blue's is, for a player sitting at Blue.
 * Only cell positions turn: pieces and art stay upright.
 */
export function boardLayout(board: BoardDefinition, upsideDown = false): BoardLayout {
  const layout = uprightLayout(board);
  if (!upsideDown) return layout;
  const { minX, minY, maxX, maxY } = layout;
  return {
    ...layout,
    pos: (c) => {
      const p = layout.pos(c);
      return { x: minX + maxX - p.x, y: minY + maxY - p.y };
    },
  };
}

function uprightLayout(board: BoardDefinition): BoardLayout {
  if (board.topology === "square") {
    const maxY = Math.max(...board.cells.map((c) => c.y));
    const pos = (c: BoardCell) => ({ x: c.x * SQUARE + SQUARE / 2, y: (maxY - c.y) * SQUARE + SQUARE / 2 });
    const xs = board.cells.map((c) => pos(c).x);
    const ys = board.cells.map((c) => pos(c).y);
    return {
      pos,
      minX: Math.min(...xs) - SQUARE / 2,
      minY: Math.min(...ys) - SQUARE / 2,
      maxX: Math.max(...xs) + SQUARE / 2,
      maxY: Math.max(...ys) + SQUARE / 2,
      cellSize: SQUARE,
    };
  }
  const pos = (c: BoardCell) => ({ x: 1.5 * HEX * c.x, y: SQRT3 * HEX * (c.y + c.x / 2) });
  const xs = board.cells.map((c) => pos(c).x);
  const ys = board.cells.map((c) => pos(c).y);
  return {
    pos,
    minX: Math.min(...xs) - HEX,
    minY: Math.min(...ys) - HEX,
    maxX: Math.max(...xs) + HEX,
    maxY: Math.max(...ys) + HEX,
    cellSize: SQRT3 * HEX,
  };
}

/** The six corners of a hex cell, flat side up. */
export function hexCorners(cx: number, cy: number, radius: number): { x: number; y: number }[] {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i;
    return { x: cx + radius * Math.cos(a), y: cy + radius * Math.sin(a) };
  });
}
