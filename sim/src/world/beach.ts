import type { WebGLRenderer } from 'three';
import { type BeachSite, beachSite, SEA_LEVEL_M } from './beachLand';
import { BeachMarks, PIER_LANDING } from './beachMarks';
import { BeachMarksView } from './beachMarksView';
import { townRounds } from './beachTown';
import { BeachTownView } from './beachTownView';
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
import { SeaRocks } from './seaRocks';
import { SeaRocksView } from './seaRocksView';
import { SolidGrid } from './solidGrid';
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
 * Pale sand from the sea bed up to the dunes, darker and shining where the waves have
 * just been; dry, golden green on the land behind, bare sand again on steep dune faces,
 * and warm brown rock where the land falls to the sea in cliffs.
 */
export const BEACH_LOOK: TerrainLook = {
  low: 0xe6d6ab,
  mid: 0x9aa457,
  high: 0xb3a765,
  steep: 0xd9c797,
  lowBelow: 4.6,
  lowBlend: 3.2,
  highAbove: 60,
  highBlend: 30,
  steepFrom: 19,
  steepTo: 30,
  borderWander: 1.6,
  grain: 0.22,
  cover: 0x4f7a3c,
  wet: { color: 0xb7a27a, below: 0.5, blend: 0.55 },
  cliff: { color: 0x9c6f4b, from: 36, to: 50, above: 9 },
};

/** A hot, bright day by the sea, with haze over the horizon. */
const LIGHTING: LightingProfile = {
  sky: [132, 190, 234],
  hazeStart: 450,
  hazeEnd: 9500,
  sunColor: 0xfff1d6,
  sunStrength: 3,
  skyLightColor: 0xd6e8ff,
  groundLightColor: 0x8a7f62,
  skyLightStrength: 1.3,
};

/** Palms, 6.5 to 11 m tall, one to every 11 m at the thickest. */
const PALMS: TreeRules = { kind: 'palm', spacing: 11, smallest: 6.5, tallest: 11, crownShare: 0.3 };
/** The dark conifers on top of the cliffs, 7 to 15 m tall. */
const CONIFERS: TreeRules = { spacing: 9, smallest: 7, tallest: 15, crownShare: 0.3 };
/** No tree grows nearer than this to the town's level ground, in metres. */
const TOWN_EDGE_M = 5;
/** A rock's rim lies this far below the lowest sea bed round it, in metres. */
const ROCK_FOOT_M = 0.6;

/**
 * Warm, clear water: turquoise over the sand of the shallows, blue further out, lines of
 * surf running in, and foam where the water is thin over the sand.
 */
export const BEACH_SEA_LOOK: WaterLook = {
  shallow: 0x2cc4cb,
  deep: 0x0f5384,
  foam: 0xf4f7f4,
  depthFade: 4.2,
  clarity: 4.4,
  foamDepth: 0.35,
  surf: { depth: 1.9, lines: 3, period: 9 },
};

/**
 * A gentle swell that comes in to the land: it lifts the sea by half a metre at the
 * most, and on the flat sand that carries the edge of the water many metres up and back.
 */
export const BEACH_WAVES: Omit<WaveRules, 'headingDeg'> = {
  spreadDeg: 20,
  height: 0.5,
  longest: 64,
  shortest: 8,
  count: 6,
  ripple: 0.1,
  rippleLongest: 2.2,
  rippleShortest: 0.3,
};

/** The sea's depth is measured at this many spots along each side of its square. */
const DEPTH_MAP_PX = 2048;

/**
 * Beach: a long shore of pale sand with a pier, a lifeguard tower and rows of umbrellas;
 * behind it a boardwalk, beach houses and a hotel; to the west cliffs with a cove, rocks
 * in the sea and an arch to fly through. The start is a landing pad on the dry sand,
 * looking out to sea. Dunes, bays, houses and rocks are different for every seed.
 */
export class Beach implements Environment {
  readonly id = 'beach';
  readonly name = 'Beach';
  readonly lighting = LIGHTING;
  readonly spawn = { position: { x: 0, y: 0, z: 0 }, headingDeg: 0 };

  private site: BeachSite | null = null;
  private terrain: Terrain | null = null;
  private forest: Forest | null = null;
  private forestView: ForestView | null = null;
  private pines: Forest | null = null;
  private pinesView: ForestView | null = null;
  private rocks: SeaRocks | null = null;
  private rocksView: SeaRocksView | null = null;
  private town: SolidGrid | null = null;
  private townView: BeachTownView | null = null;
  private water: Water | null = null;
  private marks: BeachMarks | null = null;
  private readonly spans = new Spans();
  private marksView: BeachMarksView | null = null;
  private root: WorldContext['root'] | null = null;

  /** @param makeBuilder how land is built; tests build it on their own thread */
  constructor(
    private readonly makeBuilder: (shape: TerrainShape) => ChunkBuilder = createChunkBuilder,
  ) {}

  async load(ctx: WorldContext): Promise<void> {
    this.root = ctx.root;
    const site = beachSite(ctx.seed);
    this.site = site;
    const terrain = new Terrain({
      shape: site.shape,
      look: BEACH_LOOK,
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

    // The rocks in the sea: each stands on the bed, its rim a little below it.
    this.rocks = new SeaRocks(
      site.rocks,
      SEA_LEVEL_M,
      site.rocks.map((rock) => {
        const reach = Math.hypot(rock.length, rock.width) / 2;
        let lowest = SEA_LEVEL_M;
        for (let dz = -reach; dz <= reach; dz += 4) {
          for (let dx = -reach; dx <= reach; dx += 4) {
            lowest = Math.min(lowest, terrain.field.sample(rock.x + dx, rock.z + dz));
          }
        }
        return lowest - ROCK_FOOT_M;
      }),
      AIRCRAFT_MARGIN_M,
    );
    const rocks = this.rocks;
    this.rocksView = new SeaRocksView(rocks, ctx.root);

    // The sea. Its depth is measured where the shore has bays; beyond, the shore is straight.
    // A rock counts as land for it, so the water foams round its foot; not under the arch.
    const waves = makeWaves(ctx.seed, { ...BEACH_WAVES, headingDeg: site.swellHeadingDeg });
    this.water = new Water({
      root: ctx.root,
      level: SEA_LEVEL_M,
      bed: (x, z) => Math.max(terrain.field.sample(x, z), rocks.footingAt(x, z) ?? -Infinity),
      depthArea: site.depthArea,
      depthMapPx: DEPTH_MAP_PX,
      waves,
      look: BEACH_SEA_LOOK,
      lighting: LIGHTING,
      seed: ctx.seed,
      detail: ctx.detail?.water,
    });
    ctx.progress(0.2);

    this.marks = new BeachMarks(
      {
        pier: site.pier,
        tower: { ...site.tower, ground: terrain.heightAt(site.tower.x, site.tower.z) },
        umbrellas: site.umbrellas.map((umbrella) => ({
          ...umbrella,
          ground: terrain.heightAt(umbrella.x, umbrella.z),
        })),
      },
      SEA_LEVEL_M,
      AIRCRAFT_MARGIN_M,
    );
    this.marksView = new BeachMarksView(this.marks, SEA_LEVEL_M, ctx.root);

    const town = site.town;
    this.town = new SolidGrid(town.solids, townRounds(town), AIRCRAFT_MARGIN_M);
    this.townView = new BeachTownView(town, ctx.root, ctx.seed);

    // Palms by the beach, but not in the town; conifers on the cliffs.
    const { area } = town;
    const divide = site.woodsDivideX;
    this.forest = new Forest(
      terrain.field,
      PALMS,
      (x, z) =>
        x >= divide &&
        (x < area.minX - TOWN_EDGE_M ||
          x > area.maxX + TOWN_EDGE_M ||
          z < area.minZ - TOWN_EDGE_M ||
          z > area.maxZ + TOWN_EDGE_M),
    );
    this.forestView = new ForestView({
      forest: this.forest,
      root: ctx.root,
      detail: ctx.detail?.trees,
    });
    this.pines = new Forest(terrain.field, CONIFERS, (x) => x < divide);
    this.pinesView = new ForestView({
      forest: this.pines,
      root: ctx.root,
      detail: ctx.detail?.trees,
    });

    // Everything a pilot standing at the start can see, before the first frame.
    const view = { x: 0, y: ground + 2, z: 0 };
    await terrain.prepare(view, (done) => {
      ctx.progress(0.2 + done * 0.75);
    });
    this.forestView.prepare(view);
    this.pinesView.prepare(view);
    ctx.progress(1);
  }

  update(frame: FrameState): void {
    this.terrain?.update(frame.camera);
    this.forestView?.update(frame.camera);
    this.pinesView?.update(frame.camera);
    this.water?.update(frame.simTime, frame.camera, frame.light);
    const lamps = frame.light?.lamps ?? 0;
    this.marksView?.update(frame.simTime, lamps);
    this.townView?.update(frame.simTime, frame.hour ?? 12, lamps);
  }

  dispose(): void {
    this.forestView?.dispose();
    this.forestView = null;
    this.forest = null;
    this.pinesView?.dispose();
    this.pinesView = null;
    this.pines = null;
    this.rocksView?.dispose();
    this.rocksView = null;
    this.rocks = null;
    this.townView?.dispose();
    this.townView = null;
    this.town = null;
    this.water?.dispose();
    this.water = null;
    this.terrain?.dispose();
    this.terrain = null;
    this.marksView?.dispose();
    this.marksView = null;
    this.marks = null;
    this.site = null;
    if (this.root) {
      disposeTree(this.root); // what is left: the landing mark, pier, tower and umbrellas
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
   * What is solid, seen from above: the land (under the sea, its bed), the top of a palm,
   * or the top of the pier, the tower or an umbrella.
   */
  heightAt(x: number, z: number): number {
    let top = this.terrain?.heightAt(x, z) ?? 0;
    top = Math.max(top, this.forest?.topAt(x, z) ?? top);
    top = Math.max(top, this.pines?.topAt(x, z) ?? top);
    top = Math.max(top, this.marks?.topAt(x, z) ?? top);
    top = Math.max(top, this.rocks?.topAt(x, z) ?? top);
    return Math.max(top, this.town?.topAt(x, z) ?? top);
  }

  /**
   * The room at a height: there is room under the pier between its piles, and under the
   * fronds of a palm beside its trunk. Tower and umbrellas are solid down to the sand.
   */
  spaceAt(x: number, z: number, y: number, _time: number, out: Gap): Gap {
    const spans = this.spans.clear();
    this.forest?.spansAt(x, z, spans);
    this.pines?.spansAt(x, z, spans);
    this.marks?.spansAt(x, z, spans);
    this.rocks?.spansAt(x, z, spans);
    this.town?.spansAt(x, z, spans);
    return spans.gapFor(this.terrain?.heightAt(x, z) ?? 0, y, out);
  }

  /** The surface of the sea, waves included. Where sand stands out of it, the sand is higher. */
  waterAt(x: number, z: number, time: number): number | null {
    return this.water?.heightAt(x, z, time) ?? null;
  }

  probeWater(renderer: WebGLRenderer, x: number, z: number, time: number): number | null {
    return this.water?.probe(renderer, x, z, time) ?? null;
  }

  /** Rays see the land, not the palms, the sea or what stands on the beach. Nothing flies by them: the obstacle sensors measure the rooms the flight meets. */
  raycast(origin: Vec3, direction: Vec3, maxDistance: number): Hit | null {
    return this.terrain?.raycast(origin, direction, maxDistance) ?? null;
  }

  stats(): WorldStats {
    const { site, rocks, pinesView, townView } = this;
    if (!this.terrain || !this.forestView || !site || !this.marks || !rocks || !pinesView) {
      return {};
    }
    const land = this.terrain.stats();
    const palms = this.forestView.stats();
    const pines = pinesView.stats();
    const trees = {
      trees: palms.trees + pines.trees,
      treesWaiting: palms.treesWaiting + pines.treesWaiting,
    };
    const arch = rocks.rocks[0]?.archSpot();
    const stack = rocks.rocks[1]?.plan;
    const { town } = site;
    // The first house on the boardwalk: houses are laid out before the hotel.
    const house = town.boxes.find((box) => box.style !== 'plain');
    const landing = this.marks.pierLanding();
    const { pier, tower } = this.marks.layout;
    return {
      ...land,
      ...trees,
      waiting: land.waiting + trees.treesWaiting,
      settled: land.settled && trees.treesWaiting === 0,
      // Where things are, for tests that fly there.
      pierX: pier.x,
      pierZ: pier.z,
      pierHeadX: landing.x,
      pierHeadZ: landing.z,
      pierDeck: landing.y,
      pierHeadRadius: PIER_LANDING.radius,
      towerX: tower.x,
      towerZ: tower.z,
      towerGround: tower.ground,
      umbrellas: this.marks.layout.umbrellas.length,
      umbrellaX: this.marks.layout.umbrellas[0]?.x ?? 0,
      umbrellaZ: this.marks.layout.umbrellas[0]?.z ?? 0,
      // The town: its level ground, the boardwalk, the hotel and the mark on its tower.
      townGround: town.ground,
      boardwalkZ: (town.boardwalk.minZ + town.boardwalk.maxZ) / 2,
      houses: townView?.counts.houses ?? 0,
      houseX: house ? (house.minX + house.maxX) / 2 : 0,
      houseZ: house ? (house.minZ + house.maxZ) / 2 : 0,
      houseTop: house?.top ?? 0,
      hotelX: town.hotel.x,
      hotelZ: town.hotel.z,
      hotelPadX: town.hotel.pad.x,
      hotelPadZ: town.hotel.pad.z,
      hotelTop: town.hotel.top,
      // The cliffs: the arch (its middle at the water, the way through, its ceiling), a
      // stack, the cove's waterline and a spot on top of the cliffs.
      archX: arch?.x ?? 0,
      archZ: arch?.z ?? 0,
      archCeiling: arch?.ceiling ?? 0,
      archHeadingDeg: (rocks.rocks[0]?.plan.headingDeg ?? 0) + 90,
      stackX: stack?.x ?? 0,
      stackZ: stack?.z ?? 0,
      coveX: site.cliffs.cove.x,
      coveZ: site.cliffs.cove.z,
      cliffTopX: site.cliffs.top.x,
      cliffTopZ: site.cliffs.top.z,
    };
  }
}
