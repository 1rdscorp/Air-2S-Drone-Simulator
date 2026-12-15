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
import { type OceanSite, oceanSite, SEA_LEVEL_M } from './oceanLand';
import { SeaMarks, SHIP_LANDING } from './seaMarks';
import { SeaMarksView } from './seaMarksView';
import type { ChunkBuilder } from './terrain/chunkBuilder';
import type { TerrainShape } from './terrain/heightField';
import { Terrain } from './terrain/terrain';
import type { TerrainLook } from './terrain/terrainMaterial';
import { createChunkBuilder } from './terrain/workerBuilder';
import { AIRCRAFT_MARGIN_M } from './testField';
import { Water } from './water/water';
import type { WaterLook } from './water/waterMaterial';
import { makeWaves, type WaveRules } from './water/waves';

/** Radius of the landing mark at the start, in metres. */
const PAD_RADIUS_M = 1.5;

/**
 * Pale sand on the beaches and on the bed of the shallows, grass above it, drier grass
 * on the tops, and bare rock where the land is steep.
 */
export const OCEAN_LOOK: TerrainLook = {
  low: 0xd8c9a0,
  mid: 0x7f9a4c,
  high: 0xa09b62,
  steep: 0x7b766d,
  lowBelow: 2.2,
  lowBlend: 2.4,
  highAbove: 46,
  highBlend: 22,
  steepFrom: 29,
  steepTo: 40,
  borderWander: 1.4,
  grain: 0.3,
  cover: 0x35522e,
};

/** A bright day at sea: the haze starts close by and takes the horizon away. */
const LIGHTING: LightingProfile = {
  sky: [148, 192, 230],
  hazeStart: 350,
  hazeEnd: 9500,
  sunColor: 0xfff3df,
  sunStrength: 2.8,
  skyLightColor: 0xd3e6ff,
  groundLightColor: 0x566a70,
  skyLightStrength: 1.3,
};

/** Wind-bent conifers, 6 to 13 m tall, one to every 9 m at the thickest. */
const TREES: TreeRules = { spacing: 9, smallest: 6, tallest: 13, crownShare: 0.22 };

/**
 * The open sea: turquoise over the sand of the shallows, a deep blue further out, foam
 * where it laps at a shore, and white horses on the highest crests.
 */
export const SEA_LOOK: WaterLook = {
  shallow: 0x43b9ab,
  deep: 0x0e3d66,
  foam: 0xf2f6f4,
  depthFade: 6.5,
  clarity: 3.6,
  foamDepth: 0.4,
  whitecaps: 0.66,
};

/**
 * A long swell: waves up to 90 m from crest to crest that lift the sea by a metre, with
 * shorter seas running on them and a wind-roughened surface.
 */
export const SEA_WAVES: Omit<WaveRules, 'headingDeg'> = {
  spreadDeg: 33,
  height: 1.05,
  longest: 90,
  shortest: 9,
  count: 6,
  ripple: 0.14,
  rippleLongest: 2.6,
  rippleShortest: 0.3,
};

/**
 * Ocean: open sea with a handful of islands, a lighthouse on a rock, a ship at anchor
 * and buoys to fly to. The start is a landing pad on the home island, looking out to
 * sea. Different for every seed.
 */
export class Ocean implements Environment {
  readonly id = 'ocean';
  readonly name = 'Ocean';
  readonly lighting = LIGHTING;
  readonly spawn = { position: { x: 0, y: 0, z: 0 }, headingDeg: 0 };

  private site: OceanSite | null = null;
  private terrain: Terrain | null = null;
  private forest: Forest | null = null;
  private readonly spans = new Spans();
  private forestView: ForestView | null = null;
  private water: Water | null = null;
  private marks: SeaMarks | null = null;
  private marksView: SeaMarksView | null = null;
  private root: WorldContext['root'] | null = null;

  /** @param makeBuilder how land is built; tests build it on their own thread */
  constructor(
    private readonly makeBuilder: (shape: TerrainShape) => ChunkBuilder = createChunkBuilder,
  ) {}

  async load(ctx: WorldContext): Promise<void> {
    this.root = ctx.root;
    const site = oceanSite(ctx.seed);
    this.site = site;
    const terrain = new Terrain({
      shape: site.shape,
      look: OCEAN_LOOK,
      root: ctx.root,
      builder: this.makeBuilder(site.shape),
      land: ctx.detail?.land,
    });
    this.terrain = terrain;

    const ground = terrain.heightAt(0, 0);
    this.spawn.position.y = ground;
    this.spawn.headingDeg = site.headingDeg;
    const pad = landingMark(0, ground, 0, PAD_RADIUS_M);
    pad.rotation.y = (-site.headingDeg * Math.PI) / 180; // the H lines up with the aircraft
    ctx.root.add(pad);
    ctx.progress(0.05);

    // The sea: water without an end. Its depth is measured where the islands are.
    const waves = makeWaves(ctx.seed, { ...SEA_WAVES, headingDeg: site.swellHeadingDeg });
    this.water = new Water({
      root: ctx.root,
      level: SEA_LEVEL_M,
      bed: (x, z) => terrain.field.sample(x, z),
      depthArea: site.depthArea,
      waves,
      look: SEA_LOOK,
      lighting: LIGHTING,
      seed: ctx.seed,
      detail: ctx.detail?.water,
    });
    ctx.progress(0.2);

    this.marks = new SeaMarks(
      {
        lighthouse: {
          ...site.lighthouse,
          ground: terrain.heightAt(site.lighthouse.x, site.lighthouse.z),
        },
        ship: site.ship,
        buoys: site.buoys,
      },
      waves.shape,
      SEA_LEVEL_M,
      AIRCRAFT_MARGIN_M,
    );
    this.marksView = new SeaMarksView(this.marks, SEA_LEVEL_M, ctx.root);

    this.forest = new Forest(terrain.field, TREES);
    this.forestView = new ForestView({
      forest: this.forest,
      root: ctx.root,
      detail: ctx.detail?.trees,
    });

    // Everything a pilot standing at the start can see, before the first frame.
    const view = { x: 0, y: ground + 2, z: 0 };
    await terrain.prepare(view, (done) => {
      ctx.progress(0.2 + done * 0.75);
    });
    this.forestView.prepare(view);
    ctx.progress(1);
  }

  update(frame: FrameState): void {
    this.terrain?.update(frame.camera);
    this.forestView?.update(frame.camera);
    this.water?.update(frame.simTime, frame.camera, frame.light);
    this.marksView?.update(frame.simTime, frame.light?.lamps ?? 0);
  }

  dispose(): void {
    this.forestView?.dispose();
    this.forestView = null;
    this.forest = null;
    this.water?.dispose();
    this.water = null;
    this.terrain?.dispose();
    this.terrain = null;
    this.marks = null;
    this.marksView?.dispose();
    this.marksView = null;
    this.site = null;
    if (this.root) {
      disposeTree(this.root); // what is left: the landing mark, lighthouse, ship and buoys
      this.root = null;
    }
  }

  /** What a camera must stay above: the land, or the sea where the land lies under it. */
  landAt(x: number, z: number): number {
    const { terrain, water } = this;
    if (!terrain || !water) {
      return 0;
    }
    return Math.max(terrain.heightAt(x, z), water.level + water.crest);
  }

  /**
   * What is solid: the land (under the sea, its bed), the top of a tree, or the top of
   * the lighthouse, the ship or a buoy. Ship and buoys move with the swell, so the
   * answer depends on the moment.
   */
  heightAt(x: number, z: number, time = 0): number {
    let top = this.terrain?.heightAt(x, z) ?? 0;
    const tree = this.forest?.topAt(x, z) ?? null;
    if (tree !== null) {
      top = Math.max(top, tree);
    }
    const mark = this.marks?.topAt(x, z, time) ?? null;
    return mark === null ? top : Math.max(top, mark);
  }

  /**
   * The room at a height: under the branches of a tree, beside its trunk, there is room.
   * Lighthouse, ship and buoys are solid from their top down.
   */
  spaceAt(x: number, z: number, y: number, time: number, out: Gap): Gap {
    const spans = this.spans.clear();
    this.forest?.spansAt(x, z, spans);
    const mark = this.marks?.topAt(x, z, time) ?? null;
    if (mark !== null) {
      spans.column(mark);
    }
    return spans.gapFor(this.terrain?.heightAt(x, z) ?? 0, y, out);
  }

  /** The surface of the sea, waves included. Where land stands out of it, the land is higher. */
  waterAt(x: number, z: number, time: number): number | null {
    return this.water?.heightAt(x, z, time) ?? null;
  }

  probeWater(renderer: WebGLRenderer, x: number, z: number, time: number): number | null {
    return this.water?.probe(renderer, x, z, time) ?? null;
  }

  /** Rays see the land, not the trees, the sea or what stands in it. Nothing flies by them: the obstacle sensors measure the rooms the flight meets. */
  raycast(origin: Vec3, direction: Vec3, maxDistance: number): Hit | null {
    return this.terrain?.raycast(origin, direction, maxDistance) ?? null;
  }

  stats(): WorldStats {
    if (!this.terrain || !this.forestView || !this.site || !this.marks) {
      return {};
    }
    const land = this.terrain.stats();
    const trees = this.forestView.stats();
    const { ship, lighthouse, buoys } = this.site;
    // The ship's landing place, in the world: for tests that fly there.
    const heading = (ship.headingDeg * Math.PI) / 180;
    return {
      ...land,
      ...trees,
      waiting: land.waiting + trees.treesWaiting,
      settled: land.settled && trees.treesWaiting === 0,
      shipX: ship.x + Math.sin(heading) * SHIP_LANDING.x,
      shipZ: ship.z - Math.cos(heading) * SHIP_LANDING.x,
      shipHeadingDeg: ship.headingDeg,
      shipRadius: SHIP_LANDING.radius,
      lighthouseX: lighthouse.x,
      lighthouseZ: lighthouse.z,
      lighthouseGround: this.marks.layout.lighthouse.ground,
      buoys: buoys.length,
      buoyX: buoys[0]?.x ?? 0,
      buoyZ: buoys[0]?.z ?? 0,
    };
  }
}
