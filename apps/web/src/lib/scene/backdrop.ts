import { Container, FillGradient, Graphics } from "pixi.js";
import { gsap } from "gsap";
import { print } from "./print";

/**
 * The world behind and in front of the board, printed as a landscape in the
 * manner of a woodblock print: a bokashi sky (a gradient wiped onto the block
 * by hand), a snow-capped mountain, banded clouds, pines and a sea of curling
 * wave crests in front. Each is its own layer, back to front. (The pointer
 * parallax was removed: Trevor found it disorienting.)
 *
 * In the finished game each layer is a painted or generated image; these
 * shapes stand in for them at the same depths.
 */
export interface Layer {
  node: Container;
  /** How far back the layer sits (0 is furthest). Kept for ordering; nothing moves with the pointer now. */
  depth: number;
  /** Whether it sits in front of the board. */
  front: boolean;
}

/** A small seeded random number generator, so the scenery keeps its shape on resize. */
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

const ink = () => ({
  width: print.style.line,
  color: print.colors.key,
  join: "round" as const,
  cap: "round" as const,
});

/** A banded cloud, as in Hiroshige: a flat strip with rounded ends and a few bumps. */
function cloud(scale: number): Graphics {
  const g = new Graphics();
  g.moveTo(-70, 8)
    .lineTo(60, 8)
    .arc(52, 0, 8, Math.PI / 2, -Math.PI / 2, true)
    .arc(30, -8, 14, 0, Math.PI, true)
    .arc(2, -12, 16, 0, Math.PI, true)
    .arc(-30, -6, 12, 0, Math.PI, true)
    .arc(-62, 0, 8, -Math.PI / 2, Math.PI / 2, true)
    .closePath()
    .fill(print.colors.cloud)
    .stroke(ink());
  g.moveTo(-50, 1)
    .lineTo(40, 1)
    .stroke({ ...ink(), width: print.style.line * 0.6 });
  g.scale.set(scale);
  return g;
}

function pine(g: Graphics, x: number, y: number, h: number): void {
  g.rect(x - h * 0.03, y - h * 0.5, h * 0.06, h * 0.5).fill(print.colors.key);
  for (let i = 0; i < 3; i++) {
    const w = h * (0.34 - i * 0.07);
    const cy = y - h * (0.42 + i * 0.22);
    g.ellipse(x + (i % 2 ? 4 : -4), cy, w, h * 0.09)
      .fill(print.colors.pine)
      .stroke(ink());
  }
}

/** A row of curling wave crests, the kind printed in white over blue. */
function crests(g: Graphics, width: number, y: number, size: number): void {
  for (let x = -size * 2; x < width + size * 2; x += size * 1.6) {
    g.moveTo(x, y)
      .quadraticCurveTo(x + size * 0.5, y - size * 0.9, x + size, y - size * 0.4)
      .quadraticCurveTo(x + size * 0.7, y - size * 0.35, x + size * 0.75, y - size * 0.1)
      .quadraticCurveTo(x + size * 0.4, y - size * 0.4, x, y)
      .fill(print.colors.foam)
      .stroke({ ...ink(), width: print.style.line * 0.7 });
  }
}

export function buildBackdrop(width: number, height: number, horizon: number, motion: boolean): Layer[] {
  const rand = seeded(7);
  const c = print.colors;
  const layers: Layer[] = [];
  const loop = (target: object, vars: gsap.TweenVars) => {
    if (motion) gsap.to(target, vars);
  };

  // Bokashi sky: dark at the top, fading into the paper.
  const sky = new Graphics();
  const gradient = new FillGradient({
    type: "linear",
    start: { x: 0, y: 0 },
    end: { x: 0, y: 1 },
    colorStops: [
      { offset: 0, color: c.skyTop },
      { offset: 0.45, color: c.sky },
      { offset: 1, color: c.sky },
    ],
    textureSpace: "local",
  });
  sky.rect(-60, -60, width + 120, height + 120).fill(gradient);
  layers.push({ node: sky, depth: 0, front: false });

  const sun = new Graphics();
  sun.circle(0, 0, Math.min(width, height) * 0.075).fill(c.sun);
  sun.position.set(width * 0.8, horizon * 0.42);
  layers.push({ node: sun, depth: 3, front: false });

  const mountain = new Graphics();
  const peakX = width * 0.32;
  const peakY = horizon * 0.22;
  const foot = width * 0.42;
  mountain
    .moveTo(peakX - foot, horizon + 30)
    .lineTo(peakX, peakY)
    .lineTo(peakX + foot, horizon + 30)
    .closePath()
    .fill(c.mountain)
    .stroke(ink());
  const capW = foot * 0.22;
  const capH = (horizon - peakY) * 0.22;
  mountain
    .moveTo(peakX - capW, peakY + capH)
    .lineTo(peakX, peakY)
    .lineTo(peakX + capW, peakY + capH)
    .lineTo(peakX + capW * 0.55, peakY + capH * 0.8)
    .lineTo(peakX + capW * 0.25, peakY + capH * 1.15)
    .lineTo(peakX - capW * 0.05, peakY + capH * 0.8)
    .lineTo(peakX - capW * 0.4, peakY + capH * 1.2)
    .lineTo(peakX - capW * 0.65, peakY + capH * 0.8)
    .closePath()
    .fill(c.snow)
    .stroke(ink());
  layers.push({ node: mountain, depth: 8, front: false });

  const clouds = new Container();
  for (let i = 0; i < 4; i++) {
    const cl = cloud(0.6 + rand() * 0.5);
    cl.position.set(rand() * width, horizon * (0.2 + rand() * 0.55));
    clouds.addChild(cl);
    // Clouds drift slowly and wrap around.
    const span = width + 240;
    loop(cl, {
      x: `+=${span}`,
      duration: span / (10 + rand() * 10),
      ease: "none",
      repeat: -1,
      modifiers: { x: (x: number) => ((((x + 120) % span) + span) % span) - 120 },
    });
  }
  layers.push({ node: clouds, depth: 12, front: false });

  const hills = new Graphics();
  hills.moveTo(-100, height + 100).lineTo(-100, horizon + 20);
  for (let x = -100; x <= width + 100; x += 80)
    hills.quadraticCurveTo(x + 40, horizon + 4 - rand() * 18, x + 80, horizon + 20);
  hills
    .lineTo(width + 100, height + 100)
    .closePath()
    .fill(c.hills)
    .stroke(ink());
  for (let i = 0; i < 7; i++) pine(hills, rand() * width, horizon + 24 + rand() * 6, 34 + rand() * 24);
  layers.push({ node: hills, depth: 18, front: false });

  // The sea in front of the board: a band of blue with rows of wave crests that roll sideways.
  const sea = new Container();
  const water = new Graphics();
  water
    .rect(-100, height - 30, width + 200, 60)
    .fill(c.sea)
    .stroke(ink());
  sea.addChild(water);
  for (let row = 0; row < 2; row++) {
    const crest = new Graphics();
    crests(crest, width + 120, height - 14 + row * 14, 12 - row * 2);
    crest.x = -60;
    sea.addChild(crest);
    loop(crest, {
      x: row ? -60 + 19 : -60 - 19,
      duration: 2.6 + row,
      yoyo: true,
      repeat: -1,
      ease: "sine.inOut",
    });
  }
  layers.push({ node: sea, depth: 30, front: true });

  return layers;
}

/** Stops every looping tween a backdrop started, before it is destroyed. */
export function stopBackdrop(layers: Layer[]): void {
  for (const layer of layers) {
    gsap.killTweensOf(layer.node);
    for (const child of layer.node.children) gsap.killTweensOf(child);
  }
}
