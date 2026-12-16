import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  ShaderMaterial,
  Shape,
  ShapeGeometry,
  Vector2,
} from "three";
import { print } from "../scene/print";
import { seeded } from "./print3d";

/**
 * Koi that swim: each fish is a chain of joints that follows its head (each
 * joint keeps its distance from the one ahead), so the body bends through
 * turns the way a real fish does. A swimming wave runs from head to tail on
 * top of that, bigger when the fish is fast or turning. The head steers by a
 * slow wander, stays inside its swimming area, keeps apart from the others
 * and comes to food.
 *
 * The body is one ribbon of triangles along the spine, coloured by a small
 * shader with the koi's pattern (kohaku, tancho, ogon or showa) so the
 * pattern bends with the body. Fins are flat printed shapes.
 *
 * Lengths are in cells; the fish swim in the xz plane, under the water.
 */

export type KoiKind = "kohaku" | "tancho" | "ogon" | "showa";

const COLORS = { white: 0xfbf3e4, red: 0xc9452b, orange: 0xe0892f };

/** Where the koi may swim: an oval, in cells. */
export interface SwimArea {
  x: number;
  z: number;
  rx: number;
  rz: number;
}

const JOINTS = 12;

const KINDS: KoiKind[] = ["kohaku", "tancho", "ogon", "showa"];

function koiMaterial(kind: KoiKind, seed: number): ShaderMaterial {
  return new ShaderMaterial({
    side: DoubleSide,
    uniforms: {
      uW: { value: new Color(kind === "ogon" ? COLORS.orange : COLORS.white) },
      uR: { value: new Color(COLORS.red) },
      uK: { value: new Color(print.colors.key) },
      uSeed: { value: seed },
      uKind: { value: KINDS.indexOf(kind) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uW, uR, uK;
      uniform float uSeed, uKind;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float cut(float x, float t) { float f = fwidth(x); return smoothstep(t - f, t + f, x); }
      void main() {
        vec3 col = uW;
        vec2 p = vec2(vUv.x * 5.0, vUv.y * 2.2) + uSeed;
        float n = noise(p) * 0.7 + noise(p * 2.3) * 0.3;
        if (uKind < 0.5) col = mix(col, uR, cut(n, 0.52) * step(0.06, vUv.x) * (1.0 - step(0.82, vUv.x)));
        else if (uKind < 1.5) col = mix(col, uR, 1.0 - cut(length((vUv - vec2(0.14, 0.5)) * vec2(1.6, 1.0)), 0.22));
        else if (uKind > 2.5) { col = mix(col, uR, cut(n, 0.55)); col = mix(col, uK, cut(noise(p * 1.7 + 7.0), 0.66)); }
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** A flat fin from quadratic curves (start point, then control and end pairs), pointing along +x. */
function finShape(points: number[]): ShapeGeometry {
  const s = new Shape();
  s.moveTo(points[0]!, points[1]!);
  for (let i = 2; i + 3 < points.length; i += 4)
    s.quadraticCurveTo(points[i]!, points[i + 1]!, points[i + 2]!, points[i + 3]!);
  const g = new ShapeGeometry(s, 8);
  g.rotateX(-Math.PI / 2);
  return g;
}

const TAIL = finShape([
  0, 0, 0.1, 0.02, 0.2, 0.11, 0.15, 0.03, 0.15, 0, 0.15, -0.03, 0.2, -0.11, 0.1, -0.02, 0, 0,
]);
const PECTORAL = finShape([0, 0, 0.05, 0.06, 0.13, 0.05, 0.11, 0.0, 0, 0]);
const finMaterial = new MeshBasicMaterial({
  color: COLORS.white,
  transparent: true,
  opacity: 0.8,
  side: DoubleSide,
});

function angleDiff(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

function mixAngle(a: number, b: number, t: number): number {
  return a + angleDiff(b, a) * t;
}

function ribbon(): BufferGeometry {
  const g = new BufferGeometry();
  const verts = 2 * JOINTS + 1;
  g.setAttribute("position", new BufferAttribute(new Float32Array(verts * 3), 3));
  const uv = new Float32Array(verts * 2);
  for (let k = 0; k < JOINTS; k++) {
    const t = k / (JOINTS - 1);
    uv.set([t, 0, t, 1], k * 4);
  }
  uv.set([-0.04, 0.5], 2 * JOINTS * 2);
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  const index: number[] = [];
  for (let k = 0; k < JOINTS - 1; k++) {
    const a = 2 * k;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  index.push(2 * JOINTS, 0, 1);
  g.setIndex(index);
  return g;
}

export interface Food {
  x: number;
  z: number;
  until: number;
}

export class Koi {
  readonly group = new Group();
  food: Food | null = null;
  readonly random: () => number;
  private heading: number;
  private speed: number;
  private phase: number;
  private readonly wobble: number;
  private readonly gap: number;
  /** Where each joint is. */
  private readonly spine: Vector2[];
  /** Each joint with the swimming wave added. */
  private readonly drawn: Vector2[];
  private readonly body: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly outline: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly tail: Mesh;
  private readonly finLeft: Mesh;
  private readonly finRight: Mesh;

  constructor(
    index: number,
    kind: KoiKind,
    /** Length in cells. */
    private readonly length: number,
    area: SwimArea,
    ink: MeshBasicMaterial,
    finInk: MeshBasicMaterial,
  ) {
    const r = seeded(100 + index * 17);
    this.random = r;
    this.gap = length / (JOINTS - 1);
    this.heading = r() * Math.PI * 2;
    this.speed = this.cruise(0);
    this.phase = r() * 6;
    this.wobble = r() * 10;
    const x = area.x + (r() - 0.5) * area.rx * 1.2;
    const z = area.z + (r() - 0.5) * area.rz * 0.9;
    this.spine = Array.from(
      { length: JOINTS },
      (_, k) =>
        new Vector2(x - Math.cos(this.heading) * k * this.gap, z - Math.sin(this.heading) * k * this.gap),
    );
    this.drawn = this.spine.map((v) => v.clone());
    this.body = new Mesh(ribbon(), koiMaterial(kind, r() * 50));
    this.outline = new Mesh(ribbon(), ink);
    this.outline.position.y = -0.012;
    this.tail = new Mesh(TAIL, finMaterial);
    const tailInk = new Mesh(TAIL, finInk);
    tailInk.scale.set(1.12, 1, 1.25);
    tailInk.position.y = -0.004;
    this.tail.add(tailInk);
    this.finLeft = new Mesh(PECTORAL, finMaterial);
    this.finRight = new Mesh(PECTORAL, finMaterial);
    for (const m of [this.tail, this.finLeft, this.finRight]) m.position.y = -0.006;
    this.group.add(this.outline, this.body, this.tail, this.finLeft, this.finRight);
  }

  /** Cruising speed, in cells a second, which drifts gently over time. */
  private cruise(time: number): number {
    return (this.length / 1.2) * (0.32 + 0.12 * Math.sin(time * 0.5 + (this.wobble ?? 0)));
  }

  private width(t: number): number {
    const w = this.length * 0.13;
    if (t < 0.22) return w * (0.72 + 0.28 * Math.sin((t / 0.22) * Math.PI * 0.5));
    return w * (0.18 + 0.82 * Math.pow(1 - (t - 0.22) / 0.78, 1.25));
  }

  get head(): Vector2 {
    return this.drawn[0]!;
  }

  /** Moves the fish on by `dt` seconds. Returns true when it kissed the surface (for a ripple). */
  update(dt: number, time: number, area: SwimArea, school: readonly Koi[]): boolean {
    const head = this.spine[0]!;
    const k = this.length / 1.2;
    // Steering: a slow wander, stay inside the area, keep apart, come to food.
    let want =
      this.heading +
      Math.sin(time * 0.37 + this.wobble) * 0.9 +
      Math.sin(time * 0.11 + this.wobble * 2) * 0.6;
    const qx = (head.x - area.x) / area.rx;
    const qz = (head.y - area.z) / area.rz;
    const out = Math.hypot(qx, qz);
    if (out > 0.62) {
      const home = Math.atan2(area.z - head.y, area.x - head.x);
      want = mixAngle(want, home, Math.min(1, (out - 0.62) * 4));
    }
    for (const other of school) {
      if (other === this) continue;
      const o = other.spine[0]!;
      const dx = head.x - o.x;
      const dz = head.y - o.y;
      const d = Math.hypot(dx, dz);
      const apart = 0.8 * k;
      if (d < apart) want = mixAngle(want, Math.atan2(dz, dx), 0.5 * (1 - d / apart));
    }
    let burst = 0;
    if (this.food && time < this.food.until) {
      const dx = this.food.x - head.x;
      const dz = this.food.z - head.y;
      want = Math.atan2(dz, dx);
      burst = Math.hypot(dx, dz) > 0.25 * k ? 1 : 0.2;
    }
    const turn = angleDiff(want, this.heading);
    const maxTurn = (1.4 + burst * 1.6) * dt;
    this.heading += Math.max(-maxTurn, Math.min(maxTurn, turn));
    const target = this.cruise(time) + burst * 0.45 * k;
    this.speed += (target - this.speed) * Math.min(1, dt * 1.5);
    head.x += Math.cos(this.heading) * this.speed * dt;
    head.y += Math.sin(this.heading) * this.speed * dt;
    // Follow the leader: each joint keeps its distance from the one ahead.
    for (let j = 1; j < JOINTS; j++) {
      const a = this.spine[j - 1]!;
      const b = this.spine[j]!;
      const dx = b.x - a.x;
      const dz = b.y - a.y;
      const d = Math.hypot(dx, dz) || 1;
      b.set(a.x + (dx / d) * this.gap, a.y + (dz / d) * this.gap);
    }
    // The swimming wave travels from head to tail, bigger when faster or turning.
    const pace = Math.min(1, this.speed / (0.8 * k));
    this.phase += dt * (3.2 + 9 * pace + Math.abs(turn) * 2);
    const amp = this.length * (0.045 + 0.06 * pace);
    for (let j = 0; j < JOINTS; j++) {
      const t = j / (JOINTS - 1);
      const [fx, fz] = this.forward(this.spine, j);
      const off = amp * Math.pow(t, 1.4) * Math.sin(this.phase - t * 5.5);
      this.drawn[j]!.set(this.spine[j]!.x - fz * off, this.spine[j]!.y + fx * off);
    }
    this.build(this.body.geometry, 0);
    this.build(this.outline.geometry, this.length * 0.022);
    this.placeFins(pace);
    return this.random() < dt * 0.12;
  }

  /** The direction the body points at joint j (towards the head). */
  private forward(points: Vector2[], j: number): [number, number] {
    const a = points[Math.max(0, j - 1)]!;
    const b = points[Math.min(JOINTS - 1, j + 1)]!;
    const fx = a.x - b.x;
    const fz = a.y - b.y;
    const l = Math.hypot(fx, fz) || 1;
    return [fx / l, fz / l];
  }

  private build(geometry: BufferGeometry, grow: number): void {
    const attribute = geometry.getAttribute("position") as BufferAttribute;
    const pos = attribute.array as Float32Array;
    for (let j = 0; j < JOINTS; j++) {
      const [fx, fz] = this.forward(this.drawn, j);
      const w = this.width(j / (JOINTS - 1)) + grow;
      const p = this.drawn[j]!;
      pos.set([p.x - fz * w, 0, p.y + fx * w, p.x + fz * w, 0, p.y - fx * w], j * 6);
    }
    const [fx, fz] = this.forward(this.drawn, 0);
    const tip = this.length * 0.07 + grow;
    const h = this.drawn[0]!;
    pos.set([h.x + fx * tip, 0, h.y + fz * tip], 2 * JOINTS * 3);
    attribute.needsUpdate = true;
    geometry.computeBoundingSphere();
  }

  private placeFins(pace: number): void {
    const s = this.length / 0.9;
    const tailA = this.drawn[JOINTS - 2]!;
    const tailB = this.drawn[JOINTS - 1]!;
    let bx = tailB.x - tailA.x;
    let bz = tailB.y - tailA.y;
    const bl = Math.hypot(bx, bz) || 1;
    bx /= bl;
    bz /= bl;
    this.tail.position.x = tailB.x - bx * 0.02 * s;
    this.tail.position.z = tailB.y - bz * 0.02 * s;
    this.tail.rotation.y = Math.atan2(-bz, bx) + Math.sin(this.phase - 5.8) * 0.35 * (0.4 + pace);
    this.tail.scale.set(s, 1, s * (1 + 0.15 * Math.sin(this.phase * 2)));
    const a = this.drawn[2]!;
    const b = this.drawn[3]!;
    let px = b.x - a.x;
    let pz = b.y - a.y;
    const pl = Math.hypot(px, pz) || 1;
    px /= pl;
    pz /= pl;
    const back = Math.atan2(-pz, px);
    const flap = 0.25 * Math.sin(this.phase * 0.7) + (1 - pace) * 0.3;
    const w = this.width(2 / (JOINTS - 1)) * 0.85;
    this.finLeft.position.set(a.x - pz * w, -0.006, a.y + px * w);
    this.finRight.position.set(a.x + pz * w, -0.006, a.y - px * w);
    this.finLeft.rotation.y = back - 0.9 - flap;
    this.finRight.rotation.y = back + 0.9 + flap;
    this.finLeft.scale.set(s, 1, s);
    this.finRight.scale.set(s, 1, -s);
  }

  dispose(): void {
    this.body.geometry.dispose();
    this.body.material.dispose();
    this.outline.geometry.dispose();
  }
}

export { KINDS as KOI_KINDS };
