import {
  type Camera,
  HalfFloatType,
  type Scene,
  Vector2,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import type { PrintStyle } from "../scene/print";

/**
 * One full-screen pass that makes the whole scene look printed from wood
 * blocks onto washi paper. It imitates three things a printmaker sees:
 *
 * 1. Registration. Each colour is printed from its own block, lined up by
 *    hand with notches (kento), and the dark key block is printed last. When
 *    the blocks wander slightly, colours peek past the outlines. Here the
 *    colour and the outlines are sampled from two offsets that change a few
 *    times a second, so the print shimmers like stop-motion.
 * 2. Wood grain, which shows through broad areas of flat colour.
 * 3. Washi paper: fine fibers and an uneven surface.
 *
 * It runs after the scene is converted to screen colours, so its thresholds
 * work on the colours as printed.
 *
 * Background: FAMSF, "Special Effects in Japanese Prints"
 * (https://www.famsf.org/stories/special-effects-japanese-prints), and the
 * British Museum, "How to make a woodblock print"
 * (https://www.britishmuseum.org/blog/how-make-woodblock-print-hiroshige).
 */
const PrintShader = {
  name: "PrintShader",
  uniforms: {
    tDiffuse: { value: null },
    uSize: { value: new Vector4(1, 1, 1, 1) },
    uTime: { value: 0 },
    uStepRate: { value: 10 },
    uShift: { value: 0 },
    uGrain: { value: 0 },
    uPaper: { value: 0.05 },
    uDensity: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform highp vec4 uSize;
    uniform float uTime, uStepRate, uShift, uGrain, uPaper, uDensity;
    varying vec2 vUv;

    float hash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }
    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
    }
    float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

    void main() {
      // Work in screen points, not device pixels, so the paper and grain look the same on sharp screens.
      highp vec2 pixel = vUv * uSize.xy / uDensity;
      vec2 px = uSize.zw * uDensity;
      float frame = floor(uTime * uStepRate);

      // 1. Registration: colour blocks and key block each land a little off.
      vec2 colorOffset = (vec2(hash(vec2(frame, 1.7)), hash(vec2(frame, 2.3))) - 0.5) * uShift * px;
      vec2 keyOffset = (vec2(hash(vec2(frame, 3.1)), hash(vec2(frame, 4.9))) - 0.5) * uShift * px;
      vec4 color = texture2D(tDiffuse, vUv + colorOffset);
      vec4 key = texture2D(tDiffuse, vUv + keyOffset);
      if (uShift > 0.0 && lum(color.rgb) < 0.22) {
        // Under a moved outline, show the nearest lighter colour, as if the line had not been printed there.
        vec4 best = color;
        for (int i = 0; i < 4; i++) {
          float a = float(i) * 1.5708;
          vec4 s = texture2D(tDiffuse, vUv + colorOffset + vec2(cos(a), sin(a)) * 3.0 * px);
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

      gl_FragColor = vec4(color.rgb, 1.0);
    }`,
};

/**
 * Draws the scene through the print pass. Smooth edges come from the render
 * target's multisampling (the canvas's own antialiasing does not apply to
 * passes drawn off screen).
 */
export class PrintRenderer {
  private readonly composer: EffectComposer;
  private readonly render: RenderPass;
  private readonly print: ShaderPass;
  private width = 0;
  private height = 0;
  private ratio = 0;

  constructor(
    private readonly renderer: WebGLRenderer,
    scene: Scene,
    camera: Camera,
  ) {
    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.render = new RenderPass(scene, camera);
    this.print = new ShaderPass(PrintShader);
    this.composer.addPass(this.render);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(this.print);
  }

  set camera(camera: Camera) {
    this.render.camera = camera;
  }

  useStyle(style: PrintStyle, motion: boolean): void {
    const u = this.print.uniforms;
    u.uShift!.value = motion ? style.shift : 0;
    u.uStepRate!.value = style.fps || 10;
    u.uGrain!.value = style.grain;
    u.uPaper!.value = style.paper;
  }

  draw(time: number): void {
    const size = this.renderer.getSize(new Vector2());
    const ratio = this.renderer.getPixelRatio();
    if (size.x !== this.width || size.y !== this.height || ratio !== this.ratio) {
      this.width = size.x;
      this.height = size.y;
      this.ratio = ratio;
      this.composer.setPixelRatio(ratio);
      this.composer.setSize(size.x, size.y);
      const w = size.x * ratio;
      const h = size.y * ratio;
      (this.print.uniforms.uSize!.value as Vector4).set(w, h, 1 / w, 1 / h);
      this.print.uniforms.uDensity!.value = ratio;
    }
    this.print.uniforms.uTime!.value = time;
    this.composer.render();
  }

  dispose(): void {
    this.composer.dispose();
  }
}
