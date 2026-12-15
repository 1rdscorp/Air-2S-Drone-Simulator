import type { WebGLRenderer } from 'three';
import { streetLamps, streetLampSolids } from './cityLights';
import { bridgeSolids, LANDMARK, landmarkSolids } from './cityMarks';
import {
  type CityPlan,
  cityPlan,
  GROUND_M,
  RIVER,
  RIVER_LEVEL_M,
  TREE_CROWN_SHARE,
  TREE_TRUNK_FOOT,
  treeTrunkRadius,
} from './cityPlan';
import { CityView, LANDMARK_PAD } from './cityView';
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
import { type SolidBox, SolidGrid, type SolidRound } from './solidGrid';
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
 * Grass on the valley floor and in the park, paler on the hills, stone on the steep
 * banks of the river, and mud where the water lies.
 */
export const CITY_LOOK: TerrainLook = {
  low: 0x6f9a55,
  mid: 0x86a35c,
  high: 0x97a36c,
  steep: 0x9b978c,
  lowBelow: 14,
  lowBlend: 22,
  highAbove: 90,
  highBlend: 60,
  steepFrom: 17,
  steepTo: 27,
  borderWander: 3,
  grain: 0.16,
  cover: 0x3f6b3a,
  wet: { color: 0x6a6453, below: 0.2, blend: 0.5 },
};

/** A clear day with a little haze over the town. */
const LIGHTING: LightingProfile = {
  sky: [146, 188, 228],
  hazeStart: 350,
  hazeEnd: 8500,
  sunColor: 0xfff1dc,
  sunStrength: 2.8,
  skyLightColor: 0xdcebff,
  groundLightColor: 0x6b6a62,
  skyLightStrength: 1.25,
};

/** Conifers in the woods round the town, 9 to 17 m tall. */
const WOODS: TreeRules = { spacing: 9, smallest: 9, tallest: 17, crownShare: 0.24 };

/** A slow town river: green-brown, not clear, with hardly a wave. */
export const RIVER_LOOK: WaterLook = {
  shallow: 0x5f8f80,
  deep: 0x24525a,
  foam: 0xe8ece6,
  depthFade: 2.2,
  clarity: 1.6,
  foamDepth: 0,
};

/** Small waves that run down the river, to the east. */
export const RIVER_WAVES: WaveRules = {
  headingDeg: 90,
  spreadDeg: 35,
  height: 0.07,
  longest: 9,
  shortest: 1.5,
  count: 5,
  ripple: 0.09,
  rippleLongest: 1.6,
  rippleShortest: 0.25,
};

/** The river's depth is measured at this many spots across the square that holds it. */
const DEPTH_MAP_PX = 512;
/**
 * The river is nearly flat and a hundred metres wide, so its surface is drawn with far
 * fewer points than a sea: this many round each ring, and out to this distance in metres.
 */
const RIVER_SEGMENTS = 96;
const RIVER_REACH_DRAWN_M = 9000;
/** Water counts as the river this far from its middle, in metres: bank to bank and a little more. */
const RIVER_REACH_M = RIVER.halfTop + 4;

/**
 * City: streets in a grid, towers in the centre and houses at the edge, a park, a river
 * with two bridges and a landmark tower. The start is a landing pad in the middle of the
 * park, looking up an avenue to the centre. Streets and buildings are different for
 * every seed.
 */
export class City implements Environment {
  readonly id = 'city';
  readonly name = 'City';
  readonly lighting = LIGHTING;
  readonly spawn = { position: { x: 0, y: 0, z: 0 }, headingDeg: 0 };

  private plan: CityPlan | null = null;
  private terrain: Terrain | null = null;
  private forest: Forest | null = null;
  private forestView: ForestView | null = null;
  private water: Water | null = null;
  private solid: SolidGrid | null = null;
  private readonly spans = new Spans();
  private view: CityView | null = null;
  private root: WorldContext['root'] | null = null;

  /** @param makeBuilder how land is built; tests build it on their own thread */
  constructor(
    private readonly makeBuilder: (shape: TerrainShape) => ChunkBuilder = createChunkBuilder,
  ) {}

  async load(ctx: WorldContext): Promise<void> {
    this.root = ctx.root;
    const plan = cityPlan(ctx.seed);
    this.plan = plan;
    const terrain = new Terrain({
      shape: plan.shape,
      look: CITY_LOOK,
      root: ctx.root,
      builder: this.makeBuilder(plan.shape),
      land: ctx.detail?.land,
    });
    this.terrain = terrain;

    const ground = terrain.heightAt(0, 0);
    this.spawn.position.y = ground;
    this.spawn.headingDeg = plan.headingDeg;
    ctx.root.add(landingMark(0, ground, 0, PAD_RADIUS_M));
    ctx.progress(0.05);

    this.water = new Water({
      root: ctx.root,
      level: RIVER_LEVEL_M,
      bed: (x, z) => terrain.field.sample(x, z),
      depthArea: plan.depthArea,
      depthMapPx: DEPTH_MAP_PX,
      waves: makeWaves(ctx.seed, RIVER_WAVES),
      look: RIVER_LOOK,
      lighting: LIGHTING,
      seed: ctx.seed,
      detail: ctx.detail?.water,
      segments: RIVER_SEGMENTS,
      reach: RIVER_REACH_DRAWN_M,
    });
    ctx.progress(0.15);

    this.solid = new SolidGrid(...citySolids(plan), AIRCRAFT_MARGIN_M);
    this.view = new CityView(plan, ctx.root, ctx.seed);
    ctx.progress(0.3);

    this.forest = new Forest(terrain.field, WOODS);
    this.forestView = new ForestView({
      forest: this.forest,
      root: ctx.root,
      detail: ctx.detail?.trees,
    });

    // Everything a pilot standing at the start can see, before the first frame.
    const view = { x: 0, y: ground + 2, z: 0 };
    await terrain.prepare(view, (done) => {
      ctx.progress(0.3 + done * 0.65);
    });
    this.forestView.prepare(view);
    ctx.progress(1);
  }

  update(frame: FrameState): void {
    this.terrain?.update(frame.camera);
    this.forestView?.update(frame.camera);
    this.water?.update(frame.simTime, frame.camera, frame.light);
    this.view?.update(frame.simTime, frame.hour ?? 12, frame.light?.lamps ?? 0);
  }

  dispose(): void {
    this.forestView?.dispose();
    this.forestView = null;
    this.forest = null;
    this.water?.dispose();
    this.water = null;
    this.terrain?.dispose();
    this.terrain = null;
    this.view?.dispose();
    this.view = null;
    this.solid = null;
    this.plan = null;
    if (this.root) {
      disposeTree(this.root); // what is left: the landing mark at the start
      this.root = null;
    }
  }

  /** What a camera must stay above: the land, or the river where the land lies under it. */
  landAt(x: number, z: number): number {
    const { terrain, water } = this;
    if (!terrain || !water) {
      return 0;
    }
    const land = terrain.heightAt(x, z);
    return this.inRiver(z) ? Math.max(land, water.level + water.crest) : land;
  }

  /**
   * What is solid, seen from above: the land (in the river, its bed), a roof, a bridge,
   * the landmark, or the top of a tree.
   */
  heightAt(x: number, z: number): number {
    let top = this.terrain?.heightAt(x, z) ?? 0;
    const thing = this.solid?.topAt(x, z) ?? null;
    if (thing !== null) {
      top = Math.max(top, thing);
    }
    const tree = this.forest?.topAt(x, z) ?? null;
    return tree === null ? top : Math.max(top, tree);
  }

  /**
   * The room at a height: below the deck of a bridge between its piers, and below the
   * crown of a tree beside its trunk, there is room to fly.
   */
  spaceAt(x: number, z: number, y: number, _time: number, out: Gap): Gap {
    const spans = this.spans.clear();
    this.solid?.spansAt(x, z, spans);
    this.forest?.spansAt(x, z, spans);
    return spans.gapFor(this.terrain?.heightAt(x, z) ?? 0, y, out);
  }

  /** The surface of the river. There is no other water in the valley. */
  waterAt(x: number, z: number, time: number): number | null {
    return this.inRiver(z) ? (this.water?.heightAt(x, z, time) ?? null) : null;
  }

  probeWater(renderer: WebGLRenderer, x: number, z: number, time: number): number | null {
    return this.inRiver(z) ? (this.water?.probe(renderer, x, z, time) ?? null) : null;
  }

  /**
   * Rays see the land and the buildings, bridges included.
   * Not the trees, the landmark, the pitch of a roof or the river. Nothing flies by
   * rays: the obstacle sensors measure the rooms the flight meets.
   */
  raycast(origin: Vec3, direction: Vec3, maxDistance: number): Hit | null {
    const land = this.terrain?.raycast(origin, direction, maxDistance) ?? null;
    const thing = this.solid?.raycast(origin, direction, land?.distance ?? maxDistance) ?? null;
    return thing ?? land;
  }

  stats(): WorldStats {
    if (!this.terrain || !this.forestView || !this.plan || !this.view || !this.solid) {
      return {};
    }
    const land = this.terrain.stats();
    const woods = this.forestView.stats();
    const { plan } = this;
    const bridge = plan.bridges[0] ?? { x: 0, z: plan.riverZ };
    return {
      ...land,
      ...woods,
      ...this.view.counts,
      trees: woods.trees + this.view.counts.trees,
      waiting: land.waiting + woods.treesWaiting,
      settled: land.settled && woods.treesWaiting === 0,
      solidSquares: this.solid.squares,
      // Where things are, for tests that fly there.
      ground: GROUND_M,
      riverZ: plan.riverZ,
      roofX: plan.roofPad.x,
      roofZ: plan.roofPad.z,
      roofTop: plan.roofPad.top,
      roofRadius: plan.roofPad.radius,
      bridgeX: bridge.x,
      bridgeZ: bridge.z,
      bridgeDeck: GROUND_M,
      landmarkX: plan.landmark.x,
      landmarkZ: plan.landmark.z,
      landmarkPadX: plan.landmark.x,
      landmarkPadZ: plan.landmark.z + LANDMARK_PAD.south,
      landmarkDeck: GROUND_M + LANDMARK.pod.top,
    };
  }

  private inRiver(z: number): boolean {
    return this.plan !== null && Math.abs(z - this.plan.riverZ) < RIVER_REACH_M;
  }
}

/** Everything of a city that the aircraft can stand on or fly into, land and woods aside. */
export function citySolids(plan: CityPlan): [SolidBox[], SolidRound[]] {
  const boxes: SolidBox[] = plan.boxes.map(({ minX, maxX, minZ, maxZ, top }) => ({
    minX,
    maxX,
    minZ,
    maxZ,
    top,
  }));
  for (const gable of plan.gables) {
    boxes.push({
      minX: gable.minX,
      maxX: gable.maxX,
      minZ: gable.minZ,
      maxZ: gable.maxZ,
      top: gable.eaves,
      gable: { along: gable.along, rise: gable.rise },
    });
  }
  for (const bridge of plan.bridges) {
    boxes.push(...bridgeSolids(bridge, GROUND_M));
  }
  const rounds: SolidRound[] = landmarkSolids(plan.landmark, GROUND_M);
  rounds.push(...streetLampSolids(streetLamps(plan.roads), GROUND_M));
  for (const tree of plan.trees) {
    // The crown is an egg on a trunk; below it and round the trunk there is room.
    const crown = tree.height * TREE_CROWN_SHARE;
    rounds.push({
      x: tree.x,
      z: tree.z,
      radius: tree.radius,
      top: GROUND_M + tree.height,
      dome: crown / 2,
      belly: crown,
    });
    rounds.push({
      x: tree.x,
      z: tree.z,
      radius: treeTrunkRadius(tree.height) * TREE_TRUNK_FOOT,
      top: GROUND_M + tree.height - crown / 2,
    });
  }
  return [boxes, rounds];
}
