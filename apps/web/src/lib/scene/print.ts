import type { Seat } from "@game/rules";
import { seatHex } from "../seat-colors.svelte";
/**
 * Print styles: the woodblock techniques the scene can imitate, as settings.
 * Each one matches a numbered sketch on the style sampler
 * (https://claude.ai/artifact/DphKVKTQU3wFsgc9R8VfbW).
 *
 * The art and animation are always drawn as a clean, smooth flat print
 * (sampler style 1). Every other look is post-processing on top of it, in
 * PrintFilter and the frame rate, so a look can be tuned or switched off
 * without touching the art or the animation.
 *
 * - line: width of the key block, the dark outline printed last, in pixels.
 * - fps: frames per second; 0 is smooth. Low numbers hold each pose like hand animation.
 * - shift: how far the color blocks and the key block wander out of register, in pixels.
 * - grain: how much wood grain shows through flat color.
 * - paper: how strong the washi paper texture is.
 * - bold: saturated colors instead of the classic muted ones.
 */
export type PrintStyleId = "clean" | "stepped" | "shifting" | "grain" | "bold";

export interface PrintStyle {
  line: number;
  fps: number;
  shift: number;
  grain: number;
  paper: number;
  bold: boolean;
}

export const PRINT_STYLES: Record<PrintStyleId, PrintStyle> = {
  clean: { line: 2.2, fps: 0, shift: 0, grain: 0, paper: 0.05, bold: false },
  stepped: { line: 2.2, fps: 8, shift: 0, grain: 0, paper: 0.05, bold: false },
  shifting: { line: 2.2, fps: 12, shift: 3.5, grain: 0, paper: 0.12, bold: false },
  grain: { line: 1.8, fps: 12, shift: 1, grain: 0.5, paper: 0.18, bold: false },
  bold: { line: 2.8, fps: 8, shift: 0, grain: 0.2, paper: 0.35, bold: true },
};

export const PRINT_STYLE_IDS = Object.keys(PRINT_STYLES) as PrintStyleId[];

export interface Colors {
  key: number;
  skyTop: number;
  sky: number;
  sun: number;
  cloud: number;
  mountain: number;
  snow: number;
  hills: number;
  pine: number;
  sea: number;
  foam: number;
  table: number;
  terrain: Record<string, number>;
  red: { main: number; soft: number };
  blue: { main: number; soft: number };
  spirit: { main: number; soft: number };
  tanuki: { fur: number; dark: number; belly: number };
  kitsune: { fur: number; dark: number; belly: number };
  leaf: number;
  highlight: { target: number; selected: number; reveal: number; spirit: number; lastMove: number };
}

/** Muted colors in the manner of Hiroshige's landscapes, with Prussian blue. */
const CLASSIC: Colors = {
  key: 0x1f2430,
  skyTop: 0x2f4f73,
  sky: 0xece0c4,
  sun: 0xc0462f,
  cloud: 0xf6f0e2,
  mountain: 0x4d6b83,
  snow: 0xf6f0e2,
  hills: 0x6f8a5a,
  pine: 0x3e5a44,
  sea: 0x2f5f8a,
  foam: 0xf3ead6,
  table: 0xd9c39a,
  terrain: {
    plain: 0xf2e6cc,
    grass: 0xc9d8a0,
    stone: 0xd3cfc4,
    wood: 0xdcbc8a,
    water: 0xaecbdc,
    sand: 0xecd9a6,
    mire: 0xb7a888,
    sinkhole: 0xdccaa0,
  },
  red: { main: 0xc0462f, soft: 0xecc9bd },
  blue: { main: 0x2f5f8a, soft: 0xc3d4e4 },
  spirit: { main: 0x5f9f95, soft: 0xbfe0da },
  tanuki: { fur: 0x8a6a4b, dark: 0x4a3626, belly: 0xe8d3b0 },
  kitsune: { fur: 0xd9823b, dark: 0x8a4318, belly: 0xfbf3e4 },
  leaf: 0x6f9a3e,
  highlight: { target: 0x5d7f2f, selected: 0xc98a1b, reveal: 0x3d3d3d, spirit: 0x2f6f66, lastMove: 0xc98a1b },
};

/** Saturated colors in the manner of the anime Mononoke. */
const BOLD: Colors = {
  ...CLASSIC,
  key: 0x141414,
  skyTop: 0xd0532c,
  sky: 0xf2c14e,
  sun: 0xb3261e,
  mountain: 0x2a6f63,
  hills: 0x3e8a3a,
  pine: 0x1f4a2c,
  sea: 0x1f4e8c,
  table: 0xe0b860,
  terrain: {
    plain: 0xf6e7c1,
    grass: 0xb5d27a,
    stone: 0xcdc3d6,
    wood: 0xe2b070,
    water: 0x9cc3e6,
    sand: 0xf2d68a,
    mire: 0xa89262,
    sinkhole: 0xe8c98a,
  },
  red: { main: 0xb3261e, soft: 0xf0b8a8 },
  tanuki: { fur: 0x7a4b2a, dark: 0x3a2316, belly: 0xf6e1b5 },
};

/** The style in use. The scene reads it while drawing; changing it means rebuilding the scene. */
export const print = { id: "clean" as PrintStyleId, style: PRINT_STYLES.clean, colors: CLASSIC };

export function setPrintStyle(id: PrintStyleId): void {
  print.id = id;
  print.style = PRINT_STYLES[id];
  print.colors = print.style.bold ? BOLD : CLASSIC;
}

/**
 * A seat's colours in the scene: the colour its player picked, or the print's
 * own red and blue (the print has no own colours for the seats of three and
 * four player games; they fall back to its red).
 */
export function teamColors(seat: Seat): { main: number; soft: number } {
  const printed = print.colors[seat === "blue" ? "blue" : "red"];
  return {
    main: seatHex(seat) ?? printed.main,
    soft: seatHex(seat, true) ?? printed.soft,
  };
}
