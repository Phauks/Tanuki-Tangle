<script lang="ts">
  import { untrack } from "svelte";
  import { type BoardDefinition, rectangleBoard } from "@game/rules";
  import { boardLayout } from "../scene/layout";
  import type { Frame } from "../scene/scene";
  import { motionAllowed } from "../scene/settings.svelte";
  import { backdrop } from "./backdrop.svelte";
  import GardenScene from "./GardenScene.svelte";

  /**
   * The garden behind every screen, filling the window. The app's interface
   * sits on top of it. A screen's main board claims it (see backdrop.svelte.ts);
   * otherwise (the menus) the pond fills the window.
   */

  /** The menus' board: the standard five by five, with no pieces. */
  const IDLE = rectangleBoard(5, 5);
  /**
   * Behind the menus the pond fills the window: the shore runs along its
   * bottom, with the board's stones just out of sight below. A cell's size is
   * this share of the window's height.
   */
  const IDLE_CELL = 0.13;

  let width = $state(0);
  let height = $state(0);
  const motion = $derived(motionAllowed());
  const claim = $derived(backdrop.claim);

  // Rebuild the garden only when the board itself changes, not each time it is passed again.
  const boardKey = $derived(claim?.board ? JSON.stringify(claim.board) + (claim.upsideDown ? ":upside-down" : "") : "idle");
  const shown = $derived.by(() => {
    void boardKey;
    return untrack(() =>
      claim?.board
        ? { board: $state.snapshot(claim.board) as BoardDefinition, upsideDown: claim.upsideDown }
        : { board: IDLE, upsideDown: false },
    );
  });

  /** Where the menus' board sits in the window. */
  const idleFrame = $derived.by((): Frame | null => {
    if (!width || !height) return null;
    const layout = boardLayout(IDLE);
    const viewBox = { x: layout.minX - 6, y: layout.minY - 6, width: layout.maxX - layout.minX + 12, height: layout.maxY - layout.minY + 12 };
    const cell = height * IDLE_CELL;
    const scale = cell / layout.cellSize;
    const w = viewBox.width * scale;
    // The board's top edge (with its ink line) just below the window, the shore its gap above.
    const boardTop = height + 0.1 * cell;
    return { left: width / 2 - w / 2, top: boardTop - (layout.minY - viewBox.y) * scale, width: w, viewBox };
  });

  let garden = $state<GardenScene | null>(null);
  $effect(() => {
    const scene = garden;
    if (!scene) return;
    backdrop.tapper = (x, y) => scene.tap(x, y);
    return () => {
      if (backdrop.tapper) backdrop.tapper = null;
    };
  });
</script>

<svelte:window bind:innerWidth={width} bind:innerHeight={height} />

{#if backdrop.live}
  <div class="backdrop">
    <GardenScene
      bind:this={garden}
      board={shown.board}
      upsideDown={shown.upsideDown}
      frame={claim ? claim.frame : idleFrame}
      {motion}
      tilt={claim?.tilt ?? 0}
      story={claim?.story ?? null}
      onfail={() => (backdrop.failed = true)}
    />
  </div>
{/if}

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 0;
    pointer-events: none;
  }
</style>
