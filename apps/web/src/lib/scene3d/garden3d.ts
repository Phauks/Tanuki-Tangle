import {
  BackSide,
  type BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  type Material,
  Mesh,
  MeshBasicMaterial,
  type MeshToonMaterial,
  type Object3D,
  Path,
  PlaneGeometry,
  RepeatWrapping,
  RingGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { type BoardDefinition, boardSeats, type CellId, type Seat, type Terrain } from "@game/rules";
import type { BoardLayout } from "../scene/layout";
import { print, teamColors } from "../scene/print";
import { KOI_KINDS, Koi, type SwimArea } from "./koi";
import { css, hash, inkMaterial, inkPlate, seeded, shade, toon } from "./print3d";
import { RIM, shoreAt, Water, WATER } from "./water";

/**
 * The garden location in Three.js: a temple garden seen from above, with one
 * stone per cell set in raked gravel, moss and rocks around it, and a koi
 * pond beyond the far edge of the board.
 *
 * Units: one cell is 1. x runs right and z runs down the screen, both from
 * the board's center, so the scene lines up with the SVG board when the
 * camera looks straight down. Heights (y) are real, so stones cast shadows
 * and the pond has depth: the koi swim under the water's surface.
 *
 * Its look is the clean print the art tests settled on (flat colour blocks,
 * crisp ink lines). Light is the engine's: a sun that prints shade in flat
 * bands. Nothing here is an image; every shape is drawn in code, so it stays
 * sharp at any size.
 */

/** Colours sampled from the reference image (the same as the 2D garden used). */
const GARDEN = {
  stones: [
    0xbcb29e, 0xbcb29e, 0xc4bba6, 0x97a3a2, 0xa9ae9f, 0xb0a48a, 0x8f9c8a, 0xbcb29e, 0x97a3a2, 0x7f9474,
    0xc9a66b,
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
  pad: 0x5f8a4a,
  padLight: 0x86a95f,
  leaf: 0xc0462f,
  leaf2: 0xd9902f,
};

/** The part of the garden the camera shows, in cells: x from left to right, z from top to bottom. */
export interface View {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** How tall a stone is, in cells. */
const STONE_HEIGHT = 0.1;
const BEVEL = 0.02;
/** Where the stones' faces are, and the flat layers (board marks, pieces) lie, in cells above the ground. */
export const STONE_TOP = STONE_HEIGHT + BEVEL * 2 + 0.01;
/** The gravel bed reaches this far past the board, then rake lines in rings. */
const BED = 0.28;
/** How far the pond's shore is from the board's top edge, in cells: far enough past the gravel bed that the shore's wave never cuts into it. */
const SHORE_GAP = BED + 0.24;
/** The koi keep to this many cells of water past the shore, however much pond is on screen. */
const POND_REACH = 8;
const RINGS = 7;
const RING_GAP = 0.1;
/** Half the width of a stone's face texture, in cells. */
const FACE = 0.6;

/** Points around a rounded square, nudged in and out so the outline wobbles like a hand-cut block (y down). */
function wobblySquare(size: number, r: number, wobble: number, rand: () => number): [number, number][] {
  const pts: [number, number][] = [];
  const h = size / 2;
  const corner = (ox: number, oy: number, from: number) => {
    for (let i = 0; i <= 4; i++) {
      const a = from + (i / 4) * (Math.PI / 2);
      pts.push([ox + Math.cos(a) * r, oy + Math.sin(a) * r]);
    }
  };
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    for (let i = 1; i < 5; i++) pts.push([x0 + ((x1 - x0) * i) / 5, y0 + ((y1 - y0) * i) / 5]);
  };
  corner(h - r, h - r, 0);
  edge(h - r, h, -h + r, h);
  corner(-h + r, h - r, Math.PI / 2);
  edge(-h, h - r, -h, -h + r);
  corner(-h + r, -h + r, Math.PI);
  edge(-h + r, -h, h - r, -h);
  corner(h - r, -h + r, -Math.PI / 2);
  edge(h, -h + r, h, h - r);
  return nudge(pts, wobble, rand);
}

/** Points around a flat-topped hexagon (like the SVG board's cells), nudged like `wobblySquare`. */
function wobblyHex(radius: number, wobble: number, rand: () => number): [number, number][] {
  const pts: [number, number][] = [];
  const per = 5;
  for (let i = 0; i < 6 * per; i++) {
    const side = Math.floor(i / per);
    const t = (i % per) / per;
    const a0 = (Math.PI / 3) * side;
    const a1 = (Math.PI / 3) * (side + 1);
    pts.push([
      (Math.cos(a0) + (Math.cos(a1) - Math.cos(a0)) * t) * radius,
      (Math.sin(a0) + (Math.sin(a1) - Math.sin(a0)) * t) * radius,
    ]);
  }
  return nudge(pts, wobble, rand);
}

function nudge(pts: [number, number][], wobble: number, rand: () => number): [number, number][] {
  const phase = rand() * Math.PI * 2;
  const phase2 = rand() * Math.PI * 2;
  return pts.map(([x, y], i) => {
    const t = (i / pts.length) * Math.PI * 2;
    const n = Math.sin(t * 3 + phase) * 0.6 + Math.sin(t * 7 + phase2) * 0.4;
    const len = Math.hypot(x, y) || 1;
    return [x + (x / len) * n * wobble, y + (y / len) * n * wobble];
  });
}

/** A Three.js shape from points with y down (screen) to the shape's y up. */
function shapeOf(pts: [number, number][], scale = 1): Shape {
  const s = new Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x * scale, -y * scale) : s.moveTo(x * scale, -y * scale)));
  s.closePath();
  return s;
}

function roundedRect(w: number, h: number, r: number, path: Path = new Shape()): Path {
  const x = -w / 2;
  const y = -h / 2;
  path.moveTo(x + r, y);
  path.lineTo(x + w - r, y);
  path.quadraticCurveTo(x + w, y, x + w, y + r);
  path.lineTo(x + w, y + h - r);
  path.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  path.lineTo(x + r, y + h);
  path.quadraticCurveTo(x, y + h, x, y + h - r);
  path.lineTo(x, y + r);
  path.quadraticCurveTo(x, y, x + r, y);
  return path;
}

/** A rounded rectangle outline, `line` wide, lying flat. */
function roundedRing(w: number, h: number, r: number, line: number): ShapeGeometry {
  const outer = roundedRect(w + line, h + line, r + line / 2) as Shape;
  outer.holes.push(roundedRect(w - line, h - line, Math.max(0.001, r - line / 2), new Path()));
  const g = new ShapeGeometry(outer, 12);
  g.rotateX(-Math.PI / 2);
  return g;
}

/**
 * Cuts a ground material off at the pond's shore, so rake lines and gravel
 * that reach past it never show over the water.
 */
function cutAtShore(material: Material, base: number): Material {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uShoreBase = { value: base };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGround;")
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvGround = (modelMatrix * vec4(transformed, 1.0)).xz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGround;\nuniform float uShoreBase;")
      .replace(
        "void main() {",
        "void main() {\n  if (vGround.y < uShoreBase + 0.12 * sin(vGround.x * 1.3) + 0.07 * sin(vGround.x * 2.9 + 1.0)) discard;",
      );
  };
  return material;
}

/** A tile of fine grains, repeated over sand or gravel. */
function grainTexture(base: number, dark: number, light: number, count: number, seed: number): CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  g.fillStyle = css(base);
  g.fillRect(0, 0, size, size);
  const r = seeded(seed);
  for (let i = 0; i < count; i++) {
    g.fillStyle = r() > 0.5 ? css(dark, 0.45) : css(light, 0.8);
    const x = r() * size;
    const y = r() * size;
    const rad = 0.8 + r() * 1.4;
    for (const [ox, oy] of [
      [0, 0],
      [size, 0],
      [0, size],
      [-size, 0],
      [0, -size],
    ] as const) {
      g.beginPath();
      g.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
      g.fill();
    }
  }
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  return t;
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

export class Garden3D {
  readonly group = new Group();
  private readonly water: Water;
  private readonly koi: Koi[] = [];
  private readonly pads: Object3D[] = [];
  private readonly leaves: Object3D[] = [];
  private readonly textures: Texture[] = [];
  private readonly ink = inkMaterial();
  private readonly finInk = inkMaterial(0.7);
  /** The pond's near shore at x = 0, in cells. */
  private readonly shore: number;
  private readonly area: SwimArea;
  private time = 0;
  /** Half the board's size, in cells. */
  private readonly half: { w: number; h: number };

  constructor(
    board: BoardDefinition,
    private readonly layout: BoardLayout,
  ) {
    const cell = layout.cellSize;
    this.half = {
      w: (layout.maxX - layout.minX) / cell / 2,
      h: (layout.maxY - layout.minY) / cell / 2,
    };
    this.shore = -this.half.h - SHORE_GAP;
    this.water = new Water(this.shore);
    this.area = { x: 0, z: this.shore - 1, rx: this.half.w + 1, rz: 0.8 };
    this.buildGround();
    this.buildStones(board);
    this.buildMossAndRocks();
    this.buildPond();
    // Let the koi settle into a natural swim before the first frame.
    for (let i = 0; i < 240; i++) this.step(1 / 60, false);
  }

  /** Board layout units to garden cells. */
  toGarden(x: number, y: number): { x: number; z: number } {
    const cell = this.layout.cellSize;
    return {
      x: (x - (this.layout.minX + this.layout.maxX) / 2) / cell,
      z: (y - (this.layout.minY + this.layout.maxY) / 2) / cell,
    };
  }

  /**
   * Places the flat layers (board marks, pieces, effects, drawn in board units
   * with y down) on the garden, just above the stones' faces.
   */
  placeBoardLayer(layer: Object3D): void {
    const cell = this.layout.cellSize;
    layer.rotation.set(Math.PI / 2, 0, 0);
    layer.scale.setScalar(1 / cell);
    layer.position.set(
      -(this.layout.minX + this.layout.maxX) / 2 / cell,
      STONE_TOP,
      -(this.layout.minY + this.layout.maxY) / 2 / cell,
    );
  }

  private track<T extends Texture>(texture: T): T {
    this.textures.push(texture);
    return texture;
  }

  private buildGround(): void {
    const far = Math.max(this.half.w, this.half.h) * 6 + 20;
    // Sand everywhere on this side of the pond, cut along the shore.
    const sand = new Shape();
    const steps = 160;
    for (let i = 0; i <= steps; i++) {
      const x = -far + (i / steps) * far * 2;
      const z = shoreAt(this.shore, x);
      if (i === 0) sand.moveTo(x, -z);
      else sand.lineTo(x, -z);
    }
    sand.lineTo(far, -far);
    sand.lineTo(-far, -far);
    sand.closePath();
    const sandGeometry = new ShapeGeometry(sand);
    sandGeometry.rotateX(-Math.PI / 2);
    const sandGrain = this.track(grainTexture(GARDEN.sand, GARDEN.gravelDark, GARDEN.gravelLight, 260, 5));
    sandGrain.repeat.set(1 / 3, 1 / 3);
    const sandMesh = new Mesh(sandGeometry, toon(0xffffff, { map: sandGrain }));
    sandMesh.receiveShadow = true;
    this.group.add(sandMesh);

    // Rake lines in rings around the gravel bed, then the bed the stones sit in.
    const w = this.half.w * 2;
    const h = this.half.h * 2;
    const rake = cutAtShore(new MeshBasicMaterial({ color: GARDEN.rake }), this.shore);
    for (let i = 1; i <= RINGS; i++) {
      const p = BED + i * RING_GAP;
      const ring = new Mesh(roundedRing(w + p * 2, h + p * 2, 0.2 + p * 0.8, 0.03), rake);
      ring.position.y = 0.001;
      this.group.add(ring);
    }
    const gravel = this.track(grainTexture(GARDEN.gravel, GARDEN.gravelDark, GARDEN.gravelLight, 1600, 3));
    gravel.repeat.set(1 / 2, 1 / 2);
    const bedShape = roundedRect(w + BED * 2, h + BED * 2, 0.2) as Shape;
    const bedGeometry = new ShapeGeometry(bedShape, 12);
    bedGeometry.rotateX(-Math.PI / 2);
    const bed = new Mesh(bedGeometry, cutAtShore(toon(0xffffff, { map: gravel }), this.shore));
    bed.position.y = 0.002;
    bed.receiveShadow = true;
    this.group.add(bed);
    const edge = new Mesh(roundedRing(w + BED * 2, h + BED * 2, 0.2, 0.03), rake);
    edge.position.y = 0.003;
    this.group.add(edge);
  }

  private buildStones(board: BoardDefinition): void {
    const temples = templeSeats(board);
    const hex = board.topology === "hex";
    for (const c of board.cells) {
      const p = this.layout.pos(c);
      const { x, z } = this.toGarden(p.x, p.y);
      const stone = this.stone(c.id, hex, c.terrain, temples.get(c.id) ?? null);
      stone.position.set(x, 0, z);
      this.group.add(stone);
    }
  }

  /** One stone, filling its cell like the SVG board's cell (so selection marks fit it). */
  private stone(id: CellId, hex: boolean, terrain: Terrain | undefined, temple: Seat | null): Group {
    const rand = seeded(hash(id));
    // As in the SVG board: square cells are 4 units smaller than the cell, hex cells 2 units less in radius.
    const unit = 1 / this.layout.cellSize;
    const outline = hex
      ? wobblyHex(1 / Math.sqrt(3) - 2 * unit - BEVEL, 0.01, rand)
      : wobblySquare(1 - 4 * unit - BEVEL * 2, 0.1, 0.011, rand);
    const pick = GARDEN.stones[Math.floor(rand() * GARDEN.stones.length)] ?? GARDEN.stones[0]!;
    const body = temple ? GARDEN.templeStone : terrain ? (print.colors.terrain[terrain] ?? pick) : pick;

    const face = this.track(this.faceTexture(outline, body, rand, terrain, temple));
    face.repeat.set(1 / (FACE * 2), 1 / (FACE * 2));
    face.offset.set(0.5, 0.5);
    const shape = shapeOf(outline);
    const geometry = new ExtrudeGeometry(shape, {
      depth: STONE_HEIGHT,
      bevelEnabled: true,
      bevelThickness: BEVEL,
      bevelSize: BEVEL,
      bevelSegments: 2,
      curveSegments: 4,
    });
    geometry.rotateX(-Math.PI / 2);
    const mesh = new Mesh(geometry, [toon(0xffffff, { map: face }), toon(shade(body, 0.78))]);
    mesh.position.y = BEVEL + 0.004;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // The key-block line around the stone's foot.
    const plateGeometry = new ShapeGeometry(shapeOf(outline, 1 + (BEVEL + 0.016) * 2.2));
    plateGeometry.rotateX(-Math.PI / 2);
    const plate = inkPlate(plateGeometry, 1, this.ink);
    plate.position.y = 0.0035;
    const stone = new Group();
    stone.add(plate, mesh);
    return stone;
  }

  /**
   * The printed face of a stone: its colour, an ink line around the edge, a
   * pale glint, and (on plain stones) a crack or two and chisel marks. Temple
   * stones carry the home shrine's crest in their owner's colour.
   */
  private faceTexture(
    outline: [number, number][],
    body: number,
    rand: () => number,
    terrain: Terrain | undefined,
    temple: Seat | null,
  ): CanvasTexture {
    const px = 256;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = px;
    const g = canvas.getContext("2d")!;
    // Draw in cells, y down, centered on the stone.
    const k = px / (FACE * 2);
    g.setTransform(k, 0, 0, k, px / 2, px / 2);
    g.fillStyle = css(shade(body, 0.78));
    g.fillRect(-FACE, -FACE, FACE * 2, FACE * 2);
    g.beginPath();
    outline.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fillStyle = css(body);
    g.fill();
    g.lineJoin = "round";
    g.lineCap = "round";
    const size = 0.9;
    // A pale glint along the top edge.
    g.beginPath();
    g.moveTo(-size * 0.32, -size * 0.4);
    g.lineTo(size * 0.2, -size * 0.43);
    g.strokeStyle = "rgb(255 255 255 / 0.3)";
    g.lineWidth = size * 0.025;
    g.stroke();
    if (temple) this.drawCrest(g, size, temple);
    else if (!terrain) {
      // Cracks: a line or two from an edge into the stone.
      g.strokeStyle = css(print.colors.key, 0.85);
      g.lineWidth = size * 0.018;
      const cracks = Math.floor(rand() * 2.4);
      for (let i = 0; i < cracks; i++) {
        const from = rand() * Math.PI * 2;
        let x = Math.cos(from) * size * 0.36;
        let y = Math.sin(from) * size * 0.3;
        g.beginPath();
        g.moveTo(x, y);
        const steps = 3 + Math.floor(rand() * 2);
        const ang = Math.atan2(-y, -x) + (rand() - 0.5) * 1.2;
        for (let s = 0; s < steps; s++) {
          const a = ang + (rand() - 0.5) * 0.9;
          x += Math.cos(a) * size * 0.11;
          y += Math.sin(a) * size * 0.11;
          g.lineTo(x, y);
        }
        g.stroke();
      }
      // A few chisel dashes.
      g.strokeStyle = css(print.colors.key, 0.75);
      g.lineWidth = size * 0.022;
      const dashes = 1 + Math.floor(rand() * 3);
      const x0 = (rand() - 0.5) * size * 0.4;
      const y0 = (rand() - 0.5) * size * 0.4;
      g.beginPath();
      for (let i = 0; i < dashes; i++) {
        const sx = x0 + i * size * 0.07;
        const sy = y0 + i * size * 0.035;
        g.moveTo(sx, sy);
        g.lineTo(sx + size * 0.035, sy + size * 0.02);
      }
      g.stroke();
    }
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  }

  /** The home shrine's crest: a small temple roof over posts, in ink, with its owner's colour below. */
  private drawCrest(g: CanvasRenderingContext2D, size: number, seat: Seat): void {
    g.save();
    g.scale(size / 76, size / 76);
    g.fillStyle = css(print.colors.key);
    g.beginPath();
    g.moveTo(-22, -4);
    g.quadraticCurveTo(-12, -8, -8, -18);
    g.lineTo(8, -18);
    g.quadraticCurveTo(12, -8, 22, -4);
    g.lineTo(16, -2);
    g.lineTo(-16, -2);
    g.closePath();
    g.fill();
    g.beginPath();
    g.arc(0, -21, 3.2, 0, Math.PI * 2);
    g.fill();
    g.fillRect(-13, -1, 26, 3);
    for (const x of [-11, -4, 3, 10]) g.fillRect(x, 2, 2.6, 12);
    g.beginPath();
    g.roundRect(-17, 15, 34, 5, 1.5);
    g.fillStyle = css(teamColors(seat).main);
    g.fill();
    g.strokeStyle = css(print.colors.key);
    g.lineWidth = 1.4;
    g.stroke();
    g.restore();
  }

  /** A shape with an ink outline that also shows from straight above (the ink copy sits just under it). */
  private outlined(geometry: BufferGeometry, material: MeshToonMaterial, grow: number): Group {
    const group = new Group();
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;
    const hull = new Mesh(geometry, new MeshBasicMaterial({ color: print.colors.key, side: BackSide }));
    hull.scale.setScalar(grow);
    group.add(hull, mesh);
    return group;
  }

  private buildMossAndRocks(): void {
    const rand = seeded(7);
    const outer = BED + RINGS * RING_GAP + 0.35;
    const spots: [number, number][] = [
      [1, 1],
      [-1, 1],
      [-1, 0.1],
      [1, -0.2],
      [0.3, 1.05],
      [-1, -0.55],
      [1, -0.65],
    ];
    for (const [sx, sy] of spots) {
      const x = sx * (this.half.w + outer);
      const z = sy * (this.half.h + outer);
      const r = 0.5 + rand() * 0.4;
      if (z - r < shoreAt(this.shore, x) + 0.2) continue;
      const moss = this.outlined(new SphereGeometry(1, 18, 8), toon(GARDEN.moss), 1.05);
      moss.scale.set(r, 0.08, r * 0.85);
      moss.position.set(x, 0.09, z);
      this.group.add(moss);
      if (rand() > 0.35) {
        const rr = 0.35 + rand() * 0.3;
        const rock = this.outlined(new IcosahedronGeometry(1, 0), toon(GARDEN.rock), 1.08);
        rock.scale.set(rr, rr * 0.55, rr * 0.85);
        rock.rotation.y = rand() * 6;
        rock.position.set(x + (rand() - 0.5) * 0.6, rr * 0.62, z + (rand() - 0.5) * 0.4);
        this.group.add(rock);
      }
    }
  }

  private buildPond(): void {
    const rand = seeded(11);
    const far = Math.max(this.half.w, this.half.h) * 6 + 20;
    // The rim: a band of stone between the sand and the water, with an ink line each side.
    const rim = new Shape();
    const steps = 160;
    const line = (offset: number) =>
      Array.from({ length: steps + 1 }, (_, i) => {
        const x = -far + (i / steps) * far * 2;
        return [x, shoreAt(this.shore, x) - offset] as const;
      });
    const near = line(0);
    const inner = line(RIM);
    near.forEach(([x, z], i) => (i ? rim.lineTo(x, -z) : rim.moveTo(x, -z)));
    for (const [x, z] of [...inner].reverse()) rim.lineTo(x, -z);
    rim.closePath();
    const rimGeometry = new ShapeGeometry(rim);
    rimGeometry.rotateX(-Math.PI / 2);
    const rimMesh = new Mesh(rimGeometry, toon(GARDEN.rock));
    rimMesh.receiveShadow = true;
    rimMesh.position.y = 0.001;
    this.group.add(rimMesh);
    for (const offset of [0, RIM]) {
      const ink = new Shape();
      const a = line(offset - 0.012);
      const b = line(offset + 0.012);
      a.forEach(([x, z], i) => (i ? ink.lineTo(x, -z) : ink.moveTo(x, -z)));
      for (const [x, z] of [...b].reverse()) ink.lineTo(x, -z);
      ink.closePath();
      const geometry = new ShapeGeometry(ink);
      geometry.rotateX(-Math.PI / 2);
      const mesh = new Mesh(geometry, this.ink);
      mesh.position.y = 0.003;
      this.group.add(mesh);
    }
    // Rim stones along the shore.
    for (let x = -this.half.w - 8; x < this.half.w + 8; x += 0.2 + rand() * 0.14) {
      const r = 0.05 + rand() * 0.035;
      const stone = this.outlined(
        new IcosahedronGeometry(1, 0),
        toon(rand() > 0.5 ? GARDEN.rockLight : GARDEN.rock),
        1.12,
      );
      stone.scale.set(r * 1.4, r * 0.5, r);
      stone.rotation.y = rand() * 6;
      stone.position.set(x, r * 0.6, shoreAt(this.shore, x) - RIM * (0.3 + rand() * 0.4));
      this.group.add(stone);
    }

    // The pond floor, deep below, and the koi between it and the surface.
    const floor = new Mesh(new PlaneGeometry(far * 2, far), toon(WATER.floor));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -0.35, this.shore - far / 2 + 0.3);
    this.group.add(floor);
    const lengths = [0.78, 0.7, 0.64, 0.74, 0.6];
    for (const [i, length] of lengths.entries()) {
      const fish = new Koi(i, KOI_KINDS[i % KOI_KINDS.length]!, length, this.area, this.ink, this.finInk);
      fish.group.position.y = -0.14;
      this.koi.push(fish);
      this.group.add(fish.group);
    }
    // The surface.
    const water = new Mesh(new PlaneGeometry(far * 2, far), this.water.material);
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, -0.03, this.shore - far / 2 + 0.3);
    water.renderOrder = 2;
    this.group.add(water);

    // Lily pads near the shore, past the sides of the board.
    const spread = Math.max(1, this.half.w / 2.5);
    for (const [dx, dz, r] of [
      [-3.2, 0.7, 0.3],
      [-2.6, 1.1, 0.2],
      [2.8, 0.9, 0.28],
      [3.4, 0.55, 0.19],
      [0.6, 1.9, 0.24],
      [-0.9, 2.3, 0.2],
    ] as const) {
      const x = dx * spread;
      const z = shoreAt(this.shore, x) - RIM - dz;
      const geometry = new CircleGeometry(r, 32, 0.35, Math.PI * 2 - 0.5);
      geometry.rotateX(-Math.PI / 2);
      const pad = new Group();
      pad.add(inkPlate(geometry, 1.12, this.ink));
      pad.add(new Mesh(geometry, toon(GARDEN.pad)));
      const vein = new Mesh(new RingGeometry(r * 0.15, r * 0.55, 24, 1, 0.5, 5.2), toon(GARDEN.padLight));
      vein.rotation.x = -Math.PI / 2;
      vein.position.y = 0.002;
      pad.add(vein);
      pad.position.set(x, -0.01, z);
      pad.rotation.y = rand() * 6;
      pad.renderOrder = 3;
      pad.userData = { x, z, spin: (rand() - 0.5) * 0.1, phase: rand() * 6 };
      this.pads.push(pad);
      this.group.add(pad);
    }
    // Two maple leaves drifting on the water.
    const leaf = new Shape();
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const rr = i % 2 ? 0.05 : 0.11;
      if (i) leaf.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else leaf.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    const leafGeometry = new ShapeGeometry(leaf);
    leafGeometry.rotateX(-Math.PI / 2);
    for (let i = 0; i < 2; i++) {
      const drift = new Group();
      drift.add(inkPlate(leafGeometry, 1.2, this.ink));
      drift.add(new Mesh(leafGeometry, toon(i % 2 ? GARDEN.leaf : GARDEN.leaf2)));
      drift.position.y = -0.008;
      drift.renderOrder = 3;
      drift.userData = {
        along: (rand() - 0.5) * this.half.w * 2,
        out: 0.35 + rand() * 0.5,
        speed: 0.05 + rand() * 0.04,
      };
      this.leaves.push(drift);
      this.group.add(drift);
    }
  }

  /** Keeps the koi inside the part of the pond on screen. */
  setView(view: View): void {
    const near = this.shore - RIM - 0.22;
    let far = Math.max(view.top + 0.12, near - POND_REACH);
    if (near - far < 0.45) far = near - 0.45;
    const left = Math.max(view.left + 0.4, -this.half.w - 6);
    const right = Math.min(view.right - 0.4, this.half.w + 6);
    this.area.x = (left + right) / 2;
    this.area.rx = Math.max(1.2, (right - left) / 2) / 0.8;
    this.area.z = (near + far) / 2;
    this.area.rz = (near - far) / 2 / 0.8;
  }

  /** A tap at a point in the garden: on the water, it makes a ripple and the koi come to look. */
  tap(x: number, z: number): boolean {
    if (z > shoreAt(this.shore, x) - RIM - 0.05) return false;
    this.water.ripple(x, z);
    for (const fish of this.koi) fish.food = { x, z, until: this.time + 4 + fish.random() * 2 };
    return true;
  }

  /** Moves everything on by `dt` seconds. */
  update(dt: number): void {
    this.step(Math.min(dt, 0.05), true);
  }

  private step(dt: number, live: boolean): void {
    this.time += dt;
    this.water.time = this.time;
    for (const fish of this.koi) {
      if (fish.update(dt, this.time, this.area, this.koi) && live)
        this.water.ripple(fish.head.x, fish.head.y);
    }
    for (const pad of this.pads) {
      const u = pad.userData as { x: number; z: number; spin: number; phase: number };
      pad.rotation.y += u.spin * dt;
      pad.position.x = u.x + Math.sin(this.time * 0.3 + u.phase) * 0.04;
      pad.position.z = u.z + Math.cos(this.time * 0.25 + u.phase) * 0.03;
    }
    for (const leaf of this.leaves) {
      const u = leaf.userData as { along: number; out: number; speed: number };
      u.along += u.speed * dt;
      if (u.along > this.half.w + 6) u.along = -this.half.w - 6;
      leaf.position.x = u.along;
      leaf.position.z =
        shoreAt(this.shore, u.along) - RIM - u.out - 0.08 * Math.sin(this.time * 0.4 + u.out * 9);
      leaf.rotation.y += dt * 0.15;
    }
  }

  dispose(): void {
    const materials = new Set<Material>();
    this.group.traverse((o) => {
      if (o instanceof Mesh) {
        (o.geometry as BufferGeometry).dispose();
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m as Material);
      }
    });
    for (const m of materials) m.dispose();
    for (const t of this.textures) t.dispose();
    for (const fish of this.koi) fish.dispose();
    this.water.dispose();
  }
}

/** The sand's colour, for the background past the garden's edges. */
export const SAND_COLOR = new Color(GARDEN.sand);
