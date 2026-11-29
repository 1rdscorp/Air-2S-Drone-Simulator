import { createNoise } from './noise';

/**
 * Ground cover: where something grows on the land, such as woods. One rule decides both
 * how the land is tinted from afar and where the single trees stand close by, so the
 * two always agree. Plain data, so it goes to the worker with the shape of the land.
 */
export interface CoverRules {
  /** Nothing grows above this height; it thins out over the last `thinning` metres below it. */
  line: number;
  thinning: number;
  /** The line wanders up and down by this much, in metres. */
  lineWander: number;
  /** Nothing grows on ground steeper than `steepest` degrees; it thins out from `steepFrom`. */
  steepFrom: number;
  steepest: number;
  /** Size of the patches, in metres, and how much of the ground is covered, 0 to 1. */
  clumpSize: number;
  share: number;
  /** Round spots kept bare, such as a landing pad. */
  clearings: readonly { x: number; z: number; radius: number }[];
  /** Round sheets of water: nothing grows on ground that is not well above the water there. */
  waters: readonly { x: number; z: number; radius: number; level: number }[];
}

export interface Cover {
  /**
   * How thickly a spot is covered, 0 (bare) to 1.
   * @param height height of the land there
   * @param slope its slope in degrees
   */
  at(x: number, z: number, height: number, slope: number): number;
  /** How near a spot is to the line where growth ends: 0 well below it, 1 at it and above. */
  nearLine(x: number, z: number, height: number): number;
}

function smoothstep(from: number, to: number, value: number): number {
  const t = Math.min(Math.max((value - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
}

/** The bare ring round a clearing fades into the growth over this distance, in metres. */
const CLEARING_EDGE_M = 14;
/** Growth starts this far above a water's surface, and is full this much higher, in metres. */
const WATER_EDGE_M = { from: 1.5, to: 5 } as const;

export function createCover(rules: CoverRules, seed: number): Cover {
  const clumps = createNoise(seed ^ 0x7ee5);
  const wander = createNoise(seed ^ 0x1e1e);

  const nearLine = (x: number, z: number, height: number): number => {
    const line = rules.line + wander(x / 400, z / 400) * rules.lineWander;
    return smoothstep(line - rules.thinning, line, height);
  };

  const at = (x: number, z: number, height: number, slope: number): number => {
    let open = 1;
    for (const clearing of rules.clearings) {
      const distance = Math.hypot(x - clearing.x, z - clearing.z);
      open *= smoothstep(clearing.radius, clearing.radius + CLEARING_EDGE_M, distance);
    }
    for (const water of rules.waters) {
      if (Math.hypot(x - water.x, z - water.z) < water.radius) {
        open *= smoothstep(water.level + WATER_EDGE_M.from, water.level + WATER_EDGE_M.to, height);
      }
    }
    if (open === 0) {
      return 0;
    }
    const high = nearLine(x, z, height);
    if (high >= 1) {
      return 0;
    }
    const steep = smoothstep(rules.steepFrom, rules.steepest, slope);
    // Big patches with ragged edges: a broad pattern and a finer one on top.
    const fine = rules.clumpSize * 0.23;
    const clump =
      clumps(x / rules.clumpSize, z / rules.clumpSize) * 0.8 +
      clumps(x / fine + 19.3, z / fine - 7.1) * 0.4;
    const patch = smoothstep(-0.25, 0.25, clump + (rules.share - 0.5) * 1.6);
    return patch * (1 - high) * (1 - steep) * open;
  };

  return { at, nearLine };
}
