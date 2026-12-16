import { seatAnimals } from "../seat-colors.svelte";
import { Container, Graphics } from "../scene3d/flat";
import { gsap } from "gsap";
import type { Piece } from "@game/rules";
import { print, teamColors } from "./print";

const ink = (scale = 1) => ({
  width: print.style.line * scale,
  color: print.colors.key,
  join: "round" as const,
  cap: "round" as const,
});

/**
 * A cutout puppet for one piece, built the way a Spine or Rive rig is built:
 * separate parts on a hierarchy of joints, each pivoting where it would bend.
 * Here the parts are flat printed shapes drawn in code; later each part
 * becomes a painted or generated image on the same joints, so the animation
 * code keeps working.
 *
 *   root            sits on the cell; moves across the board
 *   ├─ ground       a disc in the team color, flat on the tile; stays down during a hop
 *   └─ body         pivot at the feet: squash, stretch, lean and hop height
 *      ├─ tail      pivot at the base: wag
 *      ├─ torso
 *      ├─ scarf     team color, so seats read at a glance
 *      └─ head      pivot at the neck: nods and tilts
 *         ├─ ears   pivots at the base: twitches
 *         ├─ face
 *         ├─ eyes   their own part: blinks
 *         └─ crown  a Master's leaf (a tanuki's shapeshifting leaf)
 *
 * Red is the tanuki clan (round ears, dark eye mask), Blue the kitsune clan
 * (pointed ears, white muzzle). The Wind Spirit is a floating swirl.
 */
export class Puppet {
  readonly root = new Container();
  readonly ground = new Graphics();
  readonly body = new Container();
  readonly head = new Container();
  private readonly tail = new Graphics();
  private readonly eyes = new Graphics();
  private readonly ears: Graphics[] = [];
  private readonly mask = new Graphics();
  private idle: gsap.core.Timeline | null = null;
  private blinkCall: gsap.core.Tween | null = null;
  private eagerTween: gsap.core.Tween | null = null;
  private liftTween: gsap.core.Tween | null = null;

  constructor(
    readonly piece: Piece,
    /** Board units per cell: the puppet is drawn for an 80-unit cell and scaled to fit. */
    cellSize: number,
  ) {
    this.root.scale.set(cellSize / 80);
    this.root.addChild(this.ground, this.body);
    this.body.position.set(0, this.restY);
    if (piece.role === "spirit") this.drawSpirit();
    else
      this.drawCritter(
        piece.owner && seatAnimals[piece.owner] === "fox" ? "kitsune" : "tanuki",
        piece.role === "master",
      );
  }

  get id(): string {
    return this.piece.id;
  }

  private drawCritter(kind: "tanuki" | "kitsune", master: boolean): void {
    const c = print.colors;
    const team = teamColors(this.piece.owner === "blue" ? "blue" : "red");
    const s = master ? 1.18 : 1;
    const { fur, dark: furDark, belly } = kind === "tanuki" ? c.tanuki : c.kitsune;
    const PAPER = c.foam;

    // The ground: a disc in the team color, like the base of a game piece.
    this.ground
      .ellipse(0, 22, 25 * s, 8 * s)
      .fill(team.main)
      .stroke(ink(0.8));
    this.ground.ellipse(0, 22, 17 * s, 5 * s).fill(team.soft);

    const parts = new Container();
    parts.scale.set(s);
    parts.position.set(0, -22);
    this.body.addChild(parts);

    // Tail, pivoting at its base behind the body.
    this.tail.position.set(11, 14);
    if (kind === "tanuki") {
      this.tail.ellipse(10, -4, 12, 7.5).fill(fur).stroke(ink());
      this.tail.ellipse(6, -4, 2.2, 7).ellipse(13, -4, 2.2, 7).fill(furDark);
    } else {
      this.tail
        .moveTo(0, 0)
        .bezierCurveTo(14, 2, 25, -10, 18, -24)
        .bezierCurveTo(14, -11, 6, -7, 0, -6)
        .closePath()
        .fill(fur)
        .stroke(ink());
      this.tail
        .moveTo(13, -15)
        .quadraticCurveTo(21, -15, 18, -24)
        .quadraticCurveTo(13, -19, 13, -15)
        .fill(PAPER)
        .stroke(ink(0.7));
    }
    parts.addChild(this.tail);

    const torso = new Graphics();
    torso.ellipse(0, 8, 16, 15).fill(fur).stroke(ink());
    torso.ellipse(0, 11, 9.5, 10).fill(belly);
    parts.addChild(torso);

    const scarf = new Graphics();
    scarf
      .roundRect(-13, -6, 26, 7, 3.5)
      .moveTo(6, 0)
      .lineTo(13, 10)
      .lineTo(4, 8)
      .closePath()
      .fill(team.main)
      .stroke(ink(0.8));
    parts.addChild(scarf);

    // Head, pivoting at the neck.
    this.head.position.set(0, -8);
    parts.addChild(this.head);
    for (const side of [-1, 1]) {
      const ear = new Graphics();
      ear.position.set(side * 10, -18);
      if (kind === "tanuki") {
        ear.circle(0, -2, 6.5).fill(furDark).stroke(ink());
      } else {
        ear
          .moveTo(-6.5, 2)
          .lineTo(side * 2, -15)
          .lineTo(6.5, 2)
          .closePath()
          .fill(fur)
          .stroke(ink());
        ear
          .moveTo(-3, 0)
          .lineTo(side * 1.5, -8)
          .lineTo(3, 0)
          .closePath()
          .fill(furDark);
      }
      this.ears.push(ear);
      this.head.addChild(ear);
    }
    const face = new Graphics();
    face.ellipse(0, -9, 16, 13).fill(fur).stroke(ink());
    if (kind === "tanuki") {
      face.ellipse(-7, -9, 6.5, 5).ellipse(7, -9, 6.5, 5).fill(0x3b2b1f);
      face.ellipse(0, -2, 6, 4.5).fill(belly);
    } else {
      face.moveTo(-15, -6).quadraticCurveTo(0, 7, 15, -6).quadraticCurveTo(0, 2, -15, -6).fill(belly);
    }
    face.circle(0, -3, 2.2).fill(c.key);
    this.head.addChild(face);

    this.eyes.position.set(0, -10);
    this.eyes
      .circle(-7, 0, 2.4)
      .circle(7, 0, 2.4)
      .fill(kind === "tanuki" ? PAPER : c.key);
    this.head.addChild(this.eyes);

    // A Ninja's mask band, shown only to those allowed to know.
    this.mask.roundRect(-16, -15, 32, 6, 3).fill(print.colors.key);
    this.mask.visible = false;
    this.head.addChild(this.mask);

    if (master) {
      // The Master wears the shapeshifting leaf on its head.
      const leaf = new Graphics();
      leaf.position.set(0, -24);
      leaf.rotation = -0.25;
      leaf
        .moveTo(0, 6)
        .bezierCurveTo(-11, -2, -6, -14, 0, -16)
        .bezierCurveTo(6, -14, 11, -2, 0, 6)
        .fill(c.leaf)
        .stroke(ink(0.8));
      leaf.moveTo(-0.8, 5).lineTo(-0.8, -13).lineTo(0.8, -13).lineTo(0.8, 5).closePath().fill(0x4f7a2a);
      this.head.addChild(leaf);
    }
  }

  private drawSpirit(): void {
    const c = print.colors;
    this.ground.ellipse(0, 22, 18, 5).fill({ color: c.spirit.main, alpha: 0.35 });
    const wisp = new Graphics();
    wisp.circle(0, 0, 18).fill(c.spirit.soft).stroke(ink());
    wisp.circle(2, -1, 9).fill(0x8cc4ba);
    wisp.circle(3, -2, 4).fill(0xbfe0da);
    this.body.addChild(wisp);
    this.tail
      .moveTo(-12, 8)
      .bezierCurveTo(-22, 18, -30, 6, -40, 14)
      .bezierCurveTo(-30, 10, -22, 22, -12, 14)
      .closePath()
      .fill(0x8cc4ba)
      .stroke(ink(0.8));
    this.body.addChildAt(this.tail, 0);
  }

  /**
   * Stands the puppet up to face a camera tilted this far (radians) from
   * straight down. The ground disc stays flat on the board; everything above
   * it turns up about the feet, so hops still rise towards the top of the screen.
   */
  stand(radians: number): void {
    this.body.object.rotation.x = radians;
  }

  /** Shows or hides the Ninja mask band. */
  set masked(on: boolean) {
    this.mask.visible = on;
  }

  /** Breathing, a tail wag, ear twitches and blinks, all slightly out of step so pieces don't move in unison. */
  startIdle(): void {
    this.stopIdle();
    const phase = Math.random();
    const breathe = 1.7 + phase * 0.7;
    const tl = gsap.timeline({ repeat: -1, yoyo: true, delay: phase });
    if (this.piece.role === "spirit") {
      tl.to(this.body, { y: this.restY - 6, duration: breathe, ease: "sine.inOut" }, 0);
      tl.to(this.tail, { rotation: 0.25, duration: breathe * 0.8, ease: "sine.inOut" }, 0);
    } else {
      tl.to(this.body.scale, { y: 1.035, x: 0.985, duration: breathe, ease: "sine.inOut" }, 0);
      tl.to(this.tail, { rotation: 0.22, duration: breathe * 0.6, ease: "sine.inOut" }, 0);
      tl.to(this.head, { rotation: (phase - 0.5) * 0.14, duration: breathe * 1.3, ease: "sine.inOut" }, 0);
    }
    this.idle = tl;
    this.scheduleBlink();
  }

  stopIdle(): void {
    this.idle?.kill();
    this.idle = null;
    this.blinkCall?.kill();
    this.blinkCall = null;
  }

  private scheduleBlink(): void {
    this.blinkCall = gsap.delayedCall(1.5 + Math.random() * 3.5, () => {
      this.blink();
      if (Math.random() < 0.3) this.twitchEar();
      this.scheduleBlink();
    });
  }

  blink(): void {
    gsap.to(this.eyes.scale, { y: 0.1, duration: 0.06, yoyo: true, repeat: 1, ease: "power1.in" });
  }

  twitchEar(): void {
    const ear = this.ears[Math.floor(Math.random() * this.ears.length)];
    if (ear)
      gsap.to(ear, {
        rotation: 0.35 * (Math.random() < 0.5 ? -1 : 1),
        duration: 0.08,
        yoyo: true,
        repeat: 3,
      });
  }

  /** Pieces that can move now bob gently, as if eager to be picked. */
  set eager(on: boolean) {
    if (on === !!this.eagerTween) return;
    this.eagerTween?.kill();
    this.eagerTween = null;
    if (on) {
      this.eagerTween = gsap.to(this.head, {
        y: this.headY - 3,
        duration: 0.45,
        repeat: -1,
        yoyo: true,
        repeatDelay: 0.9,
        ease: "power2.out",
      });
    } else {
      gsap.to(this.head, { y: this.headY, duration: 0.2 });
    }
  }

  /** The picked piece lifts off the board, ready to hop. */
  set lifted(on: boolean) {
    this.liftTween?.kill();
    this.liftTween = gsap.to(this.body, {
      y: on ? this.restY - 10 : this.restY,
      duration: 0.25,
      ease: on ? "back.out(3)" : "power2.out",
    });
    gsap.to(this.ground.scale, { x: on ? 0.85 : 1, y: on ? 0.85 : 1, duration: 0.25 });
  }

  /** Where the head rests on its neck. */
  private get headY(): number {
    return this.piece.role === "spirit" ? 0 : -8;
  }

  /** Where the body rests: the feet on the ground for critters, floating for the spirit. */
  get restY(): number {
    return this.piece.role === "spirit" ? -4 : 22;
  }

  destroy(): void {
    this.stopIdle();
    this.eagerTween?.kill();
    this.liftTween?.kill();
    gsap.killTweensOf([
      this.root,
      this.root.scale,
      this.ground,
      this.ground.scale,
      this.body,
      this.body.scale,
      this.body.skew,
      this.head,
      this.eyes.scale,
      this.tail,
      ...this.ears,
    ]);
    this.root.destroy({ children: true });
  }
}
