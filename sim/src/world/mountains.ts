import { CircleGeometry, Mesh, MeshStandardMaterial } from 'three';
import type { Hit, Vec3 } from './collision';
import { disposeTree } from './dispose';
import type { Environment, LightingProfile, WorldContext, WorldStats } from './environment';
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

/** Colour of the lake. TODO(step-13): the water system replaces this plain sheet. */
const LAKE_COLOR = 0x2c6f86;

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
  private forestView: ForestView | null = null;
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
      detail: MOUNTAINS_DETAIL,
    });
    this.terrain = terrain;

    const ground = terrain.heightAt(0, 0);
    this.spawn.position.y = ground;
    this.spawn.headingDeg = site.headingDeg;
    const pad = landingMark(0, ground, 0, PAD_RADIUS_M);
    pad.rotation.y = (-site.headingDeg * Math.PI) / 180; // the H lines up with the aircraft
    ctx.root.add(pad);

    // The lake: a sheet of water over the basin. Its edge lies under the raised shore.
    const water = new Mesh(
      new CircleGeometry(basinWaterRadius(site.lake), 72),
      new MeshStandardMaterial({
        color: LAKE_COLOR,
        roughness: 0.18,
        metalness: 0,
        transparent: true,
        opacity: 0.9,
      }),
    );
    water.name = 'lake';
    water.rotation.x = -Math.PI / 2;
    water.position.set(site.lake.x, site.lake.level, site.lake.z);
    water.receiveShadow = true;
    ctx.root.add(water);

    this.forest = new Forest(terrain.field, TREES);
    this.forestView = new ForestView({ forest: this.forest, root: ctx.root });

    // Everything a pilot standing at the start can see, before the first frame.
    const view = { x: 0, y: ground + 2, z: 0 };
    await terrain.prepare(view, (done) => {
      ctx.progress(done * 0.9);
    });
    this.forestView.prepare(view);
    ctx.progress(1);
  }

  update(frame: { camera: Vec3 }): void {
    this.terrain?.update(frame.camera);
    this.forestView?.update(frame.camera);
  }

  dispose(): void {
    this.forestView?.dispose();
    this.forestView = null;
    this.forest = null;
    this.terrain?.dispose();
    this.terrain = null;
    this.site = null;
    if (this.root) {
      disposeTree(this.root); // what is left: the landing mark and the lake
      this.root = null;
    }
  }

  /** The land, or the lake where the land lies under water. */
  landAt(x: number, z: number): number {
    if (!this.terrain || !this.site) {
      return 0;
    }
    const land = this.terrain.heightAt(x, z);
    const { lake } = this.site;
    const inLake = Math.hypot(x - lake.x, z - lake.z) < basinWaterRadius(lake);
    // TODO(step-13): touching water ends the flight. For now the lake holds the aircraft up.
    return inLake ? Math.max(land, lake.level) : land;
  }

  /** What the aircraft meets: the land, the lake, or the top of a tree. */
  heightAt(x: number, z: number): number {
    const land = this.landAt(x, z);
    const tree = this.forest?.topAt(x, z) ?? null;
    return tree === null ? land : Math.max(land, tree);
  }

  /** TODO(step-27): rays see the land and the lake, not yet the trees. */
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
