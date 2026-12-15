import { Filter, GlProgram, UniformGroup, defaultFilterVert } from "pixi.js";
import type { PrintStyle } from "./print";

/**
 * One full-screen pass that makes the whole scene look printed from wood
 * blocks onto washi paper. It imitates three things a printmaker sees:
 *
 * 1. Registration. Each color is printed from its own block, lined up by
 *    hand with notches (kento), and the dark key block is printed last. When
 *    the blocks wander slightly, colors peek past the outlines. Here the
 *    color and the outlines are sampled from two offsets that change a few
 *    times a second, so the print shimmers like stop-motion.
 * 2. Wood grain, which shows through broad areas of flat color.
 * 3. Washi paper: fine fibers and an uneven surface.
 *
 * Background: FAMSF, "Special Effects in Japanese Prints"
 * (https://www.famsf.org/stories/special-effects-japanese-prints), and the
 * British Museum, "How to make a woodblock print"
 * (https://www.britishmuseum.org/blog/how-make-woodblock-print-hiroshige).
 */
const fragment = /* glsl */ `
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform float uTime;
uniform float uStepRate;
uniform float uShift;
uniform float uGrain;
uniform float uPaper;
uniform float uDensity;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

void main() {
  // Work in screen points, not device pixels, so the paper and grain look the same on sharp screens.
  highp vec2 pixel = vTextureCoord * uInputSize.xy / uDensity;
  vec2 px = uInputSize.zw * uDensity;
  float frame = floor(uTime * uStepRate);

  // 1. Registration: color blocks and key block each land a little off.
  vec2 colorOffset = (vec2(hash(vec2(frame, 1.7)), hash(vec2(frame, 2.3))) - 0.5) * uShift * px;
  vec2 keyOffset = (vec2(hash(vec2(frame, 3.1)), hash(vec2(frame, 4.9))) - 0.5) * uShift * px;
  vec4 color = texture(uTexture, vTextureCoord + colorOffset);
  vec4 key = texture(uTexture, vTextureCoord + keyOffset);
  if (uShift > 0.0 && lum(color.rgb) < 0.22) {
    // Under a moved outline, show the nearest lighter color, as if the line had not been printed there.
    vec4 best = color;
    for (int i = 0; i < 4; i++) {
      float a = float(i) * 1.5708;
      vec4 s = texture(uTexture, vTextureCoord + colorOffset + vec2(cos(a), sin(a)) * 3.0 * px);
      if (lum(s.rgb) > lum(best.rgb)) best = s;
    }
    color = best;
  }
  float isKey = (1.0 - smoothstep(0.14, 0.24, lum(key.rgb))) * key.a;
  color.rgb = mix(color.rgb, key.rgb, isKey);

  // 2. Wood grain: long wavy stripes, strongest in light areas.
  float warp = noise(pixel * vec2(0.01, 0.04)) * 24.0;
  float grain = sin((pixel.y + warp) * 0.45) * 0.5 + 0.5;
  grain *= noise(pixel * vec2(0.02, 0.3));
  color.rgb *= 1.0 - uGrain * 0.22 * grain * smoothstep(0.2, 0.7, lum(color.rgb));

  // 3. Washi paper: fine grain and stray fibers.
  float fine = noise(pixel * 0.9) * 0.6 + noise(pixel * 0.2) * 0.4;
  float fibers = noise(vec2(pixel.x * 0.05, pixel.y * 0.5)) * noise(vec2(pixel.x * 0.4, pixel.y * 0.04));
  color.rgb *= 1.0 - uPaper * (fine * 0.5 + fibers * 0.5);

  finalColor = color;
}
`;

export class PrintFilter extends Filter {
  constructor() {
    super({
      // Render at the screen's pixel density with smooth edges; the defaults (1x, no antialiasing) look blurry and jagged.
      resolution: "inherit",
      antialias: "inherit",
      glProgram: GlProgram.from({ vertex: defaultFilterVert, fragment, name: "print-filter" }),
      resources: {
        printUniforms: new UniformGroup({
          uTime: { value: 0, type: "f32" },
          uStepRate: { value: 10, type: "f32" },
          uShift: { value: 0, type: "f32" },
          uGrain: { value: 0, type: "f32" },
          uPaper: { value: 0.1, type: "f32" },
          uDensity: { value: 1, type: "f32" },
        }),
      },
    });
  }

  private get uniforms(): {
    uTime: number;
    uStepRate: number;
    uShift: number;
    uGrain: number;
    uPaper: number;
    uDensity: number;
  } {
    return this.resources.printUniforms.uniforms;
  }

  /** The screen's pixel density, so the paper texture keeps its size. */
  set density(ratio: number) {
    this.uniforms.uDensity = ratio;
  }

  set time(seconds: number) {
    this.uniforms.uTime = seconds;
  }

  /** Applies a print style. With motion off the registration holds still. */
  useStyle(style: PrintStyle, motion: boolean): void {
    const u = this.uniforms;
    u.uShift = motion ? style.shift : 0;
    u.uStepRate = style.fps || 10;
    u.uGrain = style.grain;
    u.uPaper = style.paper;
  }
}
