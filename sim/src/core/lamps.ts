import {
  AdditiveBlending,
  BufferGeometry,
  CircleGeometry,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Points,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector2,
  Vector4,
  type WebGLRenderer,
} from 'three';

/**
 * Lamps: street lights, lanterns, beacons, the lights of a ship or of the aircraft. A
 * lamp is a plain record. A set of them is drawn as two things: every lamp as a glowing
 * point that keeps a size on the screen however far off it is, and, for lamps that stand
 * over a surface, a pool of light on that surface. Neither lights anything else: no lamp
 * costs the rest of the picture anything.
 *
 * Lamps blink by simulated time, so a picture of them is repeatable.
 */

export type LampRgb = readonly [number, number, number];

export interface Lamp {
  x: number;
  y: number;
  z: number;
  color: LampRgb;
  /** How wide its glow is, in metres. */
  size: number;
  /** How bright: 1 is a street lamp. */
  power?: number;
  /** A lamp that flashes: seconds from one flash to the next, and the share of that time it is lit. */
  period?: number;
  lit?: number;
  /** Where in its period it starts, 0 to 1. */
  phase?: number;
  /** Lit by day as well. Other lamps follow the hour (`lampsOn`). */
  always?: boolean;
  /**
   * A lamp with two beams that turn level, like a lighthouse's: seconds for one turn, and
   * how many times brighter it is to an eye that a beam points at. At time 0 the beams
   * point along +x and -x, and they turn from +x towards +z. Such a lamp must not be
   * turned by what it hangs in.
   */
  beam?: { turn: number; flare: number };
  /**
   * The pool of light on the surface under it: its radius in metres and the height of that
   * surface. It lies under the lamp unless `x` and `z` say where.
   */
  pool?: { radius: number; y: number; strength?: number; x?: number; z?: number };
}

/** Warm street light, the white of a lantern, and the colours of marks and of a ship. */
export const LAMP_COLOURS = {
  street: [1, 0.72, 0.42],
  white: [1, 0.96, 0.88],
  red: [1, 0.12, 0.08],
  green: [0.15, 1, 0.35],
  amber: [1, 0.6, 0.12],
} as const satisfies Record<string, LampRgb>;

/** How far a lamp is lit at a moment, 0 or 1: steady lamps always, flashing ones in their turn. */
export function lampLit(lamp: Pick<Lamp, 'period' | 'lit' | 'phase'>, time: number): number {
  if (!lamp.period || lamp.period <= 0) {
    return 1;
  }
  const turn = time / lamp.period + (lamp.phase ?? 0);
  return turn - Math.floor(turn) < (lamp.lit ?? 0.5) ? 1 : 0;
}

/** A glow is never drawn smaller than this many pixels, and never wider than the second number. */
export const GLOW_MIN_PX = 2.2;
export const GLOW_MAX_PX = 96;
/** How bright the heart of a street lamp's glow is, against a fully lit white surface. */
export const GLOW_BRIGHTNESS = 3;
/** The light of a pool in its middle, against a fully lit white surface. */
export const POOL_BRIGHTNESS = 0.2;
/**
 * How narrow a turning beam is: an eye this many degrees off its middle sees half of it.
 * The power is what makes it so in the shader.
 */
export const BEAM_HALF_DEG = 2.2;
const BEAM_SHARPNESS = Math.log(0.5) / Math.log(Math.cos((BEAM_HALF_DEG * Math.PI) / 180));
/** A pool lies this far above its surface. */
const POOL_LIFT_M = 0.012;

const GLOW_VERTEX = /* glsl */ `
attribute vec3 aColor;
attribute vec4 aLamp; // size in metres, power, lit by day, unused
attribute vec3 aBlink; // period, share lit, phase
attribute vec2 aBeam; // seconds for one turn of its beams, times brighter in a beam
uniform float uTime;
uniform float uOn;
uniform float uPixels; // half the height of the picture in pixels
uniform float uPixelRatio; // pixels of the picture for one pixel of the page
varying vec3 vColor;
varying float vFogDepth;
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vFogDepth = -mvPosition.z;
  float lit = max(aLamp.z, uOn);
  if (aBlink.x > 0.0) {
    lit *= step(fract(uTime / aBlink.x + aBlink.z), aBlink.y);
  }
  float power = aLamp.y;
  float wide = aLamp.x;
  if (aBeam.x > 0.0) {
    vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
    vec2 toEye = normalize(cameraPosition.xz - world.xz);
    float turned = 6.2831853 * uTime / aBeam.x;
    float inBeam = pow(abs(dot(toEye, vec2(cos(turned), sin(turned)))), ${BEAM_SHARPNESS.toFixed(1)});
    power *= 1.0 + aBeam.y * inBeam;
    wide *= 1.0 + 1.5 * inBeam;
  }
  float wanted = wide * projectionMatrix[1][1] * uPixels / max(0.01, -mvPosition.z);
  float least = ${GLOW_MIN_PX.toFixed(1)} * uPixelRatio;
  float size = clamp(wanted, least, ${GLOW_MAX_PX.toFixed(1)} * uPixelRatio);
  // A lamp too far off to fill its smallest size is dimmer instead, but never gone.
  float far = clamp(wanted / least, 0.0, 1.0);
  vColor = aColor * power * lit * mix(0.25, 1.0, far);
  // Nothing is drawn smaller than a pixel: what should be is dimmer by its area instead.
  if (size < 1.0) {
    vColor *= size * size;
    size = 1.0;
  }
  gl_PointSize = lit > 0.0 ? size : 0.0;
  if (lit <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
}
`;

const GLOW_FRAGMENT = /* glsl */ `
uniform vec3 fogColor;
uniform float fogNear;
uniform float fogFar;
varying vec3 vColor;
varying float vFogDepth;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d >= 1.0) discard;
  // A hard bright heart and a soft glow round it.
  float glow = pow(1.0 - d, 2.4) * 0.6 + smoothstep(0.34, 0.1, d);
  float haze = 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
  gl_FragColor = vec4(vColor * glow * haze * ${GLOW_BRIGHTNESS.toFixed(1)}, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const POOL_VERTEX = /* glsl */ `
attribute vec4 aPool; // red, green, blue, lit by day
uniform float uOn;
varying vec2 vAt;
varying vec3 vColor;
varying float vFogDepth;
void main() {
  vAt = position.xz;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vFogDepth = -mvPosition.z;
  vColor = aPool.rgb * max(aPool.a, uOn);
}
`;

const POOL_FRAGMENT = /* glsl */ `
uniform vec3 fogColor;
uniform float fogNear;
uniform float fogFar;
varying vec2 vAt;
varying vec3 vColor;
varying float vFogDepth;
void main() {
  float d = length(vAt);
  float light = pow(max(0.0, 1.0 - d), 1.6);
  float haze = 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
  gl_FragColor = vec4(vColor * light * haze, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const size = new Vector2();
const viewport = new Vector4();
const matrix = new Matrix4();

/** Draws a set of lamps. Add `object` to the scenery; free it with `dispose`. */
export class Lamps {
  readonly object = new Group();
  readonly count: number;
  readonly pools: number;
  private readonly glow: ShaderMaterial;
  private readonly pool: ShaderMaterial | null = null;
  private readonly points: Points;
  private readonly discs: InstancedMesh | null = null;
  /** Whether a pool belongs to a lamp that is lit by day as well. */
  private readonly poolByDay: boolean;

  constructor(lamps: readonly Lamp[], name = 'lamps') {
    this.object.name = name;
    this.count = lamps.length;

    const geometry = new BufferGeometry();
    const positions: number[] = [];
    const colours: number[] = [];
    const settings: number[] = [];
    const blinks: number[] = [];
    const beams: number[] = [];
    for (const lamp of lamps) {
      beams.push(lamp.beam?.turn ?? 0, lamp.beam?.flare ?? 0);
      positions.push(lamp.x, lamp.y, lamp.z);
      colours.push(...lamp.color);
      settings.push(lamp.size, lamp.power ?? 1, lamp.always ? 1 : 0, 0);
      blinks.push(lamp.period ?? 0, lamp.lit ?? 0.5, lamp.phase ?? 0);
    }
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new Float32BufferAttribute(colours, 3));
    geometry.setAttribute('aLamp', new Float32BufferAttribute(settings, 4));
    geometry.setAttribute('aBlink', new Float32BufferAttribute(blinks, 3));
    geometry.setAttribute('aBeam', new Float32BufferAttribute(beams, 2));
    geometry.computeBoundingSphere();

    this.glow = new ShaderMaterial({
      name: `${name}-glow`,
      vertexShader: GLOW_VERTEX,
      fragmentShader: GLOW_FRAGMENT,
      uniforms: {
        ...UniformsUtils.clone(UniformsLib.fog),
        uTime: { value: 0 },
        uOn: { value: 0 },
        uPixels: { value: 360 },
        uPixelRatio: { value: 1 },
      },
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    this.points = new Points(geometry, this.glow);
    this.points.name = `${name}-glow`;
    // Lamps are drawn over everything else that is see-through, the water included.
    this.points.renderOrder = 6;
    this.points.onBeforeRender = (renderer: WebGLRenderer) => {
      // The picture may be a small one in a corner of the canvas (the exposure meter):
      // lamps keep their share of it.
      renderer.getDrawingBufferSize(size);
      renderer.getCurrentViewport(viewport);
      const uniforms = this.glow.uniforms;
      if (uniforms.uPixels && uniforms.uPixelRatio) {
        uniforms.uPixels.value = viewport.w / 2;
        uniforms.uPixelRatio.value = (renderer.getPixelRatio() * viewport.w) / Math.max(1, size.y);
      }
    };
    this.object.add(this.points);

    const withPool = lamps.filter((lamp) => lamp.pool);
    this.pools = withPool.length;
    this.poolByDay = withPool.some((lamp) => lamp.always);
    if (withPool.length > 0) {
      const disc = new CircleGeometry(1, 20);
      disc.rotateX(-Math.PI / 2);
      this.pool = new ShaderMaterial({
        name: `${name}-pools`,
        vertexShader: POOL_VERTEX,
        fragmentShader: POOL_FRAGMENT,
        uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uOn: { value: 0 } },
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
        fog: true,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      });
      const discs = new InstancedMesh(disc, this.pool, withPool.length);
      discs.name = `${name}-pools`;
      const tints = new Float32Array(withPool.length * 4);
      withPool.forEach((lamp, index) => {
        const pool: NonNullable<Lamp['pool']> = lamp.pool ?? { radius: 1, y: 0 };
        matrix.makeScale(pool.radius, 1, pool.radius);
        matrix.setPosition(pool.x ?? lamp.x, pool.y + POOL_LIFT_M, pool.z ?? lamp.z);
        discs.setMatrixAt(index, matrix);
        const strength = (pool.strength ?? 1) * POOL_BRIGHTNESS;
        tints[index * 4] = lamp.color[0] * strength;
        tints[index * 4 + 1] = lamp.color[1] * strength;
        tints[index * 4 + 2] = lamp.color[2] * strength;
        tints[index * 4 + 3] = lamp.always ? 1 : 0;
      });
      disc.setAttribute('aPool', new InstancedBufferAttribute(tints, 4));
      discs.instanceMatrix.needsUpdate = true;
      discs.computeBoundingSphere();
      discs.renderOrder = 5;
      this.discs = discs;
      this.object.add(discs);
    }
  }

  /** Sets the moment: simulated time for the flashing, and how far lamps are switched on. */
  update(time: number, lampsOn: number): void {
    const { uTime, uOn } = this.glow.uniforms;
    if (uTime && uOn) {
      uTime.value = time;
      uOn.value = lampsOn;
    }
    const poolOn = this.pool?.uniforms.uOn;
    if (poolOn) {
      poolOn.value = lampsOn;
    }
    // Nothing to draw of a pool by day.
    if (this.discs) {
      this.discs.visible = lampsOn > 0 || this.poolByDay;
    }
  }

  /** How far lamps are switched on, as last set. */
  get on(): number {
    return (this.glow.uniforms.uOn?.value as number | undefined) ?? 0;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.points.geometry.dispose();
    this.glow.dispose();
    this.discs?.geometry.dispose();
    this.discs?.dispose();
    this.pool?.dispose();
  }
}
