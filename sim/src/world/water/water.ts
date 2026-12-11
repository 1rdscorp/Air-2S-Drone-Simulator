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
import type { SceneLight } from '../../sky/skyModel';
import type { Vec3 } from '../collision';
import type { LightingProfile } from '../environment';
import { buildSurfaceGrid } from './surfaceGrid';
import {
  createWaterMaterial,
  createWaterNoise,
  setWaterLight,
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
   * Height of the bed under the water. The depth is measured from it once, when the
   * water is made: over a lake (`bounds`), or over `depthArea` of water without an end.
   * Left out: the water is `depth` deep everywhere.
   */
  bed?: (x: number, z: number) => number;
  /**
   * For water without an end: the square in which the depth is measured from `bed`,
   * given by its centre and the length of its side in metres. It must hold every shore;
   * outside it the water is `depth` deep. With `beyond: 'edge'` the water outside is
   * instead as deep as at the nearest edge of the square: for a straight coast that
   * runs on and on, measured only where it has bays.
   */
  depthArea?: { x: number; z: number; side: number; beyond?: 'open' | 'edge' };
  /** The measured square is this many pixels wide at the most. Left out: fine enough for islands. */
  depthMapPx?: number;
  /** Depth where it is not measured, in metres. */
  depth?: number;
  /** How far the surface is drawn from the viewer, in metres. */
  reach?: number;
  /** Points round each ring of the surface. More shows shorter waves further away. */
  segments?: number;
  /** The surface has this many times as many points round the viewer: the graphics quality. Left out: 1. */
  detail?: number;
}

/** One measured depth for about every so many metres of a lake. */
const DEPTH_TEXEL_M = 3;
const DEPTH_MAP_MAX_PX = 256;
/** A sea with islands is far bigger than a lake; its depth map may be this many pixels wide. */
const SEA_DEPTH_MAP_MAX_PX = 2048;
/** Depths are kept between these, in metres; below zero the bed stands out of the water. */
const DEPTH_MIN_M = -6;
const DEPTH_MAX_M = 80;

const DEFAULT_REACH_M = 16000;
const DEFAULT_SEGMENTS = 192;
const INNER_RADIUS_M = 0.6;

/**
 * The fine grain, the foam and the patches of sea where whitecaps break drift this fast,
 * in turns of the pattern per second.
 *
 * The shader is handed each drift as a part of a turn, wrapped back to 0 at every whole
 * turn. The pattern repeats once per turn, so the shader may add a drift, or a whole
 * multiple of it, and nothing jumps at the wrap. A part of a drift would jump: anything
 * that drifts slower gets its own speed here and its own wrapped turn.
 */
const DRIFT = {
  x: 0.011,
  z: 0.007,
  foamX: 0.017,
  foamZ: -0.012,
  capsX: 0.0051,
  capsZ: -0.0036,
};
/** How fast the foam laps at the shore, in radians per second. */
const LAP_SPEED = 1.3;
/** Seconds between two lines of surf where the look does not say. */
const SURF_PERIOD_S = 8;

/** A sea is measured in blocks of this many pixels; see `measureDepths`. */
const DEPTH_BLOCK_PX = 16;
/** A block whose corners and middle are all deeper than this is not measured pixel by pixel, in metres. */
const DEPTH_BLOCK_DEEP_M = 24;

/**
 * The depth of the water over its bed at the middle of every pixel of a square, which is
 * where the graphics card reads it.
 *
 * With `skipDeep`, the square is gone through in blocks. Where a block is deep at its
 * corners and its middle, or stands high and dry at all of them, its pixels are filled
 * in from the corners instead of being measured: a sea is mostly deep water, where the
 * exact depth cannot be seen, land well above the water does not count at all, and
 * measuring millions of spots would hold up the loading.
 */
export function measureDepths(
  area: { x0: number; z0: number; side: number },
  px: number,
  level: number,
  bed: (x: number, z: number) => number,
  skipDeep: boolean,
): Float32Array {
  const depths = new Float32Array(px * px);
  const depthAt = (x: number, z: number): number =>
    Math.min(DEPTH_MAX_M, Math.max(DEPTH_MIN_M, level - bed(x, z)));
  const place = (pixel: number): number => ((pixel + 0.5) / px) * area.side;
  const block = skipDeep ? DEPTH_BLOCK_PX : px;
  for (let row0 = 0; row0 < px; row0 += block) {
    for (let column0 = 0; column0 < px; column0 += block) {
      const rows = Math.min(block, px - row0);
      const columns = Math.min(block, px - column0);
      let corners: [number, number, number, number] | null = null;
      if (skipDeep) {
        // Corners at the middles of the block's outermost pixels, so blocks join up.
        const west = area.x0 + place(column0);
        const east = area.x0 + place(column0 + columns - 1);
        const north = area.z0 + place(row0);
        const south = area.z0 + place(row0 + rows - 1);
        const found: [number, number, number, number] = [
          depthAt(west, north),
          depthAt(east, north),
          depthAt(west, south),
          depthAt(east, south),
        ];
        const middle = depthAt((west + east) / 2, (north + south) / 2);
        if (
          Math.min(middle, ...found) > DEPTH_BLOCK_DEEP_M ||
          Math.max(middle, ...found) <= DEPTH_MIN_M
        ) {
          corners = found;
        }
      }
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < columns; c++) {
          let depth: number;
          if (corners) {
            const fx = columns > 1 ? c / (columns - 1) : 0;
            const fz = rows > 1 ? r / (rows - 1) : 0;
            const top = corners[0] + (corners[1] - corners[0]) * fx;
            const bottom = corners[2] + (corners[3] - corners[2]) * fx;
            depth = top + (bottom - top) * fz;
          } else {
            depth = depthAt(area.x0 + place(column0 + c), area.z0 + place(row0 + r));
          }
          depths[(row0 + r) * px + column0 + c] = depth;
        }
      }
    }
  }
  return depths;
}

/** Measures the depth of the water over its bed, over a square, into a texture. */
function bakeDepthMap(
  area: { x0: number; z0: number; side: number },
  px: number,
  level: number,
  bed: (x: number, z: number) => number,
  skipDeep: boolean,
): { texture: DataTexture; x0: number; z0: number; side: number; beyond?: 'open' | 'edge' } {
  const { x0, z0, side } = area;
  const depths = measureDepths(area, px, level, bed, skipDeep);
  const data = new Uint16Array(px * px);
  for (let i = 0; i < data.length; i++) {
    data[i] = DataUtils.toHalfFloat(depths[i] ?? 0);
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

/** The depth map of a lake (the square round it) or of a stretch of sea (`depthArea`). */
function bakeDepths(
  options: WaterOptions,
  bed: (x: number, z: number) => number,
): ReturnType<typeof bakeDepthMap> | null {
  const { bounds, depthArea } = options;
  if (bounds) {
    const side = bounds.radius * 2 + DEPTH_TEXEL_M * 4;
    const px = Math.min(DEPTH_MAP_MAX_PX, Math.max(16, Math.ceil(side / DEPTH_TEXEL_M)));
    const area = { x0: bounds.x - side / 2, z0: bounds.z - side / 2, side };
    return bakeDepthMap(area, px, options.level, bed, false);
  }
  if (depthArea) {
    const { side } = depthArea;
    const px = options.depthMapPx ?? Math.ceil(side / DEPTH_TEXEL_M);
    const area = { x0: depthArea.x - side / 2, z0: depthArea.z - side / 2, side };
    return {
      ...bakeDepthMap(
        area,
        Math.min(SEA_DEPTH_MAP_MAX_PX, Math.max(16, px)),
        options.level,
        bed,
        true,
      ),
      beyond: depthArea.beyond ?? 'open',
    };
  }
  return null;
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
  private light: SceneLight | null = null;
  private readonly root: Object3D;
  private readonly surfPeriod: number;

  constructor(options: WaterOptions) {
    this.surfPeriod = options.look.surf?.period ?? SURF_PERIOD_S;
    this.level = options.level;
    this.waves = options.waves;
    this.crest = crestHeight(options.waves.shape);
    this.bounds = options.bounds ?? null;
    this.reach = options.reach ?? DEFAULT_REACH_M;
    this.root = options.root;

    const grid = buildSurfaceGrid({
      // A multiple of 8, so that the rings stay even all the way round.
      segments:
        options.detail === undefined || options.detail === 1
          ? (options.segments ?? DEFAULT_SEGMENTS)
          : Math.max(
              Math.round(((options.segments ?? DEFAULT_SEGMENTS) * options.detail) / 8) * 8,
              16,
            ),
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

    const baked = options.bed ? bakeDepths(options, options.bed) : null;
    this.depthMap = baked?.texture ?? null;
    this.noise = createWaterNoise(options.seed);

    const material = createWaterMaterial({
      look: options.look,
      lighting: options.lighting,
      waves: createWaveUniforms(options.waves),
      noise: this.noise,
      level: this.level,
      ...(options.bounds ? { bounds: options.bounds } : {}),
      ...(baked ? { depthMap: baked } : {}),
      crest: this.crest,
      openDepth: options.depth ?? DEPTH_MAX_M,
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

  /**
   * Moves the waves to `time` (simulated seconds) and the grid to the viewer, and gives
   * the water the light of the moment when it is told it.
   */
  update(time: number, camera: Vec3, light?: SceneLight): void {
    if (light && light !== this.light) {
      this.light = light;
      setWaterLight(this.uniforms, light);
    }
    setWaveTime(this.uniforms, this.waves, time);
    this.uniforms.uCentre.value.set(camera.x, camera.z);
    const turns = (speed: number): number => (time * speed) % 1;
    this.uniforms.uDrift.value.set(
      turns(DRIFT.x),
      turns(DRIFT.z),
      turns(DRIFT.foamX),
      turns(DRIFT.foamZ),
    );
    this.uniforms.uCapDrift.value.set(turns(DRIFT.capsX), turns(DRIFT.capsZ));
    this.uniforms.uLap.value = (time * LAP_SPEED) % (2 * Math.PI);
    this.uniforms.uSurfTurn.value = turns(1 / this.surfPeriod);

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
