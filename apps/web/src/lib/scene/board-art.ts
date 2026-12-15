import { Assets, Container, Graphics, Sprite, type Texture } from "pixi.js";
import { gsap } from "gsap";
import type { BoardDefinition, CellId, Seat } from "@game/rules";
import type { BoardLayout } from "./layout";
import { print, teamColors } from "./print";
import garden from "./art/garden-board/board.json";

/**
 * A painted board: generated woodblock art split into layers (see
 * tools/art/split_board.py and the art run log), drawn under the pieces in
 * place of the printed tiles.
 *
 * - ground: the garden with empty raked gravel, stretched so its tile grid
 *   lines up with the board's cells.
 * - pond: the koi pond corner, its own layer so it can move.
 * - tiles: one sprite per cell. The art has 5 by 5 tiles; a bigger or smaller
 *   board repeats them, and temple cells take the temple tiles.
 *
 * Only plain square boards get it: terrain and hex boards keep the printed
 * tiles, which show what each cell is.
 */

interface TileArt {
  file: string;
  dx: number;
  dy: number;
  w: number;
  h: number;
}

interface BoardArt {
  size: number;
  grid: number;
  firstCenter: { x: number; y: number };
  pitch: number;
  tiles: Record<string, TileArt>;
}

const art = garden as BoardArt;
// Vite bundles every file this pattern can name, with a cache-busting hash.
const url = (file: string): string => new URL(`./art/garden-board/${file}`, import.meta.url).href;

/** Whether this board can be drawn with the painted art. */
export function paintedBoardFits(board: BoardDefinition): boolean {
  return board.topology === "square" && board.cells.every((c) => !c.terrain);
}

function templeSeats(board: BoardDefinition): Map<CellId, Seat> {
  const seats = new Map<CellId, Seat>();
  for (const seat of ["red", "blue"] as const) {
    seats.set(board.temples[seat], seat);
    for (const id of board.extraTemples?.[seat] ?? []) seats.set(id, seat);
  }
  return seats;
}

/** Loads the art's textures once; later boards reuse them. */
let loading: Promise<Map<string, Texture>> | null = null;
function loadTextures(): Promise<Map<string, Texture>> {
  if (loading) return loading;
  const files = ["ground.webp", "pond.webp", ...Object.values(art.tiles).map((t) => t.file)];
  const started = Promise.all(files.map((f) => Assets.load<Texture>(url(f)))).then(
    (textures) => new Map(files.map((f, i) => [f, textures[i] as Texture])),
  );
  started.catch(() => {
    loading = null;
  });
  loading = started;
  return started;
}

/** Builds the painted board's layers. Resolves to null if the art can't load. */
export async function buildPaintedBoard(
  board: BoardDefinition,
  layout: BoardLayout,
  motion: boolean,
  loops: gsap.core.Tween[],
): Promise<Container | null> {
  let textures: Map<string, Texture>;
  try {
    textures = await loadTextures();
  } catch (error) {
    console.warn("The painted board could not load; keeping the printed tiles.", error);
    return null;
  }
  const node = new Container();
  const cell = layout.cellSize;
  const cols = 1 + Math.max(...board.cells.map((c) => c.x)) - Math.min(...board.cells.map((c) => c.x));
  const rows = 1 + Math.max(...board.cells.map((c) => c.y)) - Math.min(...board.cells.map((c) => c.y));
  const minCellX = Math.min(...board.cells.map((c) => c.x));
  const maxCellY = Math.max(...board.cells.map((c) => c.y));

  // Map the art's grid (art pixels) onto the board's grid (board units), per axis.
  const span = art.pitch * (art.grid - 1);
  const sx = cols > 1 ? ((cols - 1) * cell) / span : cell / art.pitch;
  const sy = rows > 1 ? ((rows - 1) * cell) / span : cell / art.pitch;
  const first = { x: layout.minX + cell / 2, y: layout.minY + cell / 2 };
  const toBoard = (ax: number, ay: number) => ({
    x: first.x + (ax - art.firstCenter.x) * sx,
    y: first.y + (ay - art.firstCenter.y) * sy,
  });

  // The garden plot: a raised block with the key block's outline, like the printed table.
  const pad = cell * 0.45;
  const plot = {
    x: layout.minX - pad,
    y: layout.minY - pad,
    w: layout.maxX - layout.minX + pad * 2,
    h: layout.maxY - layout.minY + pad * 2,
  };
  const shadow = new Graphics().roundRect(plot.x, plot.y + 8, plot.w, plot.h, 12).fill(print.colors.key);
  const layers = new Container();
  const ground = new Sprite(textures.get("ground.webp"));
  const pond = new Sprite(textures.get("pond.webp"));
  for (const sprite of [ground, pond]) {
    const at = toBoard(0, 0);
    sprite.position.set(at.x, at.y);
    sprite.scale.set(sx, sy);
    layers.addChild(sprite);
  }
  const clip = new Graphics().roundRect(plot.x, plot.y, plot.w, plot.h, 12).fill(0xffffff);
  layers.mask = clip;
  const outline = new Graphics()
    .roundRect(plot.x, plot.y, plot.w, plot.h, 12)
    .stroke({ width: print.style.line, color: print.colors.key });
  node.addChild(shadow, layers, clip, outline);

  if (motion)
    loops.push(
      gsap.to(pond, {
        y: pond.y + 1.5,
        x: pond.x - 1,
        duration: 3.2,
        yoyo: true,
        repeat: -1,
        ease: "sine.inOut",
      }),
    );

  // Tiles: temple cells take the art's temple tiles, others take regular tiles by position.
  const temples = templeSeats(board);
  const mid = Math.floor(art.grid / 2);
  const topTemple = `0-${mid}`;
  const bottomTemple = `${art.grid - 1}-${mid}`;
  const isArtTemple = (key: string) => key === topTemple || key === bottomTemple;
  const tileLayer = new Container();
  for (const c of board.cells) {
    const row = maxCellY - c.y;
    const col = c.x - minCellX;
    const seat = temples.get(c.id);
    let key: string;
    if (seat) {
      key = seat === "blue" ? topTemple : bottomTemple;
    } else {
      const r = row % art.grid;
      let k = col % art.grid;
      // A plain cell that lands on a temple tile in the art borrows its neighbor.
      if (isArtTemple(`${r}-${k}`)) k = (k + 1) % art.grid;
      key = `${r}-${k}`;
    }
    const tile = art.tiles[key];
    if (!tile) continue;
    const center = layout.pos(c);
    const sprite = new Sprite(textures.get(tile.file));
    const scale = cell / art.pitch;
    sprite.position.set(center.x + tile.dx * scale, center.y + tile.dy * scale);
    sprite.scale.set(scale);
    tileLayer.addChild(sprite);
    if (seat) {
      // The owner's color around the temple stone, as the printed board shows it.
      const ring = new Graphics()
        .roundRect(sprite.x - 2, sprite.y - 2, tile.w * scale + 4, tile.h * scale + 4, 8)
        .stroke({ width: 3, color: teamColors(seat).main });
      tileLayer.addChild(ring);
    }
  }
  node.addChild(tileLayer);
  return node;
}
