import { Color, ShaderMaterial, Vector3 } from "three";

/**
 * The pond's water, drawn by a shader in the clean print style: flat colour
 * bands (deep, shallow, a foam line at the rim), wave lines that are contours
 * of slowly moving noise broken into dashes, and ripple rings. Every edge is a
 * hard step, smoothed only across one pixel (fwidth), so it stays crisp at any
 * size, the way a printed block edge does.
 *
 * The water fills everything beyond the near shore. The shore is a gentle wave
 * across the garden, the same curve the ground and rim are cut to.
 */

export const WATER = {
  deep: 0x23496b,
  shallow: 0x3f6f96,
  line: 0x9cc3dc,
  foam: 0xf3eedf,
  floor: 0x1a344c,
};

/** How far the rim stones reach into the water, in cells. */
export const RIM = 0.16;

/** The near shore: where the sand ends, as a z for each x (both in cells). */
export function shoreAt(base: number, x: number): number {
  return base + 0.12 * Math.sin(x * 1.3) + 0.07 * Math.sin(x * 2.9 + 1);
}

const MAX_RIPPLES = 10;

export class Water {
  readonly material: ShaderMaterial;
  private readonly ripples = Array.from({ length: MAX_RIPPLES }, () => new Vector3(0, 0, -99));
  private next = 0;

  constructor(shore: number) {
    this.material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uShore: { value: shore - RIM },
        uDeep: { value: new Color(WATER.deep) },
        uShallow: { value: new Color(WATER.shallow) },
        uLine: { value: new Color(WATER.line) },
        uFoam: { value: new Color(WATER.foam) },
        uRip: { value: this.ripples },
        uSun: { value: 0.6 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vP;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vP = w.xz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uShore, uSun;
        uniform vec3 uDeep, uShallow, uLine, uFoam;
        uniform vec3 uRip[${MAX_RIPPLES}];
        varying vec2 vP;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }
        // 1 where x is below w, 0 above, with a one-pixel step between.
        float band(float x, float w) { float f = fwidth(x); return 1.0 - smoothstep(w - f, w + f, x); }
        void main() {
          float shore = uShore + 0.12 * sin(vP.x * 1.3) + 0.07 * sin(vP.x * 2.9 + 1.0);
          // How far out from the rim, in cells.
          float d = shore - vP.y + 0.015 * sin(vP.x * 9.0 + uTime * 0.9);
          if (d < 0.0) discard;
          vec3 col = uDeep;
          float alpha = 0.42;
          float sh = band(d, 0.34);
          col = mix(col, uShallow, sh);
          alpha = mix(alpha, 0.55, sh);
          // Flowing wave lines: contours of slowly moving noise, broken into dashes.
          vec2 p = vP * vec2(0.45, 0.8);
          float n = noise(p + vec2(uTime * 0.10, uTime * 0.04)) + 0.5 * noise(p * 2.1 - vec2(uTime * 0.06, -uTime * 0.09));
          float c = fract(n * 1.6);
          // Never wider than a few pixels, even where the noise is nearly flat.
          float line = band(abs(c - 0.5), min(0.03, 1.6 * fwidth(c))) * smoothstep(0.45, 0.55, noise(vP * 1.4 + uTime * 0.2));
          col = mix(col, uLine, line);
          alpha = mix(alpha, 0.9, line);
          // Glints where the sun catches the wave tops.
          float g5 = fract(n * 5.0 + 0.25);
          float glint = band(abs(g5 - 0.5), min(0.02, 1.2 * fwidth(g5))) * step(0.72, noise(vP * 5.0 - uTime * 0.4)) * uSun;
          col = mix(col, uFoam, glint);
          alpha = mix(alpha, 0.95, glint);
          // Ripple rings.
          for (int i = 0; i < ${MAX_RIPPLES}; i++) {
            vec3 r = uRip[i];
            float age = uTime - r.z;
            if (age < 0.0 || age > 3.2) continue;
            float fade = 1.0 - age / 3.2;
            float dist = length(vP - r.xy);
            float k = max(band(abs(dist - age * 0.42), 0.022), 0.8 * band(abs(dist - age * 0.24), 0.016)) * fade;
            col = mix(col, uFoam, k);
            alpha = mix(alpha, 0.95, k);
          }
          // Foam along the rim.
          float foam = band(d, 0.05);
          col = mix(col, uFoam, foam);
          alpha = mix(alpha, 0.95, foam);
          gl_FragColor = vec4(col, alpha);
          #include <colorspace_fragment>
        }`,
    });
  }

  get time(): number {
    return this.material.uniforms.uTime!.value as number;
  }

  set time(t: number) {
    this.material.uniforms.uTime!.value = t;
  }

  /** A ring spreading from a point on the water (in cells). */
  ripple(x: number, z: number): void {
    this.ripples[this.next]!.set(x, z, this.time);
    this.next = (this.next + 1) % MAX_RIPPLES;
  }

  dispose(): void {
    this.material.dispose();
  }
}
