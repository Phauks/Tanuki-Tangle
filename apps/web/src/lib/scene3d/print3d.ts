import {
  type BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  type MeshToonMaterialParameters,
  NearestFilter,
  RedFormat,
} from "three";
import { print } from "../scene/print";

/**
 * Shared pieces of the woodblock print look in Three.js.
 *
 * Light is printed in flat bands, the way a printer builds shade from a few
 * blocks of one colour: the toon gradient below has three steps and no blend
 * between them. Outlines are ink plates: a flat ink copy of a shape, a little
 * larger, just under it, so the shape reads as cut out with a key-block line.
 */

/** Three flat bands of light, with hard steps between them. */
const bands = new DataTexture(new Uint8Array([110, 180, 255]), 3, 1, RedFormat);
bands.minFilter = NearestFilter;
bands.magFilter = NearestFilter;
bands.needsUpdate = true;

/** A printed surface in one colour, lit in flat bands. */
export function toon(color: number, extra: MeshToonMaterialParameters = {}): MeshToonMaterial {
  return new MeshToonMaterial({ color, gradientMap: bands, ...extra });
}

/** Flat ink, unlit, seen from both sides. */
export function inkMaterial(opacity = 1): MeshBasicMaterial {
  return new MeshBasicMaterial({
    color: new Color(print.colors.key),
    side: DoubleSide,
    transparent: opacity < 1,
    opacity,
  });
}

/** A flat ink copy of a flat shape, grown by `grow` and set just under it. */
export function inkPlate(geometry: BufferGeometry, grow: number, material: Material = inkMaterial()): Mesh {
  const plate = new Mesh(geometry, material);
  plate.scale.set(grow, 1, grow);
  plate.position.y = -0.002;
  return plate;
}

/** A small seeded random number generator, so each cell keeps its look between redraws. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A colour made lighter (k above 1) or darker (k below 1). */
export function shade(color: number, k: number): number {
  const r = Math.min(255, Math.round(((color >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((color >> 8) & 255) * k));
  const b = Math.min(255, Math.round((color & 255) * k));
  return (r << 16) | (g << 8) | b;
}

export function css(color: number, alpha = 1): string {
  return `rgb(${(color >> 16) & 255} ${(color >> 8) & 255} ${color & 255} / ${alpha})`;
}
