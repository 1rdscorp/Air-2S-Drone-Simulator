import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  ClampToEdgeWrapping,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  Mesh,
  NoBlending,
  NoColorSpace,
  type Object3D,
  RedFormat,
  Scene,
  ShaderMaterial,
  Vector2,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { SUN_OFFSET } from '../../core/baseScene';
import type { Vec3 } from '../collision';
import type { LightingProfile } from '../environment';
import { buildSurfaceGrid } from './surfaceGrid';
import {
  createWaterMaterial,
  createWaterNoise,
  type WaterLook,
  type WaterUniforms,
} from './waterMaterial';
import { createWaveUniforms, setWaveTime, WAVE_HEIGHT_GLSL, type WaveUniforms } from './waveShader';
import { crestHeight, waveHeight, type WaveSet } from './waves';

/** A lake or a pond: a disc of water. */
export interface WaterBounds {
  x: number;
  z: number;
  radius: number;
}

export interface WaterOptions {
  /** The surface is put in here. */
  root: Object3D;
  /** Height of the still water, in metres. */
  level: number;
  waves: WaveSet;
  look: WaterLook;
  lighting: LightingProfile;
  /** Seed for the foam and the fine grain of the surface. */
  seed: number;
  /** Where the water ends. Left out: it has no end. */
  bounds?: WaterBounds;
  /**
   * Height of the bed under the water. With `bounds`, the depth is measured from it
   * once, when the water is made. Left out: the water is `depth` deep everywhere.
   */
  bed?: (x: number, z: number) => number;
  /** Depth where no bed is given, in metres. */
  depth?: number;
  /** How far the surface is drawn from the viewer, in metres. */
  reach?: number;
  /** Points round each ring of the surface. More shows shorter waves further away. */
  segments?: number;
}

/** One measured depth for about every so many metres of a lake. */
const DEPTH_TEXEL_M = 3;
const DEPTH_MAP_MAX_PX = 256;
/** Depths are kept between these, in metres; below zero the bed stands out of the water. */
const DEPTH_MIN_M = -6;
const DEPTH_MAX_M = 80;

const DEFAULT_REACH_M = 16000;
const DEFAULT_SEGMENTS = 192;
const INNER_RADIUS_M = 0.6;

/** The fine grain and the foam drift this fast, in turns of the pattern per second. */
const DRIFT = { x: 0.011, z: 0.007, foamX: 0.017, foamZ: -0.012 };
/** How fast the foam laps at the shore, in radians per second. */
const LAP_SPEED = 1.3;

/** Measures the depth of the water over its bed, over the square round a lake. */
function bakeDepthMap(
  bounds: WaterBounds,
  level: number,
  bed: (x: number, z: number) => number,
): { texture: DataTexture; x0: number; z0: number; side: number } {
  const side = bounds.radius * 2 + DEPTH_TEXEL_M * 4;
  const px = Math.min(DEPTH_MAP_MAX_PX, Math.max(16, Math.ceil(side / DEPTH_TEXEL_M)));
  const x0 = bounds.x - side / 2;
  const z0 = bounds.z - side / 2;
  const data = new Uint16Array(px * px);
  for (let row = 0; row < px; row++) {
    for (let column = 0; column < px; column++) {
      // The middle of each pixel, which is where the graphics card reads it.
      const x = x0 + ((column + 0.5) / px) * side;
      const z = z0 + ((row + 0.5) / px) * side;
      const depth = Math.min(DEPTH_MAX_M, Math.max(DEPTH_MIN_M, level - bed(x, z)));
      data[row * px + column] = DataUtils.toHalfFloat(depth);
    }
  }
  const texture = new DataTexture(data, px, px, RedFormat, HalfFloatType);
  texture.name = 'water-depth';
  texture.colorSpace = NoColorSpace;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return { texture, x0, z0, side };
}

/**
 * Asks the graphics card for the height of the waves at one spot, with the very text the
 * water's own shader uses. It draws one pixel off screen whose colour is the height.
 * Only tests use it: it is how "the aircraft touches what is drawn" is checked.
 */
class WaveProbe {
  private readonly target = new WebGLRenderTarget(1, 1);
  private readonly scene = new Scene();
  private readonly camera = new Camera();
  private readonly material: ShaderMaterial;
  private readonly geometry = new BufferGeometry();
  private readonly pixel = new Uint8Array(4);

  /** @param range the largest height that can come out, in metres */
  constructor(
    waves: WaveUniforms,
    private readonly range: number,
  ) {
    // One triangle that covers the whole picture.
    this.geometry.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
    );
    this.material = new ShaderMaterial({
      name: 'water-probe',
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
      uniforms: { ...waves, uProbe: { value: new Vector2() }, uRange: { value: range } },
      vertexShader: /* glsl */ `
        void main() {
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        ${WAVE_HEIGHT_GLSL}
        uniform vec2 uProbe;
        uniform float uRange;
        void main() {
          // The height as a share of the range, written into two colours: coarse and fine.
          float share = clamp(waveHeightAt(uProbe, 0.0, 1.0) / uRange * 0.5 + 0.5, 0.0, 0.99999);
          float coarse = floor(share * 255.0);
          gl_FragColor = vec4(coarse / 255.0, fract(share * 255.0), 0.0, 1.0);
        }
      `,
    });
    const mesh = new Mesh(this.geometry, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  read(renderer: WebGLRenderer, x: number, z: number): number {
    (this.material.uniforms.uProbe as { value: Vector2 }).value.set(x, z);
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    renderer.readRenderTargetPixels(this.target, 0, 0, 1, 1, this.pixel);
    renderer.setRenderTarget(before);
    const share = ((this.pixel[0] ?? 0) + (this.pixel[1] ?? 0) / 255) / 255;
    return (share - 0.5) * 2 * this.range;
  }

  dispose(): void {
    this.target.dispose();
    this.material.dispose();
    this.geometry.dispose();
  }
}

/**
 * A stretch of water: a lake with a rim, or water without an end.
 *
 * It answers how high the surface is at a spot and a moment (`heightAt`), and draws that
 * same surface: a grid of points round the viewer, lifted by the waves on the graphics
 * card. Everything that moves depends on simulated time only.
 */
export class Water {
  readonly level: number;
  readonly waves: WaveSet;
  /** The highest the waves lift the surface above `level`, in metres. */
  readonly crest: number;
  private readonly bounds: WaterBounds | null;
  private readonly reach: number;
  private readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly uniforms: WaterUniforms;
  private readonly noise: DataTexture;
  private readonly depthMap: DataTexture | null;
  private probeTool: WaveProbe | null = null;
  private readonly root: Object3D;

  constructor(options: WaterOptions) {
    this.level = options.level;
    this.waves = options.waves;
    this.crest = crestHeight(options.waves.shape);
    this.bounds = options.bounds ?? null;
    this.reach = options.reach ?? DEFAULT_REACH_M;
    this.root = options.root;

    const grid = buildSurfaceGrid({
      segments: options.segments ?? DEFAULT_SEGMENTS,
      innerRadius: INNER_RADIUS_M,
      reach: this.reach,
    });
    const points = grid.positions.length / 2;
    const positions = new Float32Array(points * 3);
    for (let i = 0; i < points; i++) {
      positions[i * 3] = grid.positions[i * 2] ?? 0;
      positions[i * 3 + 2] = grid.positions[i * 2 + 1] ?? 0;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setIndex(new BufferAttribute(grid.indices, 1));

    const baked =
      options.bounds && options.bed ? bakeDepthMap(options.bounds, this.level, options.bed) : null;
    this.depthMap = baked?.texture ?? null;
    this.noise = createWaterNoise(options.seed);

    const length = Math.hypot(SUN_OFFSET.x, SUN_OFFSET.y, SUN_OFFSET.z);
    const material = createWaterMaterial({
      look: options.look,
      lighting: options.lighting,
      waves: createWaveUniforms(options.waves),
      noise: this.noise,
      level: this.level,
      ...(options.bounds ? { bounds: options.bounds } : {}),
      ...(baked ? { depthMap: baked } : {}),
      openDepth: options.depth ?? DEPTH_MAX_M,
      // TODO(step-17): the sun moves with the time of day.
      sunDirection: {
        x: SUN_OFFSET.x / length,
        y: SUN_OFFSET.y / length,
        z: SUN_OFFSET.z / length,
      },
      cellPerDistance: grid.cellPerDistance,
    });
    this.uniforms = material.uniforms as unknown as WaterUniforms;

    this.mesh = new Mesh(geometry, material);
    this.mesh.name = 'water';
    // The grid is wherever the viewer is, so it is never out of view as a whole.
    this.mesh.frustumCulled = false;
    // Before everything else that is see-through (the spinning propellers above it).
    this.mesh.renderOrder = -1;
    options.root.add(this.mesh);
  }

  /** Whether there is water over this spot at all (inside the rim of a lake). */
  covers(x: number, z: number): boolean {
    const { bounds } = this;
    return !bounds || Math.hypot(x - bounds.x, z - bounds.z) <= bounds.radius;
  }

  /**
   * Height of the water's surface over a spot at a moment, in metres, or null where this
   * water does not reach. Whether land stands out of it there is for the caller to say.
   * @param time simulated time in seconds
   */
  heightAt(x: number, z: number, time: number): number | null {
    return this.covers(x, z) ? this.level + waveHeight(this.waves.shape, x, z, time) : null;
  }

  /** Moves the waves to `time` (simulated seconds) and the grid to the viewer. */
  update(time: number, camera: Vec3): void {
    setWaveTime(this.uniforms, this.waves, time);
    this.uniforms.uCentre.value.set(camera.x, camera.z);
    const turns = (speed: number): number => (time * speed) % 1;
    this.uniforms.uDrift.value.set(
      turns(DRIFT.x),
      turns(DRIFT.z),
      turns(DRIFT.foamX),
      turns(DRIFT.foamZ),
    );
    this.uniforms.uLap.value = (time * LAP_SPEED) % (2 * Math.PI);

    const { bounds } = this;
    this.mesh.visible =
      !bounds || Math.hypot(camera.x - bounds.x, camera.z - bounds.z) - bounds.radius < this.reach;
  }

  /**
   * The height of the surface as the graphics card works it out, for comparing with
   * `heightAt`. Slow (it draws and reads back a pixel); for tests only.
   */
  probe(renderer: WebGLRenderer, x: number, z: number, time: number): number {
    this.probeTool ??= new WaveProbe(this.uniforms, this.crest * 1.25 + 0.01);
    setWaveTime(this.uniforms, this.waves, time);
    return this.level + this.probeTool.read(renderer, x, z);
  }

  dispose(): void {
    this.root.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.noise.dispose();
    this.depthMap?.dispose();
    this.probeTool?.dispose();
    this.probeTool = null;
  }
}
