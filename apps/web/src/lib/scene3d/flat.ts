import {
  CanvasTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PlaneGeometry,
  SRGBColorSpace,
} from "three";

/**
 * Flat printed shapes in the Three.js scene, with the small part of the
 * PixiJS drawing API the scene's puppets and effects were written in
 * (containers with x, y, rotation, scale and alpha; graphics with circles,
 * ellipses, paths, fills and strokes). So the rigs, beats and effects keep
 * their code, GSAP tweens the same properties, and everything now lives in
 * one 3D scene with the garden.
 *
 * A `Graphics` draws its shapes with the browser's 2D canvas, which has the
 * same path model, into a texture on a flat plane. Only shapes that change
 * are redrawn, before the next frame. Units are board units with y down, as
 * in the SVG board; the scene places the whole flat world over the garden.
 *
 * Flat layers draw over the garden in the order of the tree (painter's
 * order), with `zIndex` sorting where a container asks for it, exactly as
 * PixiJS did.
 */

/** Something changed since the last frame (a move, a redraw), so the scene should draw again. */
let changed = true;
const dirty = new Set<Graphics>();
/** Canvas pixels per board unit; the scene sets it from the board's size on screen. */
let resolution = 4;

export function setFlatResolution(pixelsPerUnit: number): void {
  const next = Math.min(12, Math.max(1, pixelsPerUnit));
  if (Math.abs(next - resolution) < 0.25) return;
  resolution = next;
  for (const g of all) dirty.add(g);
  changed = true;
}

const all = new Set<Graphics>();

/** A 2D point backed by a Three.js vector (a position or a scale). */
class Point2 {
  constructor(private readonly target: { x: number; y: number }) {}
  get x(): number {
    return this.target.x;
  }
  set x(v: number) {
    if (this.target.x !== v) changed = true;
    this.target.x = v;
  }
  get y(): number {
    return this.target.y;
  }
  set y(v: number) {
    if (this.target.y !== v) changed = true;
    this.target.y = v;
  }
  set(x: number, y = x): void {
    this.x = x;
    this.y = y;
  }
}

export class Container {
  readonly object: Group = new Group();
  readonly children: Container[] = [];
  parent: Container | null = null;
  readonly position = new Point2(this.object.position);
  readonly scale = new Point2(this.object.scale);
  /** Kept for code that clears tweens on it; flat shapes do not skew. */
  readonly skew = { x: 0, y: 0 };
  zIndex = 0;
  sortableChildren = false;
  private ownAlpha = 1;
  destroyed = false;

  get x(): number {
    return this.position.x;
  }
  set x(v: number) {
    this.position.x = v;
  }
  get y(): number {
    return this.position.y;
  }
  set y(v: number) {
    this.position.y = v;
  }
  get rotation(): number {
    return this.object.rotation.z;
  }
  set rotation(v: number) {
    if (this.object.rotation.z !== v) changed = true;
    this.object.rotation.z = v;
  }
  get alpha(): number {
    return this.ownAlpha;
  }
  set alpha(v: number) {
    if (this.ownAlpha !== v) changed = true;
    this.ownAlpha = v;
  }
  get visible(): boolean {
    return this.object.visible;
  }
  set visible(v: boolean) {
    if (this.object.visible !== v) changed = true;
    this.object.visible = v;
  }

  addChild<T extends Container>(...children: T[]): T {
    for (const child of children) this.addChildAt(child, this.children.length);
    return children[0]!;
  }

  addChildAt<T extends Container>(child: T, index: number): T {
    child.parent?.removeChild(child);
    child.parent = this;
    this.children.splice(index, 0, child);
    this.object.add(child.object);
    changed = true;
    return child;
  }

  removeChild(child: Container): void {
    const i = this.children.indexOf(child);
    if (i < 0) return;
    this.children.splice(i, 1);
    this.object.remove(child.object);
    child.parent = null;
    changed = true;
  }

  /** Removes this from its parent and frees what it drew, children included. */
  destroy(_options?: { children?: boolean }): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.parent?.removeChild(this);
    for (const child of [...this.children]) child.destroy();
  }
}

type Color = number;
interface FillStyle {
  color: Color;
  alpha?: number;
}
interface StrokeStyle {
  width?: number;
  color?: Color;
  alpha?: number;
  cap?: CanvasLineCap;
  join?: CanvasLineJoin;
}
type Op =
  | { kind: "fill"; path: Path2D; style: FillStyle }
  | { kind: "stroke"; path: Path2D; style: StrokeStyle };

function rgba(color: Color, alpha = 1): string {
  return `rgb(${(color >> 16) & 255} ${(color >> 8) & 255} ${color & 255} / ${alpha})`;
}

export class Graphics extends Container {
  private ops: Op[] = [];
  private path = new Path2D();
  /** The current path was filled or stroked, so the next shape starts a new one. */
  private used = false;
  private cx = 0;
  private cy = 0;
  private box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  private pathBox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  private mesh: Mesh<PlaneGeometry, MeshBasicMaterial> | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private texture: CanvasTexture | null = null;

  constructor() {
    super();
    all.add(this);
  }

  private touch(...points: number[]): void {
    if (this.used) {
      this.path = new Path2D();
      this.pathBox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
      this.used = false;
    }
    for (let i = 0; i + 1 < points.length; i += 2) {
      const x = points[i]!;
      const y = points[i + 1]!;
      this.pathBox.minX = Math.min(this.pathBox.minX, x);
      this.pathBox.maxX = Math.max(this.pathBox.maxX, x);
      this.pathBox.minY = Math.min(this.pathBox.minY, y);
      this.pathBox.maxY = Math.max(this.pathBox.maxY, y);
    }
    dirty.add(this);
    changed = true;
  }

  moveTo(x: number, y: number): this {
    this.touch(x, y);
    this.path.moveTo(x, y);
    this.cx = x;
    this.cy = y;
    return this;
  }

  lineTo(x: number, y: number): this {
    this.touch(x, y);
    this.path.lineTo(x, y);
    this.cx = x;
    this.cy = y;
    return this;
  }

  quadraticCurveTo(qx: number, qy: number, x: number, y: number): this {
    this.touch(qx, qy, x, y);
    this.path.quadraticCurveTo(qx, qy, x, y);
    this.cx = x;
    this.cy = y;
    return this;
  }

  bezierCurveTo(ax: number, ay: number, bx: number, by: number, x: number, y: number): this {
    this.touch(ax, ay, bx, by, x, y);
    this.path.bezierCurveTo(ax, ay, bx, by, x, y);
    this.cx = x;
    this.cy = y;
    return this;
  }

  arc(x: number, y: number, r: number, start: number, end: number, counterclockwise = false): this {
    this.touch(x - r, y - r, x + r, y + r);
    this.path.arc(x, y, r, start, end, counterclockwise);
    this.cx = x + Math.cos(end) * r;
    this.cy = y + Math.sin(end) * r;
    return this;
  }

  closePath(): this {
    this.touch();
    this.path.closePath();
    return this;
  }

  circle(x: number, y: number, r: number): this {
    return this.ellipse(x, y, r, r);
  }

  ellipse(x: number, y: number, rx: number, ry: number): this {
    this.touch(x - rx, y - ry, x + rx, y + ry);
    this.path.moveTo(x + rx, y);
    this.path.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    this.path.closePath();
    return this;
  }

  rect(x: number, y: number, w: number, h: number): this {
    this.touch(x, y, x + w, y + h);
    this.path.rect(x, y, w, h);
    return this;
  }

  roundRect(x: number, y: number, w: number, h: number, r: number): this {
    this.touch(x, y, x + w, y + h);
    this.path.roundRect(x, y, w, h, r);
    return this;
  }

  poly(points: number[]): this {
    this.touch(...points);
    points.forEach((v, i) => {
      if (i % 2) return;
      if (i === 0) this.path.moveTo(v, points[1]!);
      else this.path.lineTo(v, points[i + 1]!);
    });
    this.path.closePath();
    return this;
  }

  fill(style: Color | FillStyle): this {
    const s = typeof style === "number" ? { color: style } : style;
    this.ops.push({ kind: "fill", path: this.path, style: s });
    this.grow(0);
    this.used = true;
    dirty.add(this);
    return this;
  }

  stroke(style: StrokeStyle): this {
    this.ops.push({ kind: "stroke", path: this.path, style });
    this.grow((style.width ?? 1) / 2 + 1);
    this.used = true;
    dirty.add(this);
    return this;
  }

  private grow(margin: number): void {
    const p = this.pathBox;
    if (!Number.isFinite(p.minX)) return;
    this.box.minX = Math.min(this.box.minX, p.minX - margin - 1);
    this.box.minY = Math.min(this.box.minY, p.minY - margin - 1);
    this.box.maxX = Math.max(this.box.maxX, p.maxX + margin + 1);
    this.box.maxY = Math.max(this.box.maxY, p.maxY + margin + 1);
  }

  clear(): this {
    this.ops = [];
    this.path = new Path2D();
    this.used = false;
    this.box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    this.pathBox = { ...this.box };
    dirty.add(this);
    changed = true;
    return this;
  }

  /** Draws the shapes into this graphic's texture. */
  redraw(): void {
    const b = this.box;
    if (!this.ops.length || !Number.isFinite(b.minX)) {
      if (this.mesh) this.mesh.visible = false;
      return;
    }
    const w = b.maxX - b.minX;
    const h = b.maxY - b.minY;
    // Very large shapes (the sand, wide washes) are drawn at lower detail to stay within texture limits.
    const k = Math.min(resolution, 4096 / Math.max(w, h));
    const pw = Math.max(1, Math.ceil(w * k));
    const ph = Math.max(1, Math.ceil(h * k));
    if (!this.canvas) this.canvas = document.createElement("canvas");
    const resized = this.canvas.width !== pw || this.canvas.height !== ph;
    if (resized) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    const g = this.canvas.getContext("2d")!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, pw, ph);
    g.setTransform(pw / w, 0, 0, ph / h, -b.minX * (pw / w), -b.minY * (ph / h));
    for (const op of this.ops) {
      if (op.kind === "fill") {
        g.fillStyle = rgba(op.style.color, op.style.alpha ?? 1);
        g.fill(op.path, "nonzero");
      } else {
        const s = op.style;
        g.strokeStyle = rgba(s.color ?? 0, s.alpha ?? 1);
        g.lineWidth = s.width ?? 1;
        g.lineCap = s.cap ?? "butt";
        g.lineJoin = s.join ?? "miter";
        g.stroke(op.path);
      }
    }
    if (!this.texture || resized) {
      this.texture?.dispose();
      this.texture = new CanvasTexture(this.canvas);
      this.texture.colorSpace = SRGBColorSpace;
      this.texture.flipY = false;
      if (this.mesh) this.mesh.material.map = this.texture;
    } else this.texture.needsUpdate = true;
    if (!this.mesh) {
      this.mesh = new Mesh(
        new PlaneGeometry(1, 1),
        new MeshBasicMaterial({
          map: this.texture,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: DoubleSide,
        }),
      );
      this.object.add(this.mesh);
    }
    this.mesh.visible = true;
    this.mesh.scale.set(w, h, 1);
    this.mesh.position.set(b.minX + w / 2, b.minY + h / 2, 0);
  }

  get drawn(): Mesh<PlaneGeometry, MeshBasicMaterial> | null {
    return this.mesh;
  }

  override destroy(options?: { children?: boolean }): void {
    if (this.destroyed) return;
    super.destroy(options);
    all.delete(this);
    dirty.delete(this);
    this.texture?.dispose();
    this.mesh?.geometry.dispose();
    this.mesh?.material.dispose();
    this.canvas = null;
  }
}

/**
 * Before a frame: redraws changed shapes, and sets the drawing order and
 * opacity of every flat shape. Returns true when anything changed since the
 * last frame, so a still scene need not be drawn again.
 */
export function flushFlat(root: Container, firstOrder = 100): boolean {
  for (const g of dirty) if (!g.destroyed) g.redraw();
  dirty.clear();
  let order = firstOrder;
  const visit = (node: Container, alpha: number) => {
    const a = alpha * node.alpha;
    if (node instanceof Graphics && node.drawn) {
      node.drawn.renderOrder = order++;
      node.drawn.material.opacity = a;
    }
    const kids = node.sortableChildren
      ? node.children
          .map((c, i) => [c, i] as const)
          .sort((p, q) => p[0].zIndex - q[0].zIndex || p[1] - q[1])
          .map(([c]) => c)
      : node.children;
    for (const child of kids) visit(child, a);
  };
  visit(root, 1);
  const was = changed;
  changed = false;
  return was;
}

/** Marks the flat world as changed, so the next frame is drawn. */
export function flatChanged(): void {
  changed = true;
}

export type { Object3D };
