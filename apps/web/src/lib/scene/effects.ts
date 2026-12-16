import { Container, Graphics } from "../scene3d/flat";
import { gsap } from "gsap";
import type { Seat } from "@game/rules";
import { print, teamColors } from "./print";

const team = (seat: Seat | null) =>
  seat === "red" || seat === "blue" ? teamColors(seat) : print.colors.spirit;
const ink = (scale = 1) => ({
  width: print.style.line * scale,
  color: print.colors.key,
  join: "round" as const,
  cap: "round" as const,
});

/**
 * Short effects that play once and clean up after themselves. Each one adds
 * its tweens to a timeline at a given time, so a beat can line them up with
 * the puppets (the smoke starts on the exact frame a hop lands).
 *
 * These are drawn in code as placeholders. The usual production route is a
 * hand-drawn frame-by-frame sprite sheet per effect (smoke, ink splash), which
 * slots in here as an AnimatedSprite without changing when or where it plays.
 */

const removeLater = (node: Container) => () => node.destroy({ children: true });

/** A smoke puff of round printed clouds, outlined by the key block, that swell and fade. */
export function smokePuff(
  layer: Container,
  x: number,
  y: number,
  size: number,
  tl: gsap.core.Timeline,
  at: number,
): void {
  const puff = new Container();
  puff.position.set(x, y);
  layer.addChild(puff);
  const count = 7;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const cloud = new Graphics();
    const r = size * (0.22 + Math.random() * 0.12);
    cloud.circle(0, 0, r).fill(print.colors.cloud).stroke(ink());
    cloud.scale.set(0.2);
    puff.addChild(cloud);
    const distance = size * (0.35 + Math.random() * 0.25);
    tl.to(cloud.scale, { x: 1, y: 1, duration: 0.35, ease: "back.out(2)" }, at);
    tl.to(
      cloud,
      {
        x: Math.cos(angle) * distance,
        y: Math.sin(angle) * distance - size * 0.15,
        duration: 0.6,
        ease: "power2.out",
      },
      at,
    );
    tl.to(cloud, { alpha: 0, duration: 0.35, ease: "power1.in" }, at + 0.4);
  }
  tl.call(removeLater(puff), [], at + 0.8);
}

/** A splash in the catcher's team color: a blob with flung droplets that fades. */
export function inkSplash(
  layer: Container,
  x: number,
  y: number,
  seat: Seat | null,
  size: number,
  tl: gsap.core.Timeline,
  at: number,
): void {
  const color = team(seat).main;
  const splash = new Graphics();
  splash.position.set(x, y);
  const points: number[] = [];
  const lobes = 11;
  for (let i = 0; i < lobes * 2; i++) {
    const angle = (i / (lobes * 2)) * Math.PI * 2;
    const r = size * (i % 2 ? 0.28 + Math.random() * 0.1 : 0.42 + Math.random() * 0.18);
    points.push(Math.cos(angle) * r, Math.sin(angle) * r * 0.55);
  }
  splash.poly(points).fill({ color, alpha: 0.85 });
  for (let i = 0; i < 6; i++) {
    const angle = Math.random() * Math.PI * 2;
    const d = size * (0.55 + Math.random() * 0.3);
    splash
      .circle(Math.cos(angle) * d, Math.sin(angle) * d * 0.55, 2 + Math.random() * 3)
      .fill({ color, alpha: 0.85 });
  }
  splash.scale.set(0.1);
  layer.addChildAt(splash, 0);
  tl.to(splash.scale, { x: 1, y: 1, duration: 0.18, ease: "power3.out" }, at);
  tl.to(splash, { alpha: 0, duration: 1.2, ease: "power1.in" }, at + 0.9);
  tl.call(removeLater(splash), [], at + 2.2);
}

function leafShape(color: number): Graphics {
  const leaf = new Graphics();
  leaf
    .moveTo(0, 7)
    .bezierCurveTo(-8, 0, -5, -10, 0, -12)
    .bezierCurveTo(5, -10, 8, 0, 0, 7)
    .fill(color)
    .stroke(ink(0.7));
  leaf.moveTo(0, 6).lineTo(0, -10).stroke(ink(0.5));
  return leaf;
}

/**
 * A caught piece turns into a leaf and flutters away: in the old tales a
 * tanuki's disguise ends with a leaf left behind.
 */
export function leafFlutter(
  layer: Container,
  x: number,
  y: number,
  tl: gsap.core.Timeline,
  at: number,
): void {
  const leaf = leafShape(print.colors.leaf);
  leaf.position.set(x, y);
  leaf.scale.set(0);
  layer.addChild(leaf);
  const drift = (Math.random() < 0.5 ? -1 : 1) * (60 + Math.random() * 40);
  tl.to(leaf.scale, { x: 1.4, y: 1.4, duration: 0.2, ease: "back.out(3)" }, at);
  tl.to(leaf, { y: y - 70, duration: 1.4, ease: "sine.out" }, at);
  tl.to(leaf, { x: x + drift, duration: 1.4, ease: "sine.inOut" }, at);
  tl.to(leaf, { rotation: drift > 0 ? 4 : -4, duration: 1.4, ease: "none" }, at);
  tl.to(leaf, { alpha: 0, duration: 0.5 }, at + 0.9);
  tl.call(removeLater(leaf), [], at + 1.5);
}

/** A shower of leaves in both team colors and green, for the end of a game. */
export function leafShower(
  layer: Container,
  width: number,
  top: number,
  height: number,
  seat: Seat | null,
  tl: gsap.core.Timeline,
  at: number,
): void {
  const colors = [print.colors.leaf, 0x9bbf5a, team(seat).main, 0xd9823b];
  for (let i = 0; i < 36; i++) {
    const leaf = leafShape(colors[i % colors.length] as number);
    const x = Math.random() * width;
    leaf.position.set(x, top - 20 - Math.random() * 60);
    leaf.rotation = Math.random() * Math.PI * 2;
    layer.addChild(leaf);
    const start = at + Math.random() * 0.8;
    const fall = 1.6 + Math.random() * 1.2;
    tl.to(leaf, { y: top + height * (0.6 + Math.random() * 0.4), duration: fall, ease: "sine.in" }, start);
    tl.to(
      leaf,
      {
        x: x + (Math.random() - 0.5) * 120,
        rotation: leaf.rotation + (Math.random() - 0.5) * 10,
        duration: fall,
        ease: "sine.inOut",
      },
      start,
    );
    tl.to(leaf, { alpha: 0, duration: 0.5 }, start + fall - 0.5);
    tl.call(removeLater(leaf), [], start + fall);
  }
}

/** A gust of wind: a few printed wind lines sweep across, used when a player has to pass. */
export function gust(
  layer: Container,
  x: number,
  y: number,
  width: number,
  tl: gsap.core.Timeline,
  at: number,
): void {
  for (let i = 0; i < 4; i++) {
    const stroke = new Graphics();
    const len = 40 + Math.random() * 50;
    stroke
      .moveTo(0, 0)
      .bezierCurveTo(len * 0.3, -8, len * 0.7, 8, len, 0)
      .stroke({ ...ink(1.2), alpha: 0.7 });
    stroke.position.set(x - width / 2 - len, y + (i - 1.5) * 18);
    stroke.alpha = 0;
    layer.addChild(stroke);
    const start = at + i * 0.07;
    tl.to(stroke, { alpha: 1, duration: 0.1 }, start);
    tl.to(stroke, { x: x + width / 2, duration: 0.5, ease: "power1.inOut" }, start);
    tl.to(stroke, { alpha: 0, duration: 0.15 }, start + 0.4);
    tl.call(removeLater(stroke), [], start + 0.6);
  }
}

/** A coin, red on one face and blue on the other, that spins and lands showing who goes first. */
export function coinFlip(
  layer: Container,
  x: number,
  y: number,
  size: number,
  winner: Seat,
  tl: gsap.core.Timeline,
  at: number,
): void {
  const coin = new Container();
  coin.position.set(x, y);
  layer.addChild(coin);
  const face = new Graphics();
  const draw = (seat: Seat) => {
    face.clear();
    face.circle(0, 0, size).fill(team(seat).main).stroke(ink(1.4));
    face.circle(0, 0, size * 0.62).stroke({ width: 3, color: print.colors.foam, alpha: 0.9 });
    // A square hole, like an old mon coin.
    face
      .rect(-size * 0.2, -size * 0.2, size * 0.4, size * 0.4)
      .fill(print.colors.foam)
      .stroke(ink());
  };
  draw(winner === "red" ? "blue" : "red");
  coin.addChild(face);
  coin.scale.set(0);
  // A slow, readable toss: it rises, turns over less and less often as it
  // falls, bounces once, and rests on the winner long enough to read.
  const spins = 9;
  const turns = Array.from({ length: spins }, (_, i) => 0.14 + (0.2 * i) / (spins - 1));
  const air = turns.reduce((a, b) => a + b, 0);
  const start = at + 0.35;
  tl.to(coin.scale, { x: 1, y: 1, duration: 0.4, ease: "back.out(2)" }, at);
  tl.to(coin, { y: y - size * 2.6, duration: air * 0.45, ease: "power2.out" }, start);
  tl.to(coin, { y, duration: air * 0.55, ease: "power2.in" }, start + air * 0.45);
  tl.to(coin, { y: y - size * 0.35, duration: 0.18, ease: "power1.out", yoyo: true, repeat: 1 }, start + air);
  let t = start;
  for (let i = 0; i < spins; i++) {
    const turn = turns[i] ?? 0.2;
    tl.to(face.scale, { x: 0, duration: turn / 2, ease: "sine.in" }, t);
    // Each half turn shows the other face; the last one lands on the winner.
    const showing: Seat = (spins - i) % 2 === 1 ? winner : winner === "red" ? "blue" : "red";
    tl.call(() => draw(showing), [], t + turn / 2);
    tl.to(face.scale, { x: 1, duration: turn / 2, ease: "sine.out" }, t + turn / 2);
    t += turn;
  }
  const end = start + air + 0.36;
  tl.to(coin.scale, { x: 1.25, y: 1.25, duration: 0.2, yoyo: true, repeat: 1 }, end);
  tl.to(coin, { alpha: 0, duration: 0.5 }, end + 1.3);
  tl.call(removeLater(coin), [], end + 1.9);
}

/** How long the coin toss holds the scene before play goes on, in seconds. */
export const COIN_FLIP_SECONDS = 3.9;
