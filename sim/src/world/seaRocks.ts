import type { Spans } from './collision';
import { createNoise, fractal } from './terrain/noise';

/**
 * Rocks that stand in the sea, as plain numbers: stacks off a cliff, and a wall of rock
 * with an arch through it that can be flown through. This file says how high the rock
 * is over any spot and where the arch is open. The simulation asks it;
 * `seaRocksView.ts` draws exactly what it says.
 *
 * A rock is measured in its own frame: `u` along its length, `v` across it. Its surface
 * is given at points one metre apart and is flat triangles between them, as the land is:
 * what is drawn and what is solid are the same triangles.
 */

/** Distance between the points a rock's surface is given at, in metres. */
export const ROCK_CELL_M = 1;

export interface RockPlan {
  /** Its middle, in the world. */
  x: number;
  z: number;
  /** The way its length runs, in degrees. */
  headingDeg: number;
  /** Whole, even numbers of metres. */
  length: number;
  width: number;
  /** How high its highest part stands above the still sea, in metres. */
  height: number;
  seed: number;
  /**
   * An arch through it, across its width: where along its length the middle of the
   * opening is (whole metres from the rock's middle), how wide the opening is at the
   * water (a whole, even number of metres) and how high above the still sea.
   */
  arch?: { at: number; width: number; height: number };
}

/** The steep face of a rock rises over this distance from its rim, in metres. */
const FACE_M = 3.4;
/** The layers of the rock are this thick, in metres: its faces rise in ledges of that height. */
const LEDGE_M = 3.2;
/** The rim wanders in and out by this much, in metres. */
const RIM_WANDER_M = 1.6;

function smoothstep(from: number, to: number, value: number): number {
  const t = Math.min(Math.max((value - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
}

/** One rock: its surface as a grid of heights, and the ceiling of its arch. */
export class Rock {
  /** Points along its length and across its width. */
  readonly columns: number;
  readonly rows: number;
  /** Height of the surface at each point, row after row; the rim lies at `foot`. */
  readonly tops: Float32Array;
  /**
   * For a rock with an arch: the height of the opening's ceiling at each column of
   * points, or NaN where the rock is whole. At the two columns where the opening ends
   * it comes down to `foot`.
   */
  readonly ceilings: Float32Array | null;
  /** Unit vectors along its length and across it, as x and z in the world. */
  readonly alongX: number;
  readonly alongZ: number;
  readonly acrossX: number;
  readonly acrossZ: number;
  /** Nothing of the rock is further than this from its middle, in metres. */
  readonly reach: number;

  /**
   * @param level height of the still sea
   * @param foot height of the rock's rim: at or below the sea bed round it
   */
  constructor(
    readonly plan: RockPlan,
    readonly level: number,
    readonly foot: number,
  ) {
    const heading = (plan.headingDeg * Math.PI) / 180;
    this.alongX = Math.sin(heading);
    this.alongZ = -Math.cos(heading);
    this.acrossX = Math.cos(heading);
    this.acrossZ = Math.sin(heading);
    this.columns = plan.length / ROCK_CELL_M + 1;
    this.rows = plan.width / ROCK_CELL_M + 1;
    this.reach = Math.hypot(plan.length, plan.width) / 2;
    this.tops = new Float32Array(this.columns * this.rows);

    const noise = createNoise(plan.seed);
    const halfLength = plan.length / 2;
    const halfWidth = plan.width / 2;
    // A rectangle with rounded corners, drawn in so that its wandering rim stays inside.
    const a = halfLength - RIM_WANDER_M - 0.5;
    const b = halfWidth - RIM_WANDER_M - 0.5;
    const corner = Math.min(a, b) * 0.7;
    const peak = level + plan.height;
    // One end stands higher than the other.
    const lean = (noise(plan.seed * 0.37, 4.1) > 0 ? 1 : -1) * 0.16;
    for (let row = 0; row < this.rows; row++) {
      for (let column = 0; column < this.columns; column++) {
        const u = column * ROCK_CELL_M - halfLength;
        const v = row * ROCK_CELL_M - halfWidth;
        const qx = Math.abs(u) - a + corner;
        const qz = Math.abs(v) - b + corner;
        const outside =
          Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - corner;
        const inside = -outside + noise(u / 6.5 + 11.3, v / 6.5 - 4.7) * RIM_WANDER_M;
        let top = foot;
        if (inside > 0) {
          const face = smoothstep(0, FACE_M, inside) ** 0.7;
          const crown = 0.7 + 0.3 * smoothstep(FACE_M, FACE_M + b * 0.9, inside);
          const tilt = 1 + (lean * u) / halfLength;
          // Crags on top: they grow with the distance from the rim, so the faces stay sheer.
          const crags =
            fractal(noise, u / 7, v / 7, { octaves: 3, gain: 0.5, lacunarity: 2.2, ridge: 0.7 }) *
            plan.height *
            0.2 *
            smoothstep(FACE_M * 0.6, FACE_M * 2, inside);
          const smooth = foot + (peak - foot) * face * crown * tilt + crags;
          // Ledges: the rock breaks along its layers, so its faces go up in steps.
          const ledge = Math.round(smooth / LEDGE_M) * LEDGE_M;
          top = Math.max(smooth + (ledge - smooth) * 0.55, foot + 0.01);
        }
        this.tops[row * this.columns + column] = top;
      }
    }

    const arch = plan.arch;
    if (!arch) {
      this.ceilings = null;
      return;
    }
    this.ceilings = new Float32Array(this.columns).fill(Number.NaN);
    const half = arch.width / 2;
    for (let column = 0; column < this.columns; column++) {
      const share = Math.abs(column * ROCK_CELL_M - halfLength - arch.at) / half;
      if (share < 1 - 1e-6) {
        // A doorway with a round head: upright walls, closing in towards the top.
        this.ceilings[column] = level + arch.height * Math.sqrt(1 - share ** 3);
      } else if (share < 1 + 1e-6) {
        this.ceilings[column] = foot;
      }
    }
  }

  /** The height of the surface over a spot of its own plan, or `foot` beside it. */
  surface(u: number, v: number): number {
    const gu = (u + this.plan.length / 2) / ROCK_CELL_M;
    const gv = (v + this.plan.width / 2) / ROCK_CELL_M;
    if (gu < 0 || gv < 0 || gu > this.columns - 1 || gv > this.rows - 1) {
      return this.foot;
    }
    const column = Math.min(Math.floor(gu), this.columns - 2);
    const row = Math.min(Math.floor(gv), this.rows - 2);
    const fu = gu - column;
    const fv = gv - row;
    const at = row * this.columns + column;
    const h00 = this.tops[at] ?? this.foot;
    const h10 = this.tops[at + 1] ?? this.foot;
    const h01 = this.tops[at + this.columns] ?? this.foot;
    const h11 = this.tops[at + this.columns + 1] ?? this.foot;
    // Each square is two triangles, split as `seaRocksView.ts` draws them.
    return fu + fv <= 1
      ? h00 + (h10 - h00) * fu + (h01 - h00) * fv
      : h11 + (h01 - h11) * (1 - fu) + (h10 - h11) * (1 - fv);
  }

  /** The ceiling of the arch over a spot along the rock, or null where the rock is whole. */
  ceiling(u: number): number | null {
    const ceilings = this.ceilings;
    if (!ceilings) {
      return null;
    }
    const gu = (u + this.plan.length / 2) / ROCK_CELL_M;
    if (gu < 0 || gu > this.columns - 1) {
      return null;
    }
    const column = Math.floor(gu);
    const from = ceilings[column] ?? Number.NaN;
    if (gu === column) {
      return Number.isNaN(from) ? null : from; // right on a column of points
    }
    const to = ceilings[column + 1] ?? Number.NaN;
    if (Number.isNaN(from) || Number.isNaN(to)) {
      return null;
    }
    return from + (to - from) * (gu - column);
  }

  /** Where a spot of the world lies in the rock's own plan. */
  local(x: number, z: number, out: { u: number; v: number }): { u: number; v: number } {
    const dx = x - this.plan.x;
    const dz = z - this.plan.z;
    out.u = dx * this.alongX + dz * this.alongZ;
    out.v = dx * this.acrossX + dz * this.acrossZ;
    return out;
  }

  /** The middle of the arch at the water, in the world, or null for a rock without one. */
  archSpot(): { x: number; z: number; ceiling: number } | null {
    const arch = this.plan.arch;
    if (!arch) {
      return null;
    }
    return {
      x: this.plan.x + this.alongX * arch.at,
      z: this.plan.z + this.alongZ * arch.at,
      ceiling: this.level + arch.height,
    };
  }
}

/** The rocks of a place: where each one is and what of it is solid. None of them moves. */
export class SeaRocks {
  readonly rocks: readonly Rock[];
  private readonly spot = { u: 0, v: 0 };

  /**
   * @param level height of the still sea
   * @param foot height of each rock's rim, in the order of `plans`
   * @param margin half the width of the aircraft: every rock counts as that much wider
   *   and every arch as that much narrower
   */
  constructor(
    plans: readonly RockPlan[],
    level: number,
    foot: readonly number[],
    private readonly margin = 0,
  ) {
    this.rocks = plans.map((plan, index) => new Rock(plan, level, foot[index] ?? level - 6));
  }

  /** The rock's surface over a spot of its plan, made wider by the margin. */
  private widened(rock: Rock, u: number, v: number): number {
    const m = this.margin;
    if (m === 0) {
      return rock.surface(u, v);
    }
    return Math.max(
      rock.surface(u, v),
      rock.surface(u - m, v),
      rock.surface(u + m, v),
      rock.surface(u, v - m),
      rock.surface(u, v + m),
    );
  }

  /** The arch's ceiling over a spot along the rock, made narrower by the margin. */
  private narrowed(rock: Rock, u: number): number | null {
    const m = this.margin;
    const here = rock.ceiling(u);
    if (here === null || m === 0) {
      return here;
    }
    const before = rock.ceiling(u - m);
    const after = rock.ceiling(u + m);
    return before === null || after === null ? null : Math.min(here, before, after);
  }

  /** The top of the rock over a spot, in metres, or null where there is none. */
  topAt(x: number, z: number): number | null {
    let highest: number | null = null;
    for (const rock of this.rocks) {
      if (Math.abs(x - rock.plan.x) > rock.reach || Math.abs(z - rock.plan.z) > rock.reach) {
        continue;
      }
      const { u, v } = rock.local(x, z, this.spot);
      const top = this.widened(rock, u, v);
      if (top <= rock.foot) {
        continue;
      }
      const ceiling = this.narrowed(rock, u);
      if (ceiling !== null && ceiling >= top) {
        continue; // the mouth of the arch: open to the sky
      }
      highest = Math.max(highest ?? -Infinity, top);
    }
    return highest;
  }

  /**
   * The top of the rock over a spot where it stands in the water, or null where there is
   * none or where an arch leaves the water open below it. For the sea, which foams round
   * the foot of a rock and runs on through an arch.
   */
  footingAt(x: number, z: number): number | null {
    let highest: number | null = null;
    for (const rock of this.rocks) {
      if (Math.abs(x - rock.plan.x) > rock.reach || Math.abs(z - rock.plan.z) > rock.reach) {
        continue;
      }
      const { u, v } = rock.local(x, z, this.spot);
      const top = rock.surface(u, v);
      if (top > rock.foot && rock.ceiling(u) === null) {
        highest = Math.max(highest ?? -Infinity, top);
      }
    }
    return highest;
  }

  /**
   * What is solid over a spot, added to `spans`: a rock from far below up to its
   * surface, and in an arch only from the opening's ceiling up, with room below.
   */
  spansAt(x: number, z: number, spans: Spans): void {
    for (const rock of this.rocks) {
      if (Math.abs(x - rock.plan.x) > rock.reach || Math.abs(z - rock.plan.z) > rock.reach) {
        continue;
      }
      const { u, v } = rock.local(x, z, this.spot);
      const top = this.widened(rock, u, v);
      if (top <= rock.foot) {
        continue;
      }
      const ceiling = this.narrowed(rock, u);
      if (ceiling === null) {
        spans.column(top);
      } else {
        spans.add(ceiling, top);
      }
    }
  }
}
