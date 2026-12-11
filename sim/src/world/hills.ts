import type { Hit, Vec3 } from './collision';
import { disposeTree } from './dispose';
import type { Environment, LightingProfile, WorldContext, WorldStats } from './environment';
import { landingMark } from './landingMark';
import type { ChunkBuilder } from './terrain/chunkBuilder';
import { createHeightField, type TerrainShape } from './terrain/heightField';
import { Terrain } from './terrain/terrain';
import type { TerrainLook } from './terrain/terrainMaterial';
import { createChunkBuilder } from './terrain/workerBuilder';

/** Radius of the landing mark at the start, in metres. */
const PAD_RADIUS_M = 1.5;

/**
 * Rolling grassland: hills a kilometre across that rise and fall by some 60 m, with
 * smaller humps and a few sharper crests on them. Most slopes are gentle, around 10°;
 * the steepest reach nearly 40°. The start is levelled for the landing pad.
 */
export function hillsShape(seed: number): TerrainShape {
  const land: TerrainShape = {
    seed,
    baseHeight: 0,
    amplitude: 150,
    wavelength: 1100,
    octaves: 7,
    gain: 0.5,
    lacunarity: 2.1,
    ridge: 0.35,
    flats: [],
  };
  const start = startSpot(land);
  return {
    ...land,
    offsetX: start.x,
    offsetZ: start.z,
    flats: [{ x: 0, z: 0, radius: 5, blend: 28 }],
  };
}

/** The start is looked for this far from the middle of the land, in steps of this size, in metres. */
const START_SEARCH_REACH_M = 800;
const START_SEARCH_STEP_M = 40;
/** The height a start should have: a little below the middle, so there are hills to look up at. */
const START_HEIGHT_M = -12;

/**
 * A good place to start: nearly level ground part of the way down a slope, not a bare
 * top with nothing to see and not the bottom of a hollow. The same for the same seed.
 */
export function startSpot(land: TerrainShape): { x: number; z: number } {
  const field = createHeightField(land);
  let best = { x: 0, z: 0 };
  let bestScore = Infinity;
  for (let z = -START_SEARCH_REACH_M; z <= START_SEARCH_REACH_M; z += START_SEARCH_STEP_M) {
    for (let x = -START_SEARCH_REACH_M; x <= START_SEARCH_REACH_M; x += START_SEARCH_STEP_M) {
      const reach = 6;
      const rise = Math.hypot(
        field.sample(x + reach, z) - field.sample(x - reach, z),
        field.sample(x, z + reach) - field.sample(x, z - reach),
      );
      // Metres off the wanted height, plus a penalty for sloping ground.
      const score = Math.abs(field.sample(x, z) - START_HEIGHT_M) + (rise / (2 * reach)) * 120;
      if (score < bestScore) {
        bestScore = score;
        best = { x, z };
      }
    }
  }
  return best;
}

/** Lush in the hollows, grass on the slopes, dry on the tops, bare rock where it is steep. */
export const HILLS_LOOK: TerrainLook = {
  low: 0x4c6a3a,
  mid: 0x6a8a48,
  high: 0x9c9a62,
  steep: 0x74766c,
  lowBelow: -30,
  lowBlend: 20,
  highAbove: 22,
  highBlend: 25,
  steepFrom: 25,
  steepTo: 35,
  borderWander: 8,
  grain: 0.32,
};

const LIGHTING: LightingProfile = {
  sky: [150, 190, 232],
  hazeStart: 500,
  hazeEnd: 4400,
  sunColor: 0xfff2dd,
  sunStrength: 2.6,
  skyLightColor: 0xcfe2ff,
  groundLightColor: 0x55633f,
  skyLightStrength: 1.3,
};

/**
 * Hills: the first place made by the terrain engine. Land without end, different for
 * every seed, with a landing pad at the start.
 */
export class Hills implements Environment {
  readonly id = 'hills';
  readonly name = 'Hills';
  readonly lighting = LIGHTING;
  readonly spawn = { position: { x: 0, y: 0, z: 0 }, headingDeg: 0 };

  private terrain: Terrain | null = null;
  private root: WorldContext['root'] | null = null;

  /** @param makeBuilder how land is built; tests build it on their own thread */
  constructor(
    private readonly makeBuilder: (shape: TerrainShape) => ChunkBuilder = createChunkBuilder,
  ) {}

  async load(ctx: WorldContext): Promise<void> {
    this.root = ctx.root;
    const shape = hillsShape(ctx.seed);
    const terrain = new Terrain({
      shape,
      look: HILLS_LOOK,
      root: ctx.root,
      builder: this.makeBuilder(shape),
      land: ctx.detail?.land,
    });
    this.terrain = terrain;

    const ground = terrain.heightAt(0, 0);
    this.spawn.position.y = ground;
    const pad = landingMark(0, ground, 0, PAD_RADIUS_M);
    ctx.root.add(pad);

    // Everything a pilot standing at the start can see, before the first frame.
    await terrain.prepare({ x: 0, y: ground + 2, z: 0 }, (done) => {
      ctx.progress(done);
    });
  }

  update(frame: { camera: Vec3 }): void {
    this.terrain?.update(frame.camera);
  }

  dispose(): void {
    this.terrain?.dispose();
    this.terrain = null;
    if (this.root) {
      disposeTree(this.root); // what is left in the root: the landing mark
      this.root = null;
    }
  }

  heightAt(x: number, z: number): number {
    return this.terrain?.heightAt(x, z) ?? 0;
  }

  /** Nothing stands on the hills: the land is the surface. */
  landAt(x: number, z: number): number {
    return this.heightAt(x, z);
  }

  raycast(origin: Vec3, direction: Vec3, maxDistance: number): Hit | null {
    return this.terrain?.raycast(origin, direction, maxDistance) ?? null;
  }

  stats(): WorldStats {
    return { ...this.terrain?.stats() };
  }
}
