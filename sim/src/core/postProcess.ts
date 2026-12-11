import {
  AdditiveBlending,
  type Camera,
  HalfFloatType,
  LinearFilter,
  NoBlending,
  type Scene,
  ShaderMaterial,
  Vector2,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { PostSettings } from './quality';

/**
 * Post-processing: what is done to the finished picture in the higher qualities.
 *
 * The view is drawn into a picture of its own that keeps the true brightness of
 * everything (lamps and the sun far brighter than white) and has several samples to a
 * pixel, which is what smooths the edges. From it the glow is made: what is brighter
 * than the screen can show is cut out, made smaller and smaller, and spread back over
 * the picture, so that a lamp, the sun or its glitter on water shines beyond its own
 * outline. One last pass puts picture and glow together, brings the brightness into
 * what a screen can show (the same curve as without post-processing), grades the
 * colours a little and writes the result to the screen.
 *
 * Brightness is weighed against the exposure: the glow comes from what is shown
 * brighter than white, by day and by night alike.
 */
export const BLOOM = {
  /** How many times the bright parts are halved in size; more spreads the glow wider. */
  levels: 6,
  /**
   * What is shown brighter than this glows (1 is where the screen's white begins): by
   * day only what outshines a sunlit sky, in the dark every lit window and lamp.
   */
  threshold: { day: 1.1, night: 0.45 },
  /** The glow sets in softly over this much below the threshold. */
  knee: 0.4,
  /** Nothing counts as brighter than this many times white: a lamp one pixel wide would flicker otherwise. */
  ceiling: 24,
  /** The share of the glow that is added to the picture at full strength, by day and in the dark. */
  strength: { day: 0.55, night: 1.1 },
} as const;

/** The colour grade at full strength. All of it is light: the places keep their look. */
export const GRADE = {
  /** Colours this much richer. */
  saturation: 0.1,
  /** A little more contrast: darks a little darker, lights a little lighter. */
  contrast: 0.16,
  /** The corners of the picture this much darker. */
  vignette: 0.06,
} as const;

/** Width and height of each smaller picture of the glow, for a view of this size in pixels. */
export function bloomSizes(width: number, height: number, levels: number): [number, number][] {
  const sizes: [number, number][] = [];
  let w = width;
  let h = height;
  for (let level = 0; level < levels; level++) {
    w = Math.max(Math.round(w / 2), 1);
    h = Math.max(Math.round(h / 2), 1);
    sizes.push([w, h]);
  }
  return sizes;
}

const QUAD_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** Cuts out what glows, at half the size. */
const BRIGHT_FRAGMENT = /* glsl */ `
uniform sampler2D tSource;
uniform vec2 uTexel;
uniform float uThreshold;
uniform float uKnee;
uniform float uCeiling;
varying vec2 vUv;
void main() {
  vec3 colour = 0.25 * (
    texture2D(tSource, vUv + uTexel * vec2(-1.0, -1.0)).rgb +
    texture2D(tSource, vUv + uTexel * vec2(1.0, -1.0)).rgb +
    texture2D(tSource, vUv + uTexel * vec2(-1.0, 1.0)).rgb +
    texture2D(tSource, vUv + uTexel * vec2(1.0, 1.0)).rgb);
  colour = min(colour, vec3(uCeiling));
  float bright = max(colour.r, max(colour.g, colour.b));
  float soft = clamp(bright - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = soft * soft / (4.0 * uKnee + 1e-5);
  float share = max(soft, bright - uThreshold) / max(bright, 1e-5);
  gl_FragColor = vec4(colour * share, 1.0);
}
`;

/** Halves the size: every pixel is the mean of a square of the picture above. */
const SMALLER_FRAGMENT = /* glsl */ `
uniform sampler2D tSource;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(0.25 * (
    texture2D(tSource, vUv + uTexel * vec2(-1.0, -1.0)).rgb +
    texture2D(tSource, vUv + uTexel * vec2(1.0, -1.0)).rgb +
    texture2D(tSource, vUv + uTexel * vec2(-1.0, 1.0)).rgb +
    texture2D(tSource, vUv + uTexel * vec2(1.0, 1.0)).rgb), 1.0);
}
`;

/** Spreads a smaller picture over the next bigger one, softly, and adds it to that. */
const WIDER_FRAGMENT = /* glsl */ `
uniform sampler2D tSource;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 sum = texture2D(tSource, vUv).rgb * 4.0;
  sum += texture2D(tSource, vUv + uTexel * vec2(-1.0, 0.0)).rgb * 2.0;
  sum += texture2D(tSource, vUv + uTexel * vec2(1.0, 0.0)).rgb * 2.0;
  sum += texture2D(tSource, vUv + uTexel * vec2(0.0, -1.0)).rgb * 2.0;
  sum += texture2D(tSource, vUv + uTexel * vec2(0.0, 1.0)).rgb * 2.0;
  sum += texture2D(tSource, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
  sum += texture2D(tSource, vUv + uTexel * vec2(1.0, -1.0)).rgb;
  sum += texture2D(tSource, vUv + uTexel * vec2(-1.0, 1.0)).rgb;
  sum += texture2D(tSource, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  gl_FragColor = vec4(sum / 16.0, 1.0);
}
`;

/**
 * Picture and glow together, onto the screen. The renderer adds its own tone mapping
 * and the screen's colour encoding where the two includes stand, exactly as it does for
 * everything drawn straight to the screen; the grade works on the encoded colour.
 */
const FINAL_FRAGMENT = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform float uBloom;
uniform float uGrade;
varying vec2 vUv;
void main() {
  vec3 colour = texture2D(tScene, vUv).rgb + texture2D(tBloom, vUv).rgb * uBloom;
  gl_FragColor = vec4(colour, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>

  vec3 shown = clamp(gl_FragColor.rgb, 0.0, 1.0);
  float grey = dot(shown, vec3(0.2126, 0.7152, 0.0722));
  shown = mix(vec3(grey), shown, 1.0 + ${GRADE.saturation.toFixed(3)} * uGrade);
  shown = clamp(shown, 0.0, 1.0);
  shown = mix(shown, shown * shown * (3.0 - 2.0 * shown), ${GRADE.contrast.toFixed(3)} * uGrade);
  vec2 fromMiddle = vUv * 2.0 - 1.0;
  shown *= 1.0 - ${GRADE.vignette.toFixed(3)} * uGrade * dot(fromMiddle, fromMiddle) * 0.5;
  // A grain finer than the eye sees keeps smooth skies from showing steps of colour.
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor.rgb = shown + (grain - 0.5) / 255.0;
}
`;

function quadMaterial(
  fragmentShader: string,
  uniforms: Record<string, { value: unknown }>,
  toScreen = false,
): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: QUAD_VERTEX,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    // Only the last pass is shown: only it gets the renderer's tone mapping.
    toneMapped: toScreen,
    fog: false,
  });
}

function hdrTarget(width: number, height: number, view?: { samples: number }): WebGLRenderTarget {
  const target = new WebGLRenderTarget(width, height, {
    type: HalfFloatType,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    // Only the view itself needs depth, and samples for smooth edges.
    depthBuffer: view !== undefined,
    samples: view?.samples ?? 0,
  });
  target.texture.generateMipmaps = false;
  return target;
}

export class PostProcess {
  private scene: WebGLRenderTarget;
  private levels: WebGLRenderTarget[] = [];
  private readonly bright = quadMaterial(BRIGHT_FRAGMENT, {
    tSource: { value: null },
    uTexel: { value: new Vector2() },
    uThreshold: { value: 1 },
    uKnee: { value: 0.5 },
    uCeiling: { value: 16 },
  });
  private readonly smaller = quadMaterial(SMALLER_FRAGMENT, {
    tSource: { value: null },
    uTexel: { value: new Vector2() },
  });
  private readonly wider = quadMaterial(WIDER_FRAGMENT, {
    tSource: { value: null },
    uTexel: { value: new Vector2() },
  });
  private readonly final = quadMaterial(
    FINAL_FRAGMENT,
    {
      tScene: { value: null },
      tBloom: { value: null },
      uBloom: { value: 0 },
      uGrade: { value: 0 },
    },
    true,
  );
  private readonly quad = new FullScreenQuad(this.bright);
  private width = 0;
  private height = 0;

  constructor(readonly settings: PostSettings) {
    this.wider.blending = AdditiveBlending;
    this.scene = hdrTarget(1, 1, { samples: settings.samples });
  }

  /** The size of the picture in pixels of the screen. */
  setSize(width: number, height: number): void {
    const w = Math.max(Math.floor(width), 1);
    const h = Math.max(Math.floor(height), 1);
    if (w === this.width && h === this.height) {
      return;
    }
    this.width = w;
    this.height = h;
    this.scene.setSize(w, h);
    const sizes = this.settings.bloom > 0 ? bloomSizes(w, h, BLOOM.levels) : [];
    for (const target of this.levels) {
      target.dispose();
    }
    this.levels = sizes.map(([levelWidth, levelHeight]) => hdrTarget(levelWidth, levelHeight));
  }

  /** Draws the view into the picture that is worked on. Ends with the screen as the target again. */
  drawScene(renderer: WebGLRenderer, scene: Scene, camera: Camera): void {
    renderer.setRenderTarget(this.scene);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
  }

  /**
   * Makes the glow and puts the finished picture on the screen.
   * @param exposure the renderer's exposure for this picture
   * @param night how dark it is, 0 by day to 1 when the lamps are fully on
   */
  finish(renderer: WebGLRenderer, exposure: number, night = 0): void {
    const dark = Math.min(Math.max(night, 0), 1);
    const threshold = BLOOM.threshold.day + (BLOOM.threshold.night - BLOOM.threshold.day) * dark;
    const strength = BLOOM.strength.day + (BLOOM.strength.night - BLOOM.strength.day) * dark;
    const { quad, levels } = this;
    const wasAutoClear = renderer.autoClear;
    const first = levels[0];
    if (first) {
      // What glows, at half size. Brightness counts as it will be shown.
      const scale = 1 / Math.max(exposure, 1e-4);
      const bright = this.bright.uniforms;
      setSource(bright, this.scene);
      (bright.uThreshold as { value: number }).value = threshold * scale;
      (bright.uKnee as { value: number }).value = BLOOM.knee * scale;
      (bright.uCeiling as { value: number }).value = BLOOM.ceiling * scale;
      quad.material = this.bright;
      renderer.setRenderTarget(first);
      quad.render(renderer);

      // Smaller and smaller ...
      quad.material = this.smaller;
      for (let level = 1; level < levels.length; level++) {
        const from = levels[level - 1];
        const to = levels[level];
        if (from && to) {
          setSource(this.smaller.uniforms, from);
          renderer.setRenderTarget(to);
          quad.render(renderer);
        }
      }
      // ... and back up, each added to the one above it.
      renderer.autoClear = false;
      quad.material = this.wider;
      for (let level = levels.length - 1; level > 0; level--) {
        const from = levels[level];
        const to = levels[level - 1];
        if (from && to) {
          setSource(this.wider.uniforms, from);
          renderer.setRenderTarget(to);
          quad.render(renderer);
        }
      }
      renderer.autoClear = wasAutoClear;
    }

    const final = this.final.uniforms;
    (final.tScene as { value: unknown }).value = this.scene.texture;
    (final.tBloom as { value: unknown }).value = first?.texture ?? null;
    (final.uBloom as { value: number }).value = first
      ? (this.settings.bloom * strength) / levels.length
      : 0;
    (final.uGrade as { value: number }).value = this.settings.grade;
    quad.material = this.final;
    renderer.setRenderTarget(null);
    quad.render(renderer);
  }

  dispose(): void {
    this.scene.dispose();
    for (const target of this.levels) {
      target.dispose();
    }
    this.levels = [];
    for (const material of [this.bright, this.smaller, this.wider, this.final]) {
      material.dispose();
    }
    this.quad.dispose();
  }
}

function setSource(uniforms: ShaderMaterial['uniforms'], from: WebGLRenderTarget): void {
  (uniforms.tSource as { value: unknown }).value = from.texture;
  (uniforms.uTexel as { value: Vector2 }).value.set(1 / from.width, 1 / from.height);
}
