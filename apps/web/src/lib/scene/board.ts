import { Container, Graphics } from "pixi.js";
import { gsap } from "gsap";
import type { BoardDefinition, CellId, Terrain } from "@game/rules";
import { type BoardLayout, hexCorners } from "./layout";
import { print, teamColors } from "./print";
import { buildGarden, gardenFits } from "./garden";

const ink = (scale = 1) => ({
  width: print.style.line * scale,
  color: print.colors.key,
  join: "round" as const,
  cap: "round" as const,
});

/**
 * The board, printed like the rest of the scene: a wooden table block, then
 * one tile per cell in its terrain's color with the key block's outline, and
 * a small printed detail per terrain (grass tufts that sway, waves that roll,
 * pebbles, planks, sand).
 *
 * Terrain here is only a look; if a later rule module gives terrain an effect,
 * the same tiles show it.
 */
export class BoardView {
  readonly node = new Container();
  /** True when this board is drawn as the code-drawn garden (which brings its own pond in place of a horizon). */
  readonly garden: boolean;
  private readonly tiles = new Container();
  private readonly details = new Container();
  private readonly markers = new Container();
  private readonly highlights = new Graphics();
  private readonly lastMove = new Graphics();
  private readonly loops: gsap.core.Tween[] = [];
  private pulse: gsap.core.Tween | null = null;
  private readonly base = new Container();

  constructor(
    private readonly board: BoardDefinition,
    private readonly layout: BoardLayout,
    motion: boolean,
    painted = false,
  ) {
    this.node.addChild(this.base);
    this.drawBase();
    this.node.addChild(this.tiles, this.lastMove, this.details, this.markers);
    for (const cell of board.cells) this.drawTile(cell.id, cell.terrain ?? "plain", motion);
    this.markers.addChild(this.highlights);
    if (motion)
      this.pulse = gsap.to(this.highlights, {
        alpha: 0.7,
        duration: 0.9,
        yoyo: true,
        repeat: -1,
        ease: "sine.inOut",
      });
    this.garden = painted && gardenFits(board);
    if (this.garden) {
      // The garden board replaces the printed table and tiles (see garden.ts).
      this.base.visible = false;
      this.tiles.visible = false;
      this.details.visible = false;
      this.node.addChildAt(buildGarden(board, layout, motion, this.loops), 0);
    }
  }

  private cellShape(g: Graphics, x: number, y: number, inset: number): Graphics {
    if (this.board.topology === "square") {
      const half = this.layout.cellSize / 2 - inset;
      return g.roundRect(x - half, y - half, half * 2, half * 2, 5);
    }
    const corners = hexCorners(x, y, this.layout.cellSize / Math.sqrt(3) - inset);
    return g.poly(corners.flatMap((c) => [c.x, c.y]));
  }

  /** The table under the tiles, with a darker edge so it reads as a raised block. */
  private drawBase(): void {
    const { minX, minY, maxX, maxY } = this.layout;
    const pad = 12;
    const base = new Graphics();
    base
      .roundRect(minX - pad, minY - pad + 8, maxX - minX + pad * 2, maxY - minY + pad * 2, 10)
      .fill(print.colors.key);
    base
      .roundRect(minX - pad, minY - pad, maxX - minX + pad * 2, maxY - minY + pad * 2, 10)
      .fill(print.colors.table)
      .stroke(ink());
    this.base.addChild(base);
  }

  private drawTile(id: CellId, terrain: Terrain | "plain", motion: boolean): void {
    const cell = this.board.cells.find((c) => c.id === id);
    if (!cell) return;
    const { x, y } = this.layout.pos(cell);
    const size = this.layout.cellSize;
    const tile = new Graphics();
    this.cellShape(tile, x, y, 3)
      .fill(print.colors.terrain[terrain] ?? print.colors.terrain.plain)
      .stroke(ink(0.8));
    this.tiles.addChild(tile);

    const detail = new Container();
    detail.position.set(x, y);
    const r = size * 0.3;
    switch (terrain) {
      case "grass":
        for (const [dx, dy] of [
          [-0.55, 0.5],
          [0.5, -0.45],
          [0.15, 0.75],
        ] as const) {
          const tuft = new Graphics();
          tuft.position.set(dx * r, dy * r);
          for (const lean of [-5, 0, 5])
            tuft
              .moveTo(-2, 0)
              .quadraticCurveTo(lean * 0.5, -6, lean, -12)
              .quadraticCurveTo(lean * 0.3, -5, 2, 0);
          tuft.fill(0x6c8d44).stroke(ink(0.5));
          detail.addChild(tuft);
          if (motion)
            this.loops.push(
              gsap.to(tuft, {
                rotation: 0.22,
                duration: 1.3 + Math.random(),
                yoyo: true,
                repeat: -1,
                ease: "sine.inOut",
              }),
            );
        }
        break;
      case "water":
        // Two printed wave crests that bob.
        for (let i = 0; i < 2; i++) {
          const wave = new Graphics();
          const w = r * 1.5;
          wave.moveTo(-w, 0);
          for (let k = 0; k < 3; k++)
            wave.quadraticCurveTo(-w + ((k + 0.5) * (w * 2)) / 3, -7, -w + ((k + 1) * (w * 2)) / 3, 0);
          wave
            .lineTo(w, 4)
            .lineTo(-w, 4)
            .closePath()
            .fill(i ? 0x8fb4cc : 0x7aa3bf)
            .stroke(ink(0.5));
          wave.position.set(0, (i - 0.4) * r * 0.9);
          detail.addChild(wave);
          if (motion)
            this.loops.push(
              gsap.to(wave, {
                x: i ? 4 : -4,
                y: wave.y - 2,
                duration: 1.8,
                yoyo: true,
                repeat: -1,
                ease: "sine.inOut",
                delay: i * 0.6,
              }),
            );
        }
        break;
      case "stone": {
        const g = new Graphics();
        g.ellipse(-r * 0.5, r * 0.4, 8, 5.5)
          .ellipse(r * 0.45, -r * 0.3, 10, 6.5)
          .ellipse(r * 0.2, r * 0.75, 5.5, 4)
          .fill(0xb3ab9c)
          .stroke(ink(0.5));
        detail.addChild(g);
        break;
      }
      case "wood": {
        const g = new Graphics();
        for (const dy of [-0.55, 0.05, 0.65]) g.rect(-r * 1.2, dy * r * 1.4, r * 2.4, 3);
        g.fill(0xb58e57);
        detail.addChild(g);
        break;
      }
      case "sand": {
        const g = new Graphics();
        for (let i = 0; i < 9; i++) g.circle((Math.sin(i * 7.3) * r) | 0, (Math.cos(i * 4.1) * r) | 0, 1.8);
        g.fill(0xc4a464);
        detail.addChild(g);
        break;
      }
      case "mire": {
        // Dark mud pools with bubbles that rise and pop.
        const g = new Graphics();
        g.ellipse(-r * 0.35, r * 0.15, r * 0.7, r * 0.4)
          .ellipse(r * 0.45, -r * 0.4, r * 0.45, r * 0.28)
          .fill(0x8a7656)
          .stroke(ink(0.5));
        detail.addChild(g);
        for (const [bx, by, delay] of [
          [-0.5, 0.1, 0],
          [0.45, -0.45, 1.1],
        ] as const) {
          const bubble = new Graphics().circle(0, 0, 3).fill(0xcbbd99).stroke(ink(0.4));
          bubble.position.set(bx * r, by * r);
          detail.addChild(bubble);
          if (motion)
            this.loops.push(
              gsap.fromTo(
                bubble.scale,
                { x: 0.2, y: 0.2 },
                { x: 1.2, y: 1.2, duration: 1.6, repeat: -1, repeatDelay: 0.8, ease: "sine.out", delay },
              ),
            );
        }
        break;
      }
      case "sinkhole": {
        // Rings of loose, cracked ground around a soft middle.
        const g = new Graphics();
        g.circle(0, 0, r * 0.95).stroke({ width: 2, color: 0xb39463 });
        g.circle(0, 0, r * 0.55)
          .fill(0xc8ab78)
          .stroke(ink(0.5));
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + 0.3;
          g.moveTo(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6).lineTo(
            Math.cos(a) * r * 1.05,
            Math.sin(a) * r * 1.05,
          );
        }
        g.stroke(ink(0.45));
        detail.addChild(g);
        break;
      }
      default:
        break;
    }
    this.details.addChild(detail);

    const temple = this.board.temples.red === id ? "red" : this.board.temples.blue === id ? "blue" : null;
    if (temple) this.drawShrine(x, y, size, temple);
  }

  /**
   * The home shrine, seen from above like the rest of the board: a flat
   * inlaid stone with its owner's crest printed on it. Side-view scenery
   * (such as a torii gate) would read wrong on a top-down board.
   */
  private drawShrine(x: number, y: number, size: number, seat: "red" | "blue"): void {
    const color = teamColors(seat).main;
    const shrine = new Graphics();
    shrine.position.set(x, y);
    shrine.scale.set(size / 80);
    shrine
      .roundRect(-28, -28, 56, 56, 6)
      .fill({ color: print.colors.terrain.stone ?? print.colors.table, alpha: 0.55 })
      .stroke(ink(0.5));
    shrine.circle(0, 0, 20).fill({ color, alpha: 0.75 }).stroke(ink(0.6));
    shrine.circle(0, 0, 13).fill({ color: print.colors.snow }).stroke(ink(0.45));
    shrine.poly([0, -8, 8, 0, 0, 8, -8, 0]).fill({ color, alpha: 0.9 }).stroke(ink(0.4));
    this.details.addChild(shrine);
  }

  /** Redraws where the picked piece may go, and which cells the last move touched. */
  setHighlights(h: {
    selected: CellId | null;
    targets: Set<CellId>;
    revealTargets: Set<CellId>;
    spiritTargets: Set<CellId>;
    lastMove: { from: CellId; to: CellId } | null;
    choices?: Set<CellId>;
  }): void {
    const pos = (id: CellId) => {
      const cell = this.board.cells.find((c) => c.id === id);
      return cell ? this.layout.pos(cell) : null;
    };
    const size = this.layout.cellSize;
    this.lastMove.clear();
    for (const id of h.lastMove ? [h.lastMove.from, h.lastMove.to] : []) {
      const p = pos(id);
      if (p)
        this.cellShape(this.lastMove, p.x, p.y, 6).fill({
          color: print.colors.highlight.lastMove,
          alpha: 0.22,
        });
    }
    const g = this.highlights;
    g.clear();
    const key = print.colors.key;
    // The picked piece: a wash of color with ink corner marks, like a printer's registration marks.
    const pick = (id: CellId, color: number) => {
      const p = pos(id);
      if (!p) return;
      this.cellShape(g, p.x, p.y, 4).fill({ color, alpha: 0.28 });
      if (this.board.topology !== "square") {
        this.cellShape(g, p.x, p.y, 5).stroke({ width: size * 0.1, color: key });
        this.cellShape(g, p.x, p.y, 5).stroke({ width: size * 0.055, color });
        return;
      }
      const half = size / 2 - 3;
      const arm = size * 0.24;
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const) {
        const cx = p.x + sx * half,
          cy = p.y + sy * half;
        const path = () =>
          g
            .moveTo(cx, cy - sy * arm)
            .lineTo(cx, cy)
            .lineTo(cx - sx * arm, cy);
        path().stroke({ width: size * 0.11, color: key, cap: "round", join: "round" });
        path().stroke({ width: size * 0.06, color, cap: "round", join: "round" });
      }
    };
    // A square the piece may move to: an inked stepping stone ringed by carved dashes.
    const step = (id: CellId, color: number) => {
      const p = pos(id);
      if (!p) return;
      const r = size * 0.3;
      const dashes = 12;
      for (let i = 0; i < dashes; i++) {
        const a0 = (i / dashes) * Math.PI * 2;
        const a1 = a0 + (Math.PI * 2) / dashes / 2;
        g.moveTo(p.x + Math.cos(a0) * r, p.y + Math.sin(a0) * r).arc(p.x, p.y, r, a0, a1);
      }
      g.stroke({ width: size * 0.09, color: key, cap: "round" });
      for (let i = 0; i < dashes; i++) {
        const a0 = (i / dashes) * Math.PI * 2;
        const a1 = a0 + (Math.PI * 2) / dashes / 2;
        g.moveTo(p.x + Math.cos(a0) * r, p.y + Math.sin(a0) * r).arc(p.x, p.y, r, a0, a1);
      }
      g.stroke({ width: size * 0.05, color, cap: "round" });
      g.ellipse(p.x, p.y + size * 0.02, size * 0.13, size * 0.11).fill({ color: key });
      g.ellipse(p.x, p.y, size * 0.12, size * 0.1)
        .fill({ color })
        .stroke({ width: size * 0.025, color: key });
      g.ellipse(p.x - size * 0.035, p.y - size * 0.03, size * 0.04, size * 0.022).fill({
        color: 0xffffff,
        alpha: 0.45,
      });
    };
    if (h.selected) pick(h.selected, print.colors.highlight.selected);
    for (const id of h.choices ?? []) pick(id, print.colors.highlight.selected);
    for (const id of h.targets)
      step(id, h.revealTargets.has(id) ? print.colors.highlight.reveal : print.colors.highlight.target);
    for (const id of h.spiritTargets) step(id, print.colors.highlight.spirit);
  }

  destroy(): void {
    this.pulse?.kill();
    for (const loop of this.loops) loop.kill();
    this.node.destroy({ children: true });
  }
}
