<script lang="ts">
  import { untrack } from "svelte";
  import type { BoardDefinition, CellId, GameEvent, Piece, PieceId } from "@game/rules";
  import Board from "../Board.svelte";
  import type { TerrainMarks } from "../terrain-marks";
  import { BackdropClaim, backdrop } from "../scene3d/backdrop.svelte";
  import GardenScene from "../scene3d/GardenScene.svelte";
  import { STONE_TOP } from "../scene3d/garden3d";
  import { boardLayout } from "./layout";
  import { type Frame, StoryScene } from "./scene";
  import { motionAllowed, sceneSettings } from "./settings.svelte";

  /**
   * The board, drawn as an animated woodblock-print scene when the browser can.
   * The plain SVG board stays on top as a see-through layer, so clicks,
   * keyboard play and screen reader labels work exactly as before.
   */
  interface Props {
    board: BoardDefinition;
    pieces: Piece[];
    /** What happened in the latest change, acted out by the scene. */
    events: GameEvent[];
    /** Changes identity whenever the game state does (pass the state object). */
    stamp: unknown;
    /** False when jumping to a position instead of playing into it. */
    animate?: boolean;
    /** Pieces the viewer may see as Ninjas. */
    masked?: PieceId[];
    selected: CellId | null;
    targets: Set<CellId>;
    revealTargets: Set<CellId>;
    spiritTargets: Set<CellId>;
    clickable: Set<CellId>;
    /** Turn the board half a turn, so Blue's side is at the bottom. */
    upsideDown?: boolean;
    /** Pieces to pick between. */
    choices?: Set<CellId>;
    spotlight?: Set<CellId> | null;
    ninja: string | null;
    lastMove: { from: CellId; to: CellId } | null;
    /** Hill cells to mark, when the Hold the hill rule is on. */
    hills?: CellId[];
    /** Pieces stuck in a mire and caved-in sinkholes. */
    marks?: TerrainMarks;
    oncell: (cell: CellId) => void;
    onhover?: (cell: CellId | null) => void;
    /** Arrows over the board, such as a game review's better move. */
    arrows?: { from: CellId; to: CellId }[];
    /** A review label's mark on a cell's corner. */
    badge?: { cell: CellId; mark: string; color: string; label: string } | null;
    /** Assist marks on target squares; see Board. */
    warnings?: Map<CellId, { kind: "wins" | "loses"; label: string }>;
    /**
     * This is the screen's main board: draw it in the garden behind the whole
     * app (see scene3d/backdrop.svelte.ts) instead of a garden of its own.
     */
    inBackdrop?: boolean;
  }

  let {
    board,
    pieces,
    events,
    stamp,
    animate = true,
    masked = [],
    selected,
    targets,
    revealTargets,
    spiritTargets,
    clickable,
    upsideDown = false,
    choices,
    spotlight = null,
    ninja,
    lastMove,
    hills = [],
    marks,
    oncell,
    onhover,
    arrows = [],
    badge = null,
    warnings,
    inBackdrop = false,
  }: Props = $props();

  let host = $state<HTMLDivElement | null>(null);
  let svg = $state<SVGSVGElement | null>(null);
  let scene = $state<StoryScene | null>(null);
  /** Set when the scene could not start (no WebGL), so the plain board shows instead. */
  let failed = $state(false);
  /**
   * The scene is on: lay the board out for it from the first frame, as a see-through
   * click layer over the sand, so the plain board never shows first and then swaps.
   */
  const live = $derived(inBackdrop ? backdrop.live : sceneSettings.enabled && !failed);
  const motion = $derived(motionAllowed());

  // Start the scene when it is switched on, and tear it down when it is switched off.
  $effect(() => {
    if (!sceneSettings.enabled) return;
    const made = new StoryScene(untrack(() => motion));
    scene = made;
    return () => {
      made.destroy();
      scene = null;
    };
  });

  $effect(() => {
    scene?.setMotion(motion);
  });

  /** The camera's tilt from straight down, in radians. */
  const tilt = $derived(live ? (sceneSettings.tilt * Math.PI) / 180 : 0);
  $effect(() => {
    scene?.setTilt(tilt);
  });

  $effect(() => {
    scene?.setStyle(sceneSettings.style);
  });

  // Keep the scene lined up with the SVG board as the page resizes.
  let frame = $state.raw<Frame | null>(null);
  $effect(() => {
    if (!live || !host || !svg) return;
    const element = host;
    const board = svg;
    let last = "";
    const measure = () => {
      // The board's place before the tilt squashes it (layout boxes ignore transforms).
      const slot = board.parentElement as HTMLElement;
      const box = board.viewBox.baseVal;
      let left = slot.offsetLeft;
      let top = slot.offsetTop;
      if (inBackdrop) {
        // The garden fills the window, so the board's place is counted from the window's corner.
        const stage = element.getBoundingClientRect();
        left += stage.left;
        top += stage.top;
      }
      const next: Frame = {
        left,
        top,
        width: board.clientWidth || slot.offsetWidth,
        viewBox: { x: box.x, y: box.y, width: box.width, height: box.height },
      };
      const key = JSON.stringify(next);
      if (key === last) return;
      last = key;
      frame = next;
    };
    if (inBackdrop) {
      // The board can move without changing size (a drawer opens, the page scrolls), so follow it every frame.
      let request = 0;
      const follow = () => {
        measure();
        request = requestAnimationFrame(follow);
      };
      follow();
      return () => cancelAnimationFrame(request);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(board);
    measure();
    return () => observer.disconnect();
  });

  // As the screen's main board, show this board in the app's garden while it is on screen.
  const claim = new BackdropClaim();
  $effect(() => {
    if (!inBackdrop || !live) return;
    return backdrop.hold(claim);
  });
  $effect(() => {
    claim.board = board;
    claim.upsideDown = upsideDown;
    claim.frame = frame;
    claim.tilt = tilt;
    claim.story = scene;
  });

  $effect(() => {
    if (scene && frame) scene.setFrame(frame);
  });

  /** How far the stones' faces rise on screen at this tilt, in CSS pixels (they stand this many cells tall). */
  const tiltLift = $derived(
    frame ? Math.sin(tilt) * STONE_TOP * (frame.width / frame.viewBox.width) * boardLayout(board, upsideDown).cellSize : 0,
  );

  let garden = $state<GardenScene | null>(null);
  /** A tap on the stage outside the board (on the pond, the koi come to look). */
  function tapStage(event: PointerEvent): void {
    if (!host || (svg && event.target instanceof Node && svg.contains(event.target))) return;
    if (inBackdrop) {
      backdrop.tap(event.clientX, event.clientY);
      return;
    }
    const box = host.getBoundingClientRect();
    garden?.tap(event.clientX - box.left, event.clientY - box.top);
  }

  // A new game state: act out its events, then settle on its pieces.
  const boardKey = $derived(JSON.stringify(board) + (upsideDown ? ":upside-down" : ""));
  let shownKey = "";
  // The state whose events were last acted out. The effect can run again for
  // the same state (for example when the scene is rebuilt), and replaying its
  // events then would queue them twice and rush every beat to catch up.
  let shownStamp: unknown = undefined;
  $effect(() => {
    const s = scene;
    void stamp;
    if (!s) return;
    untrack(() => {
      const fresh = boardKey !== shownKey;
      if (fresh) {
        s.setBoard($state.snapshot(board) as BoardDefinition, upsideDown);
        shownKey = boardKey;
      }
      const replay = animate && stamp !== shownStamp;
      shownStamp = stamp;
      s.update($state.snapshot(pieces) as Piece[], replay ? ($state.snapshot(events) as GameEvent[]) : [], masked);
    });
  });

  $effect(() => {
    scene?.setHighlights({ selected, targets, revealTargets, spiritTargets, clickable, lastMove, choices });
  });
</script>

<!-- The pond tap is a small extra for pointers; the board itself takes all the game's input. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="stage" class:live class:open={inBackdrop} bind:this={host} onpointerdown={tapStage} style:--tilt-squash={Math.cos(tilt)} style:--tilt-lift={tiltLift}>
  {#if live && !inBackdrop}
    <GardenScene
      bind:this={garden}
      {board}
      {upsideDown}
      {frame}
      {motion}
      {tilt}
      story={scene}
      onfail={() => (failed = true)}
    />
  {/if}
  <div class="board-slot">
    <Board
      {board}
      {pieces}
      {selected}
      {targets}
      {revealTargets}
      {spiritTargets}
      {clickable}
      {upsideDown}
      {choices}
      {spotlight}
      {ninja}
      {lastMove}
      {hills}
      {marks}
      {oncell}
      {onhover}
      ondrag={(from, at, dropped) => scene?.dragPiece(from, at, dropped)}
      {arrows}
      {badge}
      {warnings}
      overlay={live}
      bind:element={svg}
    />
  </div>
</div>

<style>
  .stage {
    position: relative;
    display: inline-block;
    border-radius: 1rem;
    overflow: hidden;
  }
  .stage.live {
    --scene-pad-top: clamp(4rem, 16vw, 8rem);
    --scene-pad-side: clamp(0.8rem, 4vw, 2rem);
    --scene-pad-bottom: clamp(1.6rem, 6vw, 3rem);
    /* Read by the board so board and frame together fit the room the table gives. */
    --scene-pad-x: calc(2 * var(--scene-pad-side));
    --scene-pad-y: calc(var(--scene-pad-top) + var(--scene-pad-bottom));
    padding: var(--scene-pad-top) var(--scene-pad-side) var(--scene-pad-bottom);
    background: var(--garden-sand);
    box-shadow: 0 0.4rem 1.2rem rgb(43 38 34 / 0.18);
  }
  /* The app's garden is already behind the page: the board sits straight on it. */
  .stage.live.open {
    overflow: visible;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
  }
  .board-slot {
    position: relative;
    /*
     * With the camera tilted, the ground (and so the board) is seen
     * foreshortened. The camera has no perspective, so the click layer only
     * needs squashing about its middle, and lifting to the stones' faces, to
     * stay over the cells.
     */
    transform: translateY(calc(-1px * var(--tilt-lift, 0))) scaleY(var(--tilt-squash, 1));
    transform-origin: 50% 50%;
    z-index: 1;
    line-height: 0;
  }
</style>
