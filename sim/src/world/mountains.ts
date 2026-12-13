import type { WebGLRenderer } from 'three';
import { type Gap, type Hit, Spans, type Vec3 } from './collision';
import { disposeTree } from './dispose';
import type {
  Environment,
  FrameState,
  LightingProfile,
  WorldContext,
  WorldStats,
} from './environment';
import { Forest, type TreeRules } from './forest';
import { ForestView } from './forestView';
import { landingMark } from './landingMark';
import { type MountainSite, mountainSite, SNOW_LINE_M, TREE_LINE_M } from './mountainsLand';
import type { ChunkBuilder } from './terrain/chunkBuilder';
import { basinWaterRadius, type TerrainShape } from './terrain/heightField';
import type { TerrainDetail } from './terrain/quadtree';
import { Terrain } from './terrain/terrain';
import type { TerrainLook } from './terrain/terrainMaterial';
import { createChunkBuilder } from './terrain/workerBuilder';
import { Water } from './water/water';
import type { WaterLook } from './water/waterMaterial';
import { makeWaves, type WaveRules } from './water/waves';

/** Radius of the landing mark at the start, in metres. */
const PAD_RADIUS_M = 1.5;

/**
 * Forest floor and meadow low down, thin alpine grass above the trees, snow on the
 * heights, and bare rock wherever it is too steep for anything to lie or grow.
 */
export const MOUNTAINS_LOOK: TerrainLook = {
  low: 0x66843f,
  mid: 0x8b8f62,
  high: 0xf3f6fa,
  steep: 0x6f6a64,
  lowBelow: TREE_LINE_M - 20,
  lowBlend: 70,
  highAbove: SNOW_LINE_M - 30,
  highBlend: 70,
  steepFrom: 34,
  steepTo: 46,
  borderWander: 28,
  grain: 0.3,
  cover: 0x2f4a2a,
};

/** Mountains are seen from far away: bigger tiles at the coarse end, the same 2 m at the fine end. */
export const MOUNTAINS_DETAIL: TerrainDetail = {
  rootSize: 8192,
  maxLevel: 7,
  cells: 32,
  splitFactor: 1.5,
  rootRing: 1,
};

const LIGHTING: LightingProfile = {
  sky: [126, 174, 228],
  hazeStart: 1500,
  hazeEnd: 13000,
  sunColor: 0xfff4e2,
  sunStrength: 2.9,
  skyLightColor: 0xcfe0ff,
  groundLightColor: 0x5a6048,
  skyLightStrength: 1.25,
};

/** Conifers, 9 to 19 m tall, one to every 11 m at the thickest. */
const TREES: TreeRules = { spacing: 11, smallest: 9, tallest: 19, crownShare: 0.2 };

/**
 * A mountain lake: clear at the shore, where the stones of the bed show through, and a
 * deep blue-green further out. The dark slopes round it are mirrored low on the water.
 */
export const LAKE_LOOK: WaterLook = {
  shallow: 0x4fa79a,
  deep: 0x0d3a4c,
  foam: 0xeef4f2,
  depthFade: 5,
  clarity: 2.2,
  foamDepth: 0.22,
  mirror: { color: 0x3d5238, upToDeg: 9 },
};

/** A light breeze: waves a few metres long and a hand high, and a rippled surface. */
const LAKE_WAVES: Omit<WaveRules, 'headingDeg'> = {
  spreadDeg: 38,
  height: 0.07,
  longest: 7,
  shortest: 1.8,
  count: 5,
  ripple: 0.11,
  rippleLongest: 1.1,
  rippleShortest: 0.22,
};

/**
 * Mountains: high ranges with snow and rock, conifer woods on the lower slopes, a lake
 * in the valley, and a meadow with a landing pad to start from. Different for every seed.
 */
export class Mountains implements Environment {
  readonly id = 'mountains';
  readonly name = 'Mountains';
  readonly lighting = LIGHTING;
  readonly spawn = { position: { x: 0, y: 0, z: 0 }, headingDeg: 0 };

  private site: MountainSite | null = null;
  private terrain: Terrain | null = null;
  private forest: Forest | null = null;
  private readonly spans = new Spans();
  private forestView: ForestView | null = null;
  private water: Water | null = null;
  private root: WorldContext['root'] | null = null;

  /** @param makeBuilder how land is built; tests build it on their own thread */
  constructor(
    private readonly makeBuilder: (shape: TerrainShape) => ChunkBuilder = createChunkBuilder,
  ) {}

  async load(ctx: WorldContext): Promise<void> {
    this.root = ctx.root;
    const site = mountainSite(ctx.seed);
    this.site = site;
    const terrain = new Terrain({
      shape: site.shape,
      look: MOUNTAINS_LOOK,
      root: ctx.root,
      builder: this.makeBuilder(site.shape),
      land: ctx.detail?.land,
      detail: MOUNTAINS_DETAIL,
    });
    this.terrain = terrain;

    const ground = terrain.heightAt(0, 0);
    this.spawn.position.y = ground;
    this.spawn.headingDeg = site.headingDeg;
    const pad = landingMark(0, ground, 0, PAD_RADIUS_M);
    pad.rotation.y = (-site.headingDeg * Math.PI) / 180; // the H lines up with the aircraft
    ctx.root.add(pad);

    // The lake: water over the basin. Its rim lies under the raised shore.
    this.water = new Water({
      root: ctx.root,
      level: site.lake.level,
      bounds: { x: site.lake.x, z: site.lake.z, radius: basinWaterRadius(site.lake) },
      bed: (x, z) => terrain.heightAt(x, z),
      // The breeze blows along the valley, from the start towards the lake.
      waves: makeWaves(ctx.seed, { ...LAKE_WAVES, headingDeg: site.headingDeg + 25 }),
      look: LAKE_LOOK,
      lighting: LIGHTING,
      seed: ctx.seed,
      detail: ctx.detail?.water,
    });

    this.forest = new Forest(terrain.field, TREES);
    this.forestView = new ForestView({
      forest: this.forest,
      root: ctx.root,
      detail: ctx.detail?.trees,
    });

    // Everything a pilot standing at the start can see, before the first frame.
    const view = { x: 0, y: ground + 2, z: 0 };
    await terrain.prepare(view, (done) => {
      ctx.progress(done * 0.9);
    });
    this.forestView.prepare(view);
    ctx.progress(1);
  }

  update(frame: FrameState): void {
    this.terrain?.update(frame.camera);
    this.forestView?.update(frame.camera);
    this.water?.update(frame.simTime, frame.camera, frame.light);
  }

  dispose(): void {
    this.forestView?.dispose();
    this.forestView = null;
    this.forest = null;
    this.water?.dispose();
    this.water = null;
    this.terrain?.dispose();
    this.terrain = null;
    this.site = null;
    if (this.root) {
      disposeTree(this.root); // what is left: the landing mark
      this.root = null;
    }
  }

  /**
   * What a camera must stay above: the land, or the lake where the land lies under water.
   */
  landAt(x: number, z: number): number {
    if (!this.terrain) {
      return 0;
    }
    const land = this.terrain.heightAt(x, z);
    const { water } = this;
    return water?.covers(x, z) ? Math.max(land, water.level + water.crest) : land;
  }

  /** What is solid, seen from above: the land, also under the lake, or the top of a tree. */
  heightAt(x: number, z: number): number {
    const land = this.terrain?.heightAt(x, z) ?? 0;
    const tree = this.forest?.topAt(x, z) ?? null;
    return tree === null ? land : Math.max(land, tree);
  }

  /** The room at a height: under the branches of a tree, beside its trunk, there is room. */
  spaceAt(x: number, z: number, y: number, _time: number, out: Gap): Gap {
    const spans = this.spans.clear();
    this.forest?.spansAt(x, z, spans);
    return spans.gapFor(this.terrain?.heightAt(x, z) ?? 0, y, out);
  }

  /** The surface of the lake, waves included, or null away from it. */
  waterAt(x: number, z: number, time: number): number | null {
    return this.water?.heightAt(x, z, time) ?? null;
  }

  probeWater(renderer: WebGLRenderer, x: number, z: number, time: number): number | null {
    const { water } = this;
    return water?.covers(x, z) ? water.probe(renderer, x, z, time) : null;
  }

  /** Rays see the land, not the trees or the water. Nothing flies by them: the obstacle sensors measure the rooms the flight meets. */
  raycast(origin: Vec3, direction: Vec3, maxDistance: number): Hit | null {
    return this.terrain?.raycast(origin, direction, maxDistance) ?? null;
  }

  stats(): WorldStats {
    if (!this.terrain || !this.forestView || !this.site) {
      return {};
    }
    const land = this.terrain.stats();
    const trees = this.forestView.stats();
    const { lake } = this.site;
    return {
      ...land,
      ...trees,
      waiting: land.waiting + trees.treesWaiting,
      settled: land.settled && trees.treesWaiting === 0,
      // Where the lake is, for tests that fly there.
      lakeX: lake.x,
      lakeZ: lake.z,
      lakeLevel: lake.level,
    };
  }
}
