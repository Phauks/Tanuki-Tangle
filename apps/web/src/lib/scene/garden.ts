import { Container, Graphics } from "pixi.js";
import { gsap } from "gsap";
import { boardSeats } from "@game/rules";
import type { BoardDefinition, CellId, Seat, Terrain } from "@game/rules";
import type { BoardLayout } from "./layout";
import { print, teamColors } from "./print";

/**
 * The garden board: a temple garden seen from above, drawn in code.
 *
 * Its look comes from the Krea 2 Turbo image tests (the clean woodblock print
 * board in the art run log): stone tiles in a muted palette with wobbly ink
 * outlines, set in raked gravel, with moss, rocks and a koi pond around the
 * edge. The images only set the look; everything here is drawn, so it stays
 * sharp at any size and every tile fits its cell exactly.
 *
 * It is the scene's location and does not depend on the board: square and hex
 * boards, any size, with or without terrain, all sit in the same garden.
 * Terrain cells are stones tinted in their terrain's color; the board view
 * draws each terrain's detail on top.
 */

/** Colors sampled from the reference image. */
const GARDEN = {
  stones: [
    // Mostly quiet greys and sandstone, with the odd mossy or ochre stone. No red or blue: those are the players' colors.
    0xbcb29e,
    0xbcb29e, 0xc4bba6, 0x97a3a2, 0xa9ae9f, 0xb0a48a, 0x8f9c8a, 0xbcb29e, 0x97a3a2, 0x7f9474, 0xc9a66b,
  ],
  templeStone: 0xf1e7d3,
  sand: 0xf1e7d3,
  gravel: 0xd8d4c4,
  gravelDark: 0x9c9a8b,
  gravelLight: 0xfaf5e6,
  rake: 0xa9b5bb,
  moss: 0x5f8a3f,
  mossDark: 0x3f6a32,
  rock: 0x7f93a3,
  rockLight: 0xb3c2cc,
  pond: 0x2f5f8a,
  pondLight: 0x6f9cc0,
  koi: 0xfbf3e4,
  koiSpot: 0xc9452b,
};

/** A small seeded random number generator, so each cell keeps its look between redraws. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function shade(color: number, k: number): number {
  const r = Math.min(255, Math.round(((color >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((color >> 8) & 255) * k));
  const b = Math.min(255, Math.round((color & 255) * k));
  return (r << 16) | (g << 8) | b;
}

const ink = (scale = 1) => ({
  width: print.style.line * scale,
  color: print.colors.key,
  join: "round" as const,
  cap: "round" as const,
});

/**
 * Points around a rounded rectangle, each nudged a little in or out, so the
 * outline wobbles like a hand-cut block. Smooth noise keeps the wobble gentle.
 */
function wobblyRect(
  cx: number,
  cy: number,
  w: number,
  h: number,
  r: number,
  wobble: number,
  rand: () => number,
): number[] {
  const pts: { x: number; y: number }[] = [];
  const corner = (ox: number, oy: number, from: number) => {
    for (let i = 0; i <= 4; i++) {
      const a = from + (i / 4) * (Math.PI / 2);
      pts.push({ x: ox + Math.cos(a) * r, y: oy + Math.sin(a) * r });
    }
  };
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    for (let i = 1; i < 5; i++) pts.push({ x: x0 + ((x1 - x0) * i) / 5, y: y0 + ((y1 - y0) * i) / 5 });
  };
  const L = cx - w / 2,
    R = cx + w / 2,
    T = cy - h / 2,
    B = cy + h / 2;
  corner(R - r, B - r, 0);
  edge(R - r, B, L + r, B);
  corner(L + r, B - r, Math.PI / 2);
  edge(L, B - r, L, T + r);
  corner(L + r, T + r, Math.PI);
  edge(L + r, T, R - r, T);
  corner(R - r, T + r, -Math.PI / 2);
  edge(R, T + r, R, B - r);
  const phase = rand() * Math.PI * 2;
  const phase2 = rand() * Math.PI * 2;
  return pts.flatMap((p, i) => {
    const t = (i / pts.length) * Math.PI * 2;
    const n = Math.sin(t * 3 + phase) * 0.6 + Math.sin(t * 7 + phase2) * 0.4;
    const dx = p.x - cx,
      dy = p.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    return [p.x + (dx / len) * n * wobble, p.y + (dy / len) * n * wobble];
  });
}

/**
 * Points around a hexagon (flat top, like the SVG board's cells), squashed to
 * `ry / rx` and nudged in and out like `wobblyRect`.
 */
function wobblyHex(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  wobble: number,
  rand: () => number,
): number[] {
  const pts: number[] = [];
  const phase = rand() * Math.PI * 2;
  const phase2 = rand() * Math.PI * 2;
  const per = 5;
  for (let i = 0; i < 6 * per; i++) {
    const side = Math.floor(i / per);
    const t = (i % per) / per;
    const a0 = (Math.PI / 3) * side,
      a1 = (Math.PI / 3) * (side + 1);
    const ux = Math.cos(a0) + (Math.cos(a1) - Math.cos(a0)) * t;
    const uy = Math.sin(a0) + (Math.sin(a1) - Math.sin(a0)) * t;
    const u = (i / (6 * per)) * Math.PI * 2;
    const n = Math.sin(u * 3 + phase) * 0.6 + Math.sin(u * 7 + phase2) * 0.4;
    const len = Math.hypot(ux, uy) || 1;
    pts.push(cx + ux * rx + (ux / len) * n * wobble, cy + uy * ry + (uy / len) * n * wobble);
  }
  return pts;
}

/** One stone tile, filling its cell like the SVG board's cell (so focus and highlights match). */
function drawTile(
  layer: Container,
  id: CellId,
  x: number,
  y: number,
  cell: number,
  hex: boolean,
  terrain: Terrain | undefined,
  temple: Seat | null,
): void {
  const rand = seeded(hash(id));
  // Square cells are `cell` wide less 4; hex cells have radius cell / sqrt(3) less 2, as in the SVG board.
  const size = hex ? (cell / Math.sqrt(3) - 2) * 2 : cell - 4;
  const lip = size * 0.07;
  const pick = GARDEN.stones[Math.floor(rand() * GARDEN.stones.length)] ?? GARDEN.stones[0]!;
  const body = temple ? GARDEN.templeStone : terrain ? (print.colors.terrain[terrain] ?? pick) : pick;
  const outline = (cy: number, shrink: number, r: () => number) =>
    hex
      ? wobblyHex(
          x,
          cy,
          size / 2 - shrink / 2,
          ((size / 2) * Math.sqrt(3)) / 2 - lip / 2 - shrink / 2,
          size * 0.01,
          r,
        )
      : wobblyRect(x, cy, size - shrink, size - lip - shrink, size * 0.12, size * 0.012, r);
  const g = new Graphics();
  // The stone's front edge, seen just below its face.
  g.poly(outline(y + lip / 2, 0, seeded(hash(id) + 1)))
    .fill(shade(body, 0.72))
    .stroke(ink(0.9));
  // The face.
  g.poly(outline(y - lip / 2, 1, rand))
    .fill(body)
    .stroke(ink(0.9));
  // A pale glint along the top edge.
  const top = y - (hex ? (size / 2) * (Math.sqrt(3) / 2) : size / 2) + size * 0.07;
  g.moveTo(x - size * (hex ? 0.18 : 0.36), top + (hex ? 0 : size * 0.04))
    .lineTo(x + size * 0.2, top)
    .stroke({ width: size * 0.025, color: 0xffffff, alpha: 0.28, cap: "round" });
  layer.addChild(g);

  if (temple) {
    drawShrineCrest(layer, x, y - lip / 2, size, temple);
    return;
  }
  // Terrain cells carry their own detail from the board view, so they stay clean.
  if (terrain) return;
  // Cracks: a line or two from an edge into the stone.
  const marks = new Graphics();
  const cracks = Math.floor(rand() * 2.4);
  for (let i = 0; i < cracks; i++) {
    const from = rand() * Math.PI * 2;
    let px = x + Math.cos(from) * size * 0.36;
    let py = y - lip / 2 + Math.sin(from) * size * 0.3;
    marks.moveTo(px, py);
    const steps = 3 + Math.floor(rand() * 2);
    const ang = Math.atan2(y - py, x - px) + (rand() - 0.5) * 1.2;
    for (let k = 0; k < steps; k++) {
      const a = ang + (rand() - 0.5) * 0.9;
      px += Math.cos(a) * size * 0.11;
      py += Math.sin(a) * size * 0.11;
      marks.lineTo(px, py);
    }
    marks.stroke({ width: size * 0.018, color: print.colors.key, alpha: 0.85, cap: "round", join: "round" });
  }
  // A few chisel dashes.
  const dashes = 1 + Math.floor(rand() * 3);
  const dx0 = x + (rand() - 0.5) * size * 0.4,
    dy0 = y + (rand() - 0.5) * size * 0.4;
  for (let i = 0; i < dashes; i++) {
    const sx = dx0 + i * size * 0.07,
      sy = dy0 + i * size * 0.035;
    marks.moveTo(sx, sy).lineTo(sx + size * 0.035, sy + size * 0.02);
  }
  marks.stroke({ width: size * 0.022, color: print.colors.key, alpha: 0.75, cap: "round" });
  layer.addChild(marks);
}

/** The home shrine's crest: a small temple roof over posts, in ink, with its owner's color below. */
function drawShrineCrest(layer: Container, x: number, y: number, size: number, seat: Seat): void {
  const g = new Graphics();
  g.position.set(x, y);
  g.scale.set(size / 76);
  const key = print.colors.key;
  // Roof with upturned eaves, and a ridge knob.
  g.moveTo(-22, -4)
    .quadraticCurveTo(-12, -8, -8, -18)
    .lineTo(8, -18)
    .quadraticCurveTo(12, -8, 22, -4)
    .lineTo(16, -2)
    .lineTo(-16, -2)
    .closePath()
    .fill(key);
  g.circle(0, -21, 3.2).fill(key);
  // Posts and lintel.
  g.rect(-13, -1, 26, 3).fill(key);
  for (const px of [-11, -4, 3, 10]) g.rect(px, 2, 2.6, 12).fill(key);
  // Base step in the owner's color.
  g.roundRect(-17, 15, 34, 5, 1.5).fill(teamColors(seat).main).stroke({ width: 1.4, color: key });
  layer.addChild(g);
}

/**
 * The ground: raked gravel under and around the tiles, rings of rake lines,
 * then sand with moss, rocks and a koi pond out to the edges of the stage.
 */
function drawGround(node: Container, layout: BoardLayout, motion: boolean, loops: gsap.core.Tween[]): void {
  const rand = seeded(7);
  const cell = layout.cellSize;
  const cx = (layout.minX + layout.maxX) / 2,
    cy = (layout.minY + layout.maxY) / 2;
  const w = layout.maxX - layout.minX,
    h = layout.maxY - layout.minY;
  const far = Math.max(w, h) * 2.5;

  const ground = new Graphics();
  ground.rect(cx - far, cy - far, far * 2, far * 2).fill(GARDEN.sand);
  // Sparse grains in the sand.
  for (let i = 0; i < 900; i++) {
    const gx = cx + (rand() - 0.5) * far * 2,
      gy = cy + (rand() - 0.5) * far * 2;
    ground.circle(gx, gy, 0.6 + rand() * 0.8);
  }
  ground.fill({ color: GARDEN.gravelDark, alpha: 0.35 });

  // Rake lines in rings around the gravel bed.
  const pad = cell * 0.28;
  const rings = 7;
  const gap = cell * 0.1;
  for (let i = rings; i >= 1; i--) {
    const p = pad + i * gap;
    ground
      .roundRect(cx - w / 2 - p, cy - h / 2 - p, w + p * 2, h + p * 2, cell * 0.2 + p * 0.8)
      .stroke({ width: cell * 0.03, color: GARDEN.rake, alpha: 0.9 });
  }
  // The gravel bed the tiles sit in.
  ground
    .roundRect(cx - w / 2 - pad, cy - h / 2 - pad, w + pad * 2, h + pad * 2, cell * 0.2)
    .fill(GARDEN.gravel)
    .stroke({ width: cell * 0.03, color: GARDEN.rake });
  for (let i = 0; i < (w * h) / 12; i++) {
    const gx = cx + (rand() - 0.5) * (w + pad * 1.6),
      gy = cy + (rand() - 0.5) * (h + pad * 1.6);
    ground.circle(gx, gy, 0.5 + rand() * 0.9);
  }
  ground.fill({ color: GARDEN.gravelDark, alpha: 0.55 });
  for (let i = 0; i < (w * h) / 20; i++) {
    const gx = cx + (rand() - 0.5) * (w + pad * 1.6),
      gy = cy + (rand() - 0.5) * (h + pad * 1.6);
    ground.circle(gx, gy, 0.5 + rand() * 0.7);
  }
  ground.fill({ color: GARDEN.gravelLight, alpha: 0.8 });
  node.addChild(ground);

  // Moss and rocks just past the rake lines, at the sides and along the bottom.
  const outer = pad + rings * gap + cell * 0.35;
  const spots: [number, number][] = [
    [1, 1],
    [-1, 1],
    [-1, 0.1],
    [1, -0.2],
    [0.3, 1.05],
    [-1, -0.75],
    [1, -0.85],
  ];
  for (const [sx, sy] of spots) {
    const px = cx + sx * (w / 2 + outer),
      py = cy + sy * (h / 2 + outer);
    drawMoss(node, px, py, cell * (0.5 + rand() * 0.4), rand);
    if (rand() > 0.35)
      drawRock(
        node,
        px + (rand() - 0.5) * cell * 0.6,
        py + (rand() - 0.5) * cell * 0.4,
        cell * (0.35 + rand() * 0.3),
        rand,
      );
  }
  // The koi pond behind the board, where a side view would put the horizon.
  drawPond(node, cx, cy - h / 2 - pad - cell * 0.12, far, cell, motion, loops);
}

function blob(g: Graphics, x: number, y: number, r: number, rand: () => number, bumps = 9): Graphics {
  const pts: number[] = [];
  const phase = rand() * 6;
  for (let i = 0; i < bumps * 3; i++) {
    const a = (i / (bumps * 3)) * Math.PI * 2;
    const rr = r * (1 + 0.12 * Math.sin(a * bumps + phase) + 0.08 * Math.sin(a * 3 + phase * 2));
    pts.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.85);
  }
  return g.poly(pts);
}

function drawMoss(node: Container, x: number, y: number, r: number, rand: () => number): void {
  const g = new Graphics();
  blob(g, x, y, r, rand).fill(GARDEN.moss).stroke(ink(0.8));
  for (let i = 0; i < 6; i++)
    g.circle(x + (rand() - 0.5) * r, y + (rand() - 0.5) * r * 0.7, r * (0.06 + rand() * 0.06));
  g.fill(GARDEN.mossDark);
  node.addChild(g);
}

function drawRock(node: Container, x: number, y: number, r: number, rand: () => number): void {
  const g = new Graphics();
  blob(g, x, y + r * 0.12, r, rand, 5).fill(print.colors.key);
  blob(g, x, y, r, rand, 5).fill(GARDEN.rock).stroke(ink(0.9));
  g.moveTo(x - r * 0.5, y - r * 0.25)
    .quadraticCurveTo(x - r * 0.1, y - r * 0.6, x + r * 0.35, y - r * 0.45)
    .stroke({ width: r * 0.12, color: GARDEN.rockLight, cap: "round" });
  node.addChild(g);
}

/** The near shore of the pond as a wavy line from left to right, at height `shore`. */
function shoreline(cx: number, shore: number, far: number, cell: number): number[] {
  const pts: number[] = [];
  const steps = 64;
  for (let i = 0; i <= steps; i++) {
    const x = cx - far + (i / steps) * far * 2;
    const t = (x - cx) / cell;
    pts.push(x, shore + cell * (0.12 * Math.sin(t * 1.3) + 0.07 * Math.sin(t * 2.9 + 1)));
  }
  return pts;
}

/**
 * The pond fills everything above the board: a stone rim on the near shore,
 * water with ripples, lily pads, and koi that drift when motion is on.
 */
function drawPond(
  node: Container,
  cx: number,
  shore: number,
  far: number,
  cell: number,
  motion: boolean,
  loops: gsap.core.Tween[],
): void {
  const rand = seeded(11);
  const pond = new Container();
  const top = shore - far * 2;
  const g = new Graphics();
  // Stone rim, then the water just inside it.
  const rim = shoreline(cx, shore, far, cell);
  g.poly([...rim, cx + far, top, cx - far, top])
    .fill(GARDEN.rock)
    .stroke(ink());
  const water = shoreline(cx, shore - cell * 0.16, far, cell);
  g.poly([...water, cx + far, top, cx - far, top])
    .fill(GARDEN.pond)
    .stroke(ink(0.8));
  // Rim stones along the shore.
  for (let i = 0; i < rim.length - 2; i += 4) {
    const x = rim[i] ?? 0,
      y = (rim[i + 1] ?? 0) - cell * 0.08;
    blob(g, x, y, cell * (0.09 + rand() * 0.05), rand, 5)
      .fill(GARDEN.rockLight)
      .stroke(ink(0.6));
  }
  pond.addChild(g);
  // Ripples in rows going back.
  const ripples = new Graphics();
  for (let row = 0; row < 7; row++) {
    const y = shore - cell * (0.55 + row * 0.42);
    for (let k = 0; k < 9; k++) {
      const x = cx + (k - 4) * cell * 1.1 + (row % 2) * cell * 0.5 + (rand() - 0.5) * cell * 0.3;
      const len = cell * (0.15 + rand() * 0.15);
      ripples.moveTo(x - len, y).quadraticCurveTo(x, y - cell * 0.05, x + len, y);
    }
  }
  ripples.stroke({ width: cell * 0.025, color: GARDEN.pondLight, cap: "round" });
  pond.addChild(ripples);
  if (motion)
    loops.push(gsap.to(ripples, { x: cell * 0.25, duration: 5, yoyo: true, repeat: -1, ease: "sine.inOut" }));
  // Lily pads.
  const pads = new Graphics();
  for (const [dx, dy, r] of [
    [-3.2, 0.9, 0.32],
    [-2.6, 1.4, 0.22],
    [2.8, 1.1, 0.3],
    [3.4, 0.7, 0.2],
    [0.6, 2.4, 0.26],
  ] as const) {
    const x = cx + dx * cell,
      y = shore - dy * cell,
      rr = r * cell;
    pads
      .moveTo(x, y)
      .arc(x, y, rr, 0.4, Math.PI * 2 - 0.1)
      .closePath()
      .fill(GARDEN.moss)
      .stroke(ink(0.7));
  }
  pond.addChild(pads);
  // Koi.
  const koiSpots: [number, number, number][] = [
    [-1.4, 1.1, -0.3],
    [1.2, 1.7, 2.6],
    [-0.2, 2.6, 0.4],
  ];
  for (const [i, [dx, dy, rot]] of koiSpots.entries()) {
    const r = cell * 1.1;
    const koi = new Graphics();
    koi
      .ellipse(0, 0, r * 0.2, r * 0.07)
      .fill(GARDEN.koi)
      .stroke(ink(0.5));
    koi
      .poly([-r * 0.18, 0, -r * 0.3, -r * 0.07, -r * 0.3, r * 0.07])
      .fill(GARDEN.koi)
      .stroke(ink(0.5));
    koi.ellipse(r * 0.05 * (i % 2 ? -1 : 1), 0, r * 0.06, r * 0.045).fill(GARDEN.koiSpot);
    koi.position.set(cx + dx * cell, shore - dy * cell);
    koi.rotation = rot;
    pond.addChild(koi);
    if (motion) {
      loops.push(
        gsap.to(koi, {
          rotation: rot + 0.5,
          x: koi.x + (i % 2 ? -cell * 0.6 : cell * 0.6),
          y: koi.y - cell * 0.15,
          duration: 4 + i,
          yoyo: true,
          repeat: -1,
          ease: "sine.inOut",
        }),
      );
    }
  }
  node.addChild(pond);
}

function templeSeats(board: BoardDefinition): Map<CellId, Seat> {
  const seats = new Map<CellId, Seat>();
  for (const seat of boardSeats(board)) {
    const main = board.temples[seat];
    if (main !== undefined) seats.set(main, seat);
    for (const id of board.extraTemples?.[seat] ?? []) seats.set(id, seat);
  }
  return seats;
}

/** Builds the whole garden board: ground, then one stone per cell. */
export function buildGarden(
  board: BoardDefinition,
  layout: BoardLayout,
  motion: boolean,
  loops: gsap.core.Tween[],
): Container {
  const node = new Container();
  drawGround(node, layout, motion, loops);
  const tiles = new Container();
  const temples = templeSeats(board);
  for (const c of board.cells) {
    const { x, y } = layout.pos(c);
    drawTile(
      tiles,
      c.id,
      x,
      y,
      layout.cellSize,
      board.topology === "hex",
      c.terrain,
      temples.get(c.id) ?? null,
    );
  }
  node.addChild(tiles);
  return node;
}
