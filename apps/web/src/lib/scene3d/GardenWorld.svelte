<script lang="ts">
  import { T, useTask, useThrelte } from "@threlte/core";
  import { AmbientLight, DirectionalLight, Group, OrthographicCamera } from "three";
  import { print } from "../scene/print";
  import type { Frame, StoryScene } from "../scene/scene";
  import { type Garden3D, SAND_COLOR } from "./garden3d";
  import { PrintRenderer } from "./print-pass";

  /**
   * The garden's camera, light and clock, inside the Three.js canvas.
   *
   * The camera looks down without perspective, tilted from straight down by
   * the player's setting, and its edges are
   * worked out from where the SVG board sits on the stage, so one cell of the
   * garden lies exactly under one cell of the board.
   *
   * Light is the engine's, not the art's: a soft fill and a low sun from the
   * top left, printed in flat bands, with crisp shadows to the bottom right.
   */
  interface Props {
    garden: Garden3D;
    frame: Frame | null;
    motion: boolean;
    /** Radians from straight down. */
    tilt: number;
    story: StoryScene | null;
  }

  let { garden, frame, motion, tilt, story }: Props = $props();

  const { scene, size, renderer, renderStage } = useThrelte();
  scene.background = SAND_COLOR;

  const camera = new OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
  /** How far the camera sits from the board's center. Without perspective, only its direction matters. */
  const DISTANCE = 30;

  const ambient = new AmbientLight(0xffffff, Math.PI * 0.7);
  const sun = new DirectionalLight(0xfff4e0, Math.PI * 0.36);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0015;
  sun.shadow.normalBias = 0.01;
  /** Where the sun is, from the middle of the view: up and to the top left. */
  const SUN = { x: -6, y: 14, z: -8 };

  $effect(() => {
    const { width, height } = $size;
    if (!frame || !width || !height) return;
    const s = frame.width / frame.viewBox.width;
    const { x, y } = frame.viewBox;
    const a = garden.toGarden(x - frame.left / s, y - frame.top / s);
    const b = garden.toGarden(x + (width - frame.left) / s, y + (height - frame.top) / s);
    // Tilted back about the board's center: the screen's up runs up the ground, foreshortened by cos(tilt).
    camera.position.set(0, Math.cos(tilt) * DISTANCE, Math.sin(tilt) * DISTANCE);
    camera.up.set(0, Math.sin(tilt), -Math.cos(tilt));
    camera.lookAt(0, 0, 0);
    camera.left = a.x;
    camera.right = b.x;
    camera.top = -a.z;
    camera.bottom = -b.z;
    camera.updateProjectionMatrix();
    const squash = Math.max(0.2, Math.cos(tilt));
    a.z /= squash;
    b.z /= squash;
    garden.setView({ left: a.x, right: b.x, top: a.z, bottom: b.z });
    // Shadows only where the camera looks, so their detail goes to what is seen.
    const cx = (a.x + b.x) / 2;
    const cz = (a.z + b.z) / 2;
    const reach = Math.hypot(b.x - a.x, b.z - a.z) / 2 + 1;
    sun.position.set(cx + SUN.x, SUN.y, cz + SUN.z);
    sun.target.position.set(cx, 0, cz);
    sun.target.updateMatrixWorld();
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 40 });
    sun.shadow.camera.updateProjectionMatrix();
    redraw = true;
  });

  // The flat layers (board marks, pieces, effects) lie on the garden, in board units.
  const boardLayer = new Group();
  $effect(() => {
    garden.placeBoardLayer(boardLayer);
    redraw = true;
  });
  $effect(() => {
    const world = story?.world.object;
    if (!world) return;
    boardLayer.add(world);
    redraw = true;
    return () => void boardLayer.remove(world);
  });

  useTask((delta) => garden.update(delta), { running: () => motion });

  /*
   * Drawing: every frame through the print pass while things move. With
   * motion off, only when something changed. A print style with held frames
   * (a low frame rate, like animation shot on threes) draws only that often.
   */
  const printer = new PrintRenderer(renderer, scene, camera);
  $effect(() => () => printer.dispose());
  let redraw = true;
  let clock = 0;
  let lastDrawn = -1;
  useTask(
    (delta) => {
      clock += delta;
      const moved = story?.frame() ?? false;
      if (!motion && !moved && !redraw) return;
      const fps = motion ? print.style.fps : 0;
      if (fps > 0 && clock - lastDrawn < 1 / fps && !redraw) return;
      printer.useStyle(print.style, motion);
      printer.draw(clock);
      lastDrawn = clock;
      redraw = false;
    },
    { stage: renderStage, autoInvalidate: false },
  );
</script>

<T is={camera} makeDefault />
<T is={ambient} />
<T is={sun} />
<T is={sun.target} />
<T is={garden.group} />
<T is={boardLayer} />
