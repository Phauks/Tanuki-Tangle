<script lang="ts">
  import { T, useTask, useThrelte } from "@threlte/core";
  import { AmbientLight, DirectionalLight, OrthographicCamera } from "three";
  import type { Frame } from "../scene/scene";
  import { type Garden3D, SAND_COLOR } from "./garden3d";

  /**
   * The garden's camera, light and clock, inside the Three.js canvas.
   *
   * The camera looks straight down, without perspective, and its edges are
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
  }

  let { garden, frame, motion }: Props = $props();

  const { scene, size, invalidate } = useThrelte();
  scene.background = SAND_COLOR;

  const camera = new OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
  camera.up.set(0, 0, -1);
  camera.position.set(0, 30, 0);
  camera.lookAt(0, 0, 0);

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
    camera.left = a.x;
    camera.right = b.x;
    camera.top = -a.z;
    camera.bottom = -b.z;
    camera.updateProjectionMatrix();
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
    invalidate();
  });

  $effect(() => {
    void garden;
    invalidate();
  });

  useTask((delta) => garden.update(delta), { running: () => motion });
</script>

<T is={camera} makeDefault />
<T is={ambient} />
<T is={sun} />
<T is={sun.target} />
<T is={garden.group} />
