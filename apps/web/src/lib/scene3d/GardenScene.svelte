<script lang="ts">
  import { Canvas } from "@threlte/core";
  import { NoToneMapping, PCFShadowMap } from "three";
  import type { BoardDefinition } from "@game/rules";
  import { boardLayout } from "../scene/layout";
  import type { Frame, StoryScene } from "../scene/scene";
  import { Garden3D } from "./garden3d";
  import GardenWorld from "./GardenWorld.svelte";

  /**
   * The garden location, drawn in Three.js under the board: stones, gravel,
   * moss and rocks, and the koi pond. The camera looks straight down and is
   * lined up with the SVG board through `frame`, so every stone sits under
   * its cell.
   */
  interface Props {
    board: BoardDefinition;
    upsideDown?: boolean;
    /** Where the SVG board sits in the stage, as the 2D scene gets it. */
    frame: Frame | null;
    motion: boolean;
    /** The camera's tilt from straight down, in radians. */
    tilt: number;
    /** The pieces, board marks and effects, drawn as flat layers over the garden. */
    story: StoryScene | null;
    /** This browser cannot draw the scene (no WebGL 2), so the plain board should show. */
    onfail: () => void;
  }

  let { board, upsideDown = false, frame, motion, tilt, story, onfail }: Props = $props();

  /** Whether this browser can draw WebGL 2; without it the stage keeps its plain sand. */
  function webglAvailable(): boolean {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
      return !!gl;
    } catch {
      return false;
    }
  }
  const supported = webglAvailable();
  $effect(() => {
    if (!supported) onfail();
  });

  let garden = $state.raw<Garden3D | null>(null);
  $effect(() => {
    if (!supported) return;
    const made = new Garden3D($state.snapshot(board) as BoardDefinition, boardLayout(board, upsideDown));
    garden = made;
    return () => made.dispose();
  });

  // Draw at the screen's real pixel density, and follow it when the page is zoomed or moved to another screen.
  /** The screen's pixel ratio, up to 4 (past that, extra pixels cost more than they show). */
  const pixelRatio = () => Math.min(4, window.devicePixelRatio || 1);
  let dpr = $state(pixelRatio());
  $effect(() => {
    const query = matchMedia(`(resolution: ${dpr}dppx)`);
    const changed = () => (dpr = pixelRatio());
    query.addEventListener("change", changed);
    return () => query.removeEventListener("change", changed);
  });

  /** A tap on the stage at (x, y) CSS pixels from its corner: on the pond, the koi come to look. */
  export function tap(x: number, y: number): void {
    if (!garden || !frame) return;
    const s = frame.width / frame.viewBox.width;
    const p = garden.toGarden(frame.viewBox.x + (x - frame.left) / s, frame.viewBox.y + (y - frame.top) / s);
    garden.tap(p.x, p.z);
  }
</script>

{#if supported}
  <div class="garden" aria-hidden="true">
    <Canvas {dpr} toneMapping={NoToneMapping} shadows={PCFShadowMap} renderMode="always" autoRender={false}>
      {#if garden}
        <GardenWorld {garden} {frame} {motion} {tilt} {story} />
      {/if}
    </Canvas>
  </div>
{/if}

<style>
  .garden {
    position: absolute;
    inset: 0;
    z-index: 0;
    pointer-events: none;
  }
</style>
