import { Application, Container } from "pixi.js";
import { gsap } from "gsap";
import type { BoardDefinition, CellId, GameEvent, Piece, PieceId } from "@game/rules";
import { animationStarted } from "./activity";
import { BEAT_SECONDS, type Beat, catchUpSpeed, planBeats } from "./beats";
import { BoardView } from "./board";
import { COIN_FLIP_SECONDS, coinFlip, gust, inkSplash, leafFlutter, leafShower, smokePuff } from "./effects";
import { type BoardLayout, boardLayout } from "./layout";
import { type PrintStyleId, print, setPrintStyle } from "./print";
import { PrintFilter } from "./print-filter";
import { Puppet } from "./puppet";

export interface Highlights {
  selected: CellId | null;
  targets: Set<CellId>;
  revealTargets: Set<CellId>;
  spiritTargets: Set<CellId>;
  clickable: Set<CellId>;
  /** Pieces to pick between, ringed like a selected piece. */
  choices?: Set<CellId>;
  lastMove: { from: CellId; to: CellId } | null;
}

/** Where the SVG board sits inside the scene's canvas, in CSS pixels, and its viewBox. */
export interface Frame {
  left: number;
  top: number;
  width: number;
  viewBox: { x: number; y: number; width: number; height: number };
}

/** The screen's pixel ratio, up to 4 (past that, extra pixels cost more than they show). */
function pixelRatio(): number {
  return Math.min(4, window.devicePixelRatio || 1);
}

/**
 * The animated scene: a PixiJS stage with the printed landscape, the board
 * and the piece puppets, acting out what the rules engine reports. Everything
 * is drawn as a clean flat woodblock print; the print style's look (held
 * frames, block drift, wood grain, paper) is post-processing on top.
 *
 * The scene never decides anything about the game. The game state changes at
 * once; the scene receives the new pieces plus the events that led there,
 * plays those events as beats in order, then settles every puppet on the cell
 * the state says. If moves arrive faster than they can be acted (a quick
 * computer opponent, a replay at speed), the scene plays faster to catch up.
 */
export class StoryScene {
  private readonly app = new Application();
  private readonly world = new Container();
  private readonly boardLayer = new Container();
  private readonly pieceLayer = new Container();
  private readonly effectLayer = new Container();
  private readonly printFilter = new PrintFilter();
  private board: BoardView | null = null;
  private layout: BoardLayout | null = null;
  private boardDef: BoardDefinition | null = null;
  private upsideDown = false;
  private readonly puppets = new Map<PieceId, Puppet>();
  private queue: Promise<void> = Promise.resolve();
  private secondsQueued = 0;
  private host: HTMLElement | null = null;
  private highlights: Highlights | null = null;
  private masked: readonly PieceId[] = [];
  private dragged: Puppet | null = null;
  private dropTimer = 0;
  private destroyed = false;
  private ratioQuery: MediaQueryList | null = null;
  /** Timelines still acting something out, stopped when the scene or its board goes away. */
  private running = new Map<gsap.core.Timeline, () => void>();
  /** Animations queued or playing, so the game can wait until the board is quiet (see activity.ts). */
  private readonly inFlight = new Set<() => void>();

  private constructor(private motion: boolean) {}

  /** Starts a scene inside the host element, or returns null if this browser can't draw it (no WebGL). */
  static async create(host: HTMLElement, motion: boolean): Promise<StoryScene | null> {
    const scene = new StoryScene(motion);
    try {
      await scene.app.init({
        // WebGL, because the print filter is written in GLSL. A WebGPU version would need the filter in WGSL too.
        preference: "webgl",
        resizeTo: host,
        backgroundAlpha: 0,
        antialias: true,
        resolution: pixelRatio(),
        autoDensity: true,
      });
    } catch (error) {
      console.warn("The animated scene could not start; showing the plain board.", error);
      return null;
    }
    scene.mount(host);
    return scene;
  }

  private mount(host: HTMLElement): void {
    this.host = host;
    const canvas = this.app.canvas;
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.position = "absolute";
    canvas.style.inset = "0";
    // Over the Three.js garden, under the SVG click layer.
    canvas.style.zIndex = "1";
    host.prepend(canvas);

    this.pieceLayer.sortableChildren = true;
    this.world.addChild(this.boardLayer, this.pieceLayer, this.effectLayer);
    this.app.stage.addChild(this.world);
    this.printFilter.density = this.app.renderer.resolution;
    this.app.stage.filters = [this.printFilter];
    this.applyStyle();

    this.app.ticker.add(this.tick);
    this.watchPixelRatio();
  }

  /**
   * Browser zoom, or moving the window to another screen, changes the pixel
   * ratio after the scene started. Follow it, or the scene is drawn for the old
   * ratio and stretched, which looks soft.
   */
  private watchPixelRatio = (): void => {
    if (this.destroyed) return;
    const ratio = pixelRatio();
    if (this.app.renderer.resolution !== ratio) {
      this.app.renderer.resolution = ratio;
      this.printFilter.density = ratio;
      this.app.resize();
    }
    this.ratioQuery?.removeEventListener("change", this.watchPixelRatio);
    this.ratioQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    this.ratioQuery.addEventListener("change", this.watchPixelRatio, { once: true });
  };

  private tick = (): void => {
    this.printFilter.time = performance.now() / 1000;
    // No parallax: the scene stays still under the pointer, lined up with the click layer.
    // Nearer pieces (lower on screen) draw in front.
    for (const puppet of this.puppets.values())
      puppet.root.zIndex = puppet === this.dragged ? Number.MAX_SAFE_INTEGER : puppet.root.y;
  };

  /** Lines the scene up with the SVG board on top of it, so clicks land on the right cell. */
  setFrame(frame: Frame): void {
    // The host may have changed size without the window resizing (for example when the stage gains its padding).
    this.app.resize();
    const scale = frame.width / frame.viewBox.width;
    this.world.scale.set(scale);
    this.world.position.set(frame.left - frame.viewBox.x * scale, frame.top - frame.viewBox.y * scale);
  }

  setBoard(board: BoardDefinition, upsideDown = false): void {
    if (this.boardDef === board && this.upsideDown === upsideDown) return;
    this.boardDef = board;
    this.upsideDown = upsideDown;
    this.stopRunning();
    this.board?.destroy();
    this.layout = boardLayout(board, upsideDown);
    this.board = new BoardView(board, this.layout, this.motion);
    this.boardLayer.addChild(this.board.node);
    for (const puppet of this.puppets.values()) puppet.destroy();
    this.puppets.clear();
    if (this.highlights) this.setHighlights(this.highlights);
  }

  setHighlights(h: Highlights): void {
    this.highlights = h;
    this.board?.setHighlights(h);
    for (const puppet of this.puppets.values()) {
      puppet.eager = this.motion && h.clickable.has(puppet.piece.cell) && h.selected === null;
      puppet.lifted = h.selected === puppet.piece.cell;
    }
  }

  /**
   * The game moved on: act out the events, then settle on the new pieces.
   * Pass no events to jump straight to a position (a new game, a replay jump).
   */
  update(pieces: Piece[], events: readonly GameEvent[], masked: readonly PieceId[]): void {
    window.clearTimeout(this.dropTimer);
    const beats = this.motion ? planBeats(events) : [];
    const seconds = beats.reduce((sum, b) => sum + BEAT_SECONDS[b.kind], 0);
    this.secondsQueued += seconds;
    const finished = beats.length ? animationStarted() : null;
    if (finished) this.inFlight.add(finished);
    this.queue = this.queue
      .then(async () => {
        if (this.destroyed) return;
        if (this.puppets.size === 0) this.settle(pieces, masked, false);
        if (beats.length) await this.perform(beats);
        if (!this.destroyed) this.settle(pieces, masked, true);
      })
      .catch((error: unknown) => console.warn("Scene beat failed", error))
      .finally(() => {
        this.secondsQueued = Math.max(0, this.secondsQueued - seconds);
        if (finished) {
          this.inFlight.delete(finished);
          finished();
        }
      });
  }

  /**
   * A piece being dragged follows the pointer (`at`, in board units). When it
   * is let go off a square it can reach, it slides home. When it is let go on
   * one, it stays where it landed: the move that follows hops it the last bit
   * of the way.
   */
  dragPiece(cell: CellId, at: { x: number; y: number } | null, dropped = false): void {
    const puppet = [...this.puppets.values()].find((p) => p.piece.cell === cell);
    if (!puppet) return;
    if (at) {
      if (this.dragged !== puppet) {
        this.dragged = puppet;
        puppet.stopIdle();
        gsap.killTweensOf(puppet.root);
      }
      puppet.root.position.set(at.x, at.y);
      return;
    }
    this.dragged = null;
    const goHome = () => {
      const home = this.cellPos(puppet.piece.cell);
      if (home) gsap.to(puppet.root, { x: home.x, y: home.y, duration: 0.25, ease: "power2.out" });
      if (this.motion) puppet.startIdle();
    };
    window.clearTimeout(this.dropTimer);
    if (!dropped) goHome();
    // If no move follows (for example a card still has to be picked), it goes home after a moment.
    else this.dropTimer = window.setTimeout(goHome, 1500);
  }

  private cellPos(id: CellId): { x: number; y: number } | null {
    const cell = this.boardDef?.cells.find((c) => c.id === id);
    return cell && this.layout ? this.layout.pos(cell) : null;
  }

  /** Makes the puppets match the pieces: new ones pop in, missing ones fade out, any strays slide home. */
  private settle(pieces: Piece[], masked: readonly PieceId[], animate: boolean): void {
    if (!this.layout) return;
    this.masked = masked;
    const seen = new Set<PieceId>();
    for (const piece of pieces) {
      seen.add(piece.id);
      const pos = this.cellPos(piece.cell);
      if (!pos) continue;
      let puppet = this.puppets.get(piece.id);
      if (puppet && (puppet.piece.role !== piece.role || puppet.piece.owner !== piece.owner)) {
        puppet.destroy();
        puppet = undefined;
      }
      if (!puppet) {
        puppet = new Puppet({ ...piece }, this.layout.cellSize);
        puppet.root.position.set(pos.x, pos.y);
        this.pieceLayer.addChild(puppet.root);
        this.puppets.set(piece.id, puppet);
        if (animate && this.motion) {
          const scale = puppet.root.scale.x;
          puppet.root.scale.set(0);
          gsap.to(puppet.root.scale, { x: scale, y: scale, duration: 0.35, ease: "back.out(2)" });
        }
        if (this.motion) puppet.startIdle();
      } else if (puppet.root.x !== pos.x || puppet.root.y !== pos.y) {
        if (animate && this.motion)
          gsap.to(puppet.root, { x: pos.x, y: pos.y, duration: 0.25, ease: "power2.out" });
        else puppet.root.position.set(pos.x, pos.y);
      }
      puppet.piece.cell = piece.cell;
      puppet.masked = masked.includes(piece.id);
    }
    for (const [id, puppet] of this.puppets) {
      if (seen.has(id)) continue;
      this.puppets.delete(id);
      if (animate && this.motion)
        gsap.to(puppet.root, { alpha: 0, duration: 0.25, onComplete: () => puppet.destroy() });
      else puppet.destroy();
    }
    if (this.highlights) this.setHighlights(this.highlights);
  }

  private perform(beats: Beat[]): Promise<void> {
    const tl = gsap.timeline({ paused: true });
    let at = 0;
    for (const beat of beats) at = this.addBeat(tl, beat, at);
    tl.timeScale(catchUpSpeed(this.secondsQueued - tl.duration()));
    return new Promise((resolve) => {
      this.running.set(tl, resolve);
      tl.eventCallback("onComplete", () => {
        this.running.delete(tl);
        resolve();
      });
      tl.play();
    });
  }

  /** Stops every timeline still playing, so none of them touches a piece that is about to be destroyed. */
  private stopRunning(): void {
    const stopped = [...this.running];
    this.running.clear();
    for (const [tl, finished] of stopped) {
      tl.kill();
      finished();
    }
  }

  /** Adds one beat to the timeline at a time, and returns when the next beat may start. */
  private addBeat(tl: gsap.core.Timeline, beat: Beat, at: number): number {
    const size = this.layout?.cellSize ?? 80;
    switch (beat.kind) {
      case "coin-flip": {
        const { minX, maxX, minY, maxY } = this.layout ?? { minX: 0, maxX: 0, minY: 0, maxY: 0 };
        coinFlip(this.effectLayer, (minX + maxX) / 2, (minY + maxY) / 2, size * 0.4, beat.winner, tl, at);
        return at + COIN_FLIP_SECONDS;
      }
      case "hop": {
        const mover = this.puppets.get(beat.piece);
        const to = this.cellPos(beat.to);
        if (!mover || !to) return at;
        const caught = beat.catches ? this.puppets.get(beat.catches) : undefined;
        if (caught) this.puppets.delete(caught.id);
        mover.piece.cell = beat.to;
        return this.hop(tl, mover, to, at, caught);
      }
      case "swap": {
        const spirit = this.puppets.get(beat.spirit);
        const student = this.puppets.get(beat.student);
        const spiritTo = this.cellPos(beat.spiritTo);
        const studentTo = this.cellPos(beat.studentTo);
        if (!spirit || !student || !spiritTo || !studentTo) return at;
        spirit.piece.cell = beat.spiritTo;
        student.piece.cell = beat.studentTo;
        gust(
          this.effectLayer,
          (spiritTo.x + studentTo.x) / 2,
          (spiritTo.y + studentTo.y) / 2,
          size * 1.5,
          tl,
          at,
        );
        const end = this.hop(tl, spirit, spiritTo, at, undefined, 0.5);
        this.hop(tl, student, studentTo, at + 0.1, undefined, 0.8);
        return end;
      }
      case "caught": {
        const puppet = this.puppets.get(beat.piece);
        const pos = this.cellPos(beat.at);
        if (!puppet || !pos) return at;
        this.puppets.delete(puppet.id);
        this.catchPuppet(tl, puppet, pos, null, at);
        return at + 0.6;
      }
      case "reveal": {
        const puppet = this.puppets.get(beat.piece);
        if (!puppet) return at;
        smokePuff(this.effectLayer, puppet.root.x, puppet.root.y, size * 0.7, tl, at);
        tl.call(() => (puppet.masked = true), [], at + 0.2);
        tl.to(puppet.body.scale, { x: 1.2, y: 0.85, duration: 0.12, yoyo: true, repeat: 1 }, at + 0.2);
        return at + 0.9;
      }
      case "pass": {
        const { minX, maxX, minY, maxY } = this.layout ?? { minX: 0, maxX: 0, minY: 0, maxY: 0 };
        gust(this.effectLayer, (minX + maxX) / 2, (minY + maxY) / 2, maxX - minX, tl, at);
        return at + 0.6;
      }
      case "victory": {
        const winners = [...this.puppets.values()].filter(
          (p) => beat.winner && p.piece.owner === beat.winner,
        );
        winners.forEach((p, i) => {
          const start = at + 0.2 + i * 0.12;
          tl.to(
            p.body,
            { y: p.restY - 26, duration: 0.25, ease: "power2.out", yoyo: true, repeat: 3, repeatDelay: 0.05 },
            start,
          );
          tl.to(
            p.body.scale,
            { x: 0.9, y: 1.12, duration: 0.25, yoyo: true, repeat: 3, repeatDelay: 0.05 },
            start,
          );
        });
        const { minX, maxX, minY, maxY } = this.layout ?? { minX: 0, maxX: 0, minY: 0, maxY: 0 };
        const shower = new Container();
        shower.position.set(minX, 0);
        this.effectLayer.addChild(shower);
        leafShower(shower, maxX - minX, minY, maxY - minY, beat.winner, tl, at);
        tl.call(() => shower.destroy({ children: true }), [], at + 4);
        return at + 2.2;
      }
    }
  }

  /**
   * The hop, using the classic principles: anticipation (crouch), stretch on
   * take-off, an arc through the air, squash on landing, then a small overshoot
   * as it settles (follow-through).
   */
  private hop(
    tl: gsap.core.Timeline,
    mover: Puppet,
    to: { x: number; y: number },
    at: number,
    caught?: Puppet,
    height = 1,
  ): number {
    const from = { x: mover.root.x, y: mover.root.y };
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const air = 0.3 + Math.min(0.25, distance / 900);
    const lift = (18 + distance * 0.18) * height;
    const lean = Math.sign(to.x - from.x) * 0.18;
    const rest = mover.restY;
    tl.call(() => mover.stopIdle(), [], at);
    // Anticipation: crouch.
    tl.to(mover.body.scale, { x: 1.18, y: 0.78, duration: 0.12, ease: "power2.in" }, at);
    tl.to(mover.body, { rotation: -lean * 0.5, duration: 0.12 }, at);
    const takeOff = at + 0.12;
    // Stretch and arc.
    tl.to(mover.body.scale, { x: 0.86, y: 1.16, duration: air * 0.4, ease: "power2.out" }, takeOff);
    tl.to(mover.body, { rotation: lean, duration: air * 0.5 }, takeOff);
    tl.to(mover.root, { x: to.x, y: to.y, duration: air, ease: "sine.inOut" }, takeOff);
    tl.to(mover.body, { y: rest - lift, duration: air / 2, ease: "power2.out" }, takeOff);
    tl.to(mover.body, { y: rest, duration: air / 2, ease: "power2.in" }, takeOff + air / 2);
    tl.to(mover.ground.scale, { x: 0.7, y: 0.7, duration: air / 2, yoyo: true, repeat: 1 }, takeOff);
    const land = takeOff + air;
    // Squash on landing, then settle with a little overshoot.
    tl.to(mover.body.scale, { x: 1.22, y: 0.8, duration: 0.07, ease: "power2.out" }, land);
    tl.to(mover.body.scale, { x: 1, y: 1, duration: 0.45, ease: "elastic.out(1.1, 0.45)" }, land + 0.07);
    tl.to(mover.body, { rotation: 0, duration: 0.3, ease: "back.out(2)" }, land);
    if (caught) this.catchPuppet(tl, caught, to, mover.piece.owner, land - 0.04);
    tl.call(
      () => {
        if (this.motion) mover.startIdle();
      },
      [],
      land + 0.5,
    );
    return land + 0.25;
  }

  /** A caught piece vanishes in a puff of smoke, leaving a leaf that flutters away. */
  private catchPuppet(
    tl: gsap.core.Timeline,
    puppet: Puppet,
    at: { x: number; y: number },
    by: Piece["owner"],
    time: number,
  ): void {
    const size = this.layout?.cellSize ?? 80;
    tl.call(() => puppet.stopIdle(), [], time);
    inkSplash(this.effectLayer, at.x, at.y + size * 0.15, by, size * 0.9, tl, time);
    tl.to(puppet.root.scale, { x: 0, y: 0, duration: 0.18, ease: "back.in(2)" }, time + 0.02);
    smokePuff(this.effectLayer, at.x, at.y, size * 0.75, tl, time + 0.05);
    leafFlutter(this.effectLayer, at.x, at.y - size * 0.1, tl, time + 0.15);
    tl.call(() => puppet.destroy(), [], time + 0.25);
  }

  /** Post-processing and frame rate for the current print style. */
  private applyStyle(): void {
    this.printFilter.useStyle(print.style, this.motion);
    // Held frames: the whole scene updates only a few times a second, like animation shot on threes.
    this.app.ticker.maxFPS = this.motion ? print.style.fps : 0;
  }

  /**
   * Switches the print style. The art is redrawn in the new colors and line
   * weight; the post-processing pass changes at once.
   */
  setStyle(id: PrintStyleId): void {
    if (print.id === id) return;
    setPrintStyle(id);
    this.applyStyle();
    this.redraw();
  }

  /** Redraws the board and every puppet, keeping the pieces where they are. */
  private redraw(): void {
    const board = this.boardDef;
    this.boardDef = null;
    if (board) {
      const pieces = [...this.puppets.values()].map((p) => ({ ...p.piece }));
      this.setBoard(board, this.upsideDown);
      this.settle(pieces, this.masked, false);
    }
  }

  /** Turns movement on or off (the player's setting, or the system's reduce motion setting). */
  setMotion(on: boolean): void {
    if (this.motion === on) return;
    this.motion = on;
    this.applyStyle();
    for (const puppet of this.puppets.values()) {
      if (on) puppet.startIdle();
      else puppet.stopIdle();
    }
    this.redraw();
  }

  destroy(): void {
    this.destroyed = true;
    this.ratioQuery?.removeEventListener("change", this.watchPixelRatio);
    this.stopRunning();
    for (const finished of this.inFlight) finished();
    this.inFlight.clear();
    for (const puppet of this.puppets.values()) puppet.destroy();
    this.puppets.clear();
    this.board?.destroy();
    this.app.destroy({ removeView: true }, { children: true });
  }
}
