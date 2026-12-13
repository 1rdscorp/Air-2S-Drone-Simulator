import type { CoverRules } from './cover';
import { createNoise, fractal } from './noise';

/**
 * Distance between the points the surface is defined at, in metres. Between them the
 * surface is flat triangles: that is what is drawn close up, and what the aircraft
 * stands on. Every tile, at every level of detail, takes its corners from this lattice.
 */
export const LATTICE_M = 2;

/** A spot that is levelled for a landing pad. Its height is the natural height at its centre. */
export interface FlatSpot {
  x: number;
  z: number;
  /** Completely level within this distance, in metres. */
  radius: number;
  /** Over this further distance the level ground blends into the landscape, in metres. */
  blend: number;
}

/**
 * A hollow that holds a lake. Inside `radius` the land is dug out to a bowl below
 * `level`; around it a rim is raised, so the water has a shore all the way round.
 */
export interface Basin {
  x: number;
  z: number;
  /** About how far the water reaches from the centre, in metres. */
  radius: number;
  /** Height of the water surface, in metres. */
  level: number;
  /** Depth of the water at the centre, in metres. */
  depth: number;
  /** Width of the raised ground round the water and how high it rises above the water, in metres. */
  shore: number;
  rim: number;
  /** The shoreline wanders in and out; this is how far the bowl is pushed up and down for it, in metres. */
  wander: number;
}

/** How far out from the centre a basin's water may be drawn: its edge is under the raised rim. */
export function basinWaterRadius(basin: Basin): number {
  return basin.radius + basin.shore * 0.5;
}

/**
 * Land raised in a smooth, round dome on top of whatever lies there: an island on a sea
 * bed, or a hill of its own. The dome is highest at its centre and runs out level at
 * `radius`; the humps and hollows of the landscape stay on it.
 */
export interface Mound {
  x: number;
  z: number;
  /** Where the dome ends, in metres from its centre. */
  radius: number;
  /** How far the centre is raised, in metres. */
  height: number;
}

/**
 * A rectangle of land that is levelled to a height, for something built: a street, a row
 * of houses. Its sides run along the x and z axes.
 */
export interface LevelArea {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** The height the land is given inside, in metres. */
  height: number;
  /** Over this distance outside its sides the level ground blends into the landscape, in metres. */
  blend: number;
}

/** One point of the cut across a coast: how high the land is there, and how hilly. */
export interface CoastPoint {
  /** Distance inland from the waterline, in metres; negative is out to sea. */
  at: number;
  /** Height of the land or of the sea bed there, in metres. */
  height: number;
  /** How much of the landscape's hills and hollows stays there, 0 (smooth) to 1. */
  relief: number;
}

/**
 * A stretch of a coast with a cut of its own: cliffs where the rest is beach. Distances
 * along the shore are measured from the coast's spot, growing to the right of someone
 * who looks out to sea.
 */
export interface CoastStretch {
  /** Where the stretch begins and ends along the shore, in metres; `to` may be Infinity. */
  from: number;
  to: number;
  /** Over this distance inside each end its cut takes over from the coast's own, in metres. */
  blend: number;
  profile: readonly CoastPoint[];
  /**
   * A ragged shoreline: the whole cut is pushed in and out by up to `depth` metres, in
   * buttresses and gullies about `length` metres apart, as far along the shore as the
   * coast has bays (`straightBeyond`). Left out, the stretch is smooth.
   */
  jag?: { depth: number; length: number };
}

/**
 * A bend in the waterline: a cove where it is pushed inland (`depth` above 0) or a
 * headland where it is pushed out to sea (below 0), smoothly over `halfWidth` to either
 * side of `at`. `at` is measured along the shore as a `CoastStretch` is.
 */
export interface CoastDent {
  at: number;
  halfWidth: number;
  depth: number;
}

/**
 * A coast: land on one side of a line, sea bed on the other. The land takes its height
 * from a cut across the shore (`profile`: sea bed, beach, dunes, the land behind), and
 * the hills of the landscape are laid on top of it, as strongly as the cut says. The
 * waterline wanders in and out to make bays, except close to its given spot and far
 * away from it, where the coast runs dead straight.
 */
export interface Coast {
  /** A spot on the waterline, and the compass direction out to sea, in degrees. */
  x: number;
  z: number;
  seawardDeg: number;
  /** The cut across the shore, from the sea to the land: `at` rising. */
  profile: readonly CoastPoint[];
  /** How far the waterline wanders in and out, and the length of a bay, in metres. */
  wander: number;
  wanderLength: number;
  /** Within this distance along the shore from the spot the waterline is straight, in metres. */
  straightWithin: number;
  /** From this distance along the shore it is straight again, in metres. */
  straightBeyond: number;
  /** Stretches with a cut of their own, each laid over what comes before it. */
  stretches?: readonly CoastStretch[];
  /** Coves and headlands at given spots. */
  dents?: readonly CoastDent[];
}

/** How far along a coast a spot lies, in metres from its spot: see `CoastStretch`. */
export function coastAlong(coast: Coast): (x: number, z: number) => number {
  const seaward = (coast.seawardDeg * Math.PI) / 180;
  const seaX = Math.sin(seaward);
  const seaZ = -Math.cos(seaward);
  return (x: number, z: number): number => (x - coast.x) * -seaZ + (z - coast.z) * seaX;
}

/** How much of a stretch's cut counts at a distance along the shore, 0 to 1. */
export function stretchShare(stretch: CoastStretch, along: number): number {
  if (along <= stretch.from || along >= stretch.to) {
    return 0;
  }
  const rising = smoothstep(stretch.from, stretch.from + stretch.blend, along);
  const falling =
    stretch.to === Infinity ? 1 : 1 - smoothstep(stretch.to - stretch.blend, stretch.to, along);
  return rising * falling;
}

/**
 * A curve through the points of a cut: smooth, and never higher or lower between two
 * points than the points themselves. Outside the cut it stays at the first or last height.
 */
export function profileCurve(profile: readonly CoastPoint[]): (at: number) => number {
  const count = profile.length;
  const point = (i: number): CoastPoint => {
    const found = profile[i];
    if (!found) {
      throw new Error('A coast needs a cut across the shore of two points or more');
    }
    return found;
  };
  point(1);
  // The slope of each stretch, and at each point a slope that both its stretches can keep.
  const slopes: number[] = [];
  for (let i = 0; i < count - 1; i++) {
    slopes.push((point(i + 1).height - point(i).height) / (point(i + 1).at - point(i).at));
  }
  const tangents: number[] = [];
  for (let i = 0; i < count; i++) {
    const before = slopes[i - 1];
    const after = slopes[i];
    if (before === undefined || after === undefined || before * after <= 0) {
      tangents.push(0);
    } else {
      tangents.push((2 * before * after) / (before + after));
    }
  }
  return (at: number): number => {
    if (at <= point(0).at) {
      return point(0).height;
    }
    if (at >= point(count - 1).at) {
      return point(count - 1).height;
    }
    let i = 0;
    while (point(i + 1).at < at) {
      i++;
    }
    const from = point(i);
    const to = point(i + 1);
    const width = to.at - from.at;
    const t = (at - from.at) / width;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * from.height +
      (t3 - 2 * t2 + t) * width * (tangents[i] ?? 0) +
      (-2 * t3 + 3 * t2) * to.height +
      (t3 - t2) * width * (tangents[i + 1] ?? 0)
    );
  };
}

/** How hilly the land is at a distance from the waterline: straight lines between the points of the cut. */
function reliefAt(profile: readonly CoastPoint[], at: number): number {
  let before = profile[0];
  for (const point of profile) {
    if (point.at >= at) {
      if (!before || point === before) {
        return point.relief;
      }
      const t = (at - before.at) / (point.at - before.at);
      return before.relief + (point.relief - before.relief) * Math.min(Math.max(t, 0), 1);
    }
    before = point;
  }
  return before?.relief ?? 1;
}

/** How far inland of a coast's still waterline a spot lies, in metres; negative out at sea. */
export function coastDistance(coast: Coast, noise: (x: number, y: number) => number) {
  const seaward = (coast.seawardDeg * Math.PI) / 180;
  // Heading 0 is north, -z. Along the shore is to the right of the way out to sea.
  const seaX = Math.sin(seaward);
  const seaZ = -Math.cos(seaward);
  const dents = coast.dents ?? [];
  return (x: number, z: number): number => {
    const dx = x - coast.x;
    const dz = z - coast.z;
    const inland = -(dx * seaX + dz * seaZ);
    const along = Math.abs(dx * -seaZ + dz * seaX);
    const signed = dx * -seaZ + dz * seaX;
    let dented = inland;
    for (const dent of dents) {
      const share = (signed - dent.at) / dent.halfWidth;
      if (share > -1 && share < 1) {
        const bump = 1 - share * share;
        dented -= dent.depth * bump * bump;
      }
    }
    const bays =
      smoothstep(coast.straightWithin, coast.straightWithin * 3, along) *
      (1 - smoothstep(coast.straightBeyond * 0.7, coast.straightBeyond, along));
    if (bays === 0) {
      return dented;
    }
    return dented + noise(signed / coast.wanderLength + 57.3, -91.7) * coast.wander * bays;
  };
}

/** Everything that decides the shape of a landscape. Plain data: it is sent to the worker as it is. */
export interface TerrainShape {
  seed: number;
  /** Height around which the land rises and falls, in metres. */
  baseHeight: number;
  /** How far the land rises above and falls below the base height, in metres. */
  amplitude: number;
  /** Width of the broadest hills and valleys, in metres. */
  wavelength: number;
  /** Layers of detail; each is `lacunarity` times finer and `gain` times lower than the last. */
  octaves: number;
  gain: number;
  lacunarity: number;
  /** 0 gives rounded hills, 1 gives sharp ridges. */
  ridge: number;
  /**
   * Which part of the endless landscape lies at the middle of the world, in metres. A
   * place uses it to put a good spot under its start. Left out, it is 0.
   */
  offsetX?: number;
  offsetZ?: number;
  /** Layers of detail keep to the high ground; see `FractalOptions.ridgeDetail`. */
  ridgeDetail?: number;
  /**
   * Broad valley floors: land that would lie below `floor` is squeezed up towards it, the
   * more gently the bigger `softness` (metres). Left out, valleys are as deep as the
   * hills are high.
   */
  valley?: { floor: number; softness: number };
  /**
   * A coast: the land takes its height from a cut across a shoreline, and keeps only as
   * much of its hills as the cut says. `baseHeight` then no longer matters.
   */
  coast?: Coast;
  /** Raised domes of land, such as islands. */
  mounds?: readonly Mound[];
  /** Hollows for lakes. */
  basins?: readonly Basin[];
  /** Rectangles levelled for what is built there. */
  levels?: readonly LevelArea[];
  /** Where something grows on the land; the tiles are tinted by it. See `cover.ts`. */
  cover?: CoverRules;
  flats: readonly FlatSpot[];
}

export interface HeightField {
  readonly shape: TerrainShape;
  /** The landscape itself at any point: smooth, without the facets of the drawn surface. */
  sample(x: number, z: number): number;
  /**
   * The surface as it is drawn at its finest and as the aircraft meets it: flat triangles
   * between the lattice points. It has no steps anywhere, tile borders included.
   */
  heightAt(x: number, z: number): number;
}

function smoothstep(from: number, to: number, value: number): number {
  const t = Math.min(Math.max((value - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
}

export function createHeightField(shape: TerrainShape): HeightField {
  const noise = createNoise(shape.seed);
  const offsetX = shape.offsetX ?? 0;
  const offsetZ = shape.offsetZ ?? 0;
  const raw = (x: number, z: number): number =>
    shape.baseHeight +
    shape.amplitude *
      fractal(noise, (x + offsetX) / shape.wavelength, (z + offsetZ) / shape.wavelength, shape);
  const valley = shape.valley;
  const hills = valley
    ? (x: number, z: number): number => {
        // A soft lower limit: far above the floor nothing changes, below it the land
        // is pressed flat against it.
        const above = (raw(x, z) - valley.floor) / valley.softness;
        const soft = above > 30 ? above : Math.log1p(Math.exp(above));
        return valley.floor + soft * valley.softness;
      }
    : raw;

  const coast = shape.coast;
  let shore = hills;
  if (coast) {
    const inlandOf = coastDistance(coast, noise);
    const cut = profileCurve(coast.profile);
    const alongOf = coastAlong(coast);
    const stretches = (coast.stretches ?? []).map((stretch) => ({
      stretch,
      cut: profileCurve(stretch.profile),
    }));
    const jagged = stretches.some((entry) => entry.stretch.jag);
    shore = (x: number, z: number): number => {
      let inland = inlandOf(x, z);
      const along = stretches.length > 0 ? alongOf(x, z) : 0;
      if (jagged) {
        for (const { stretch } of stretches) {
          // Like the bays, the crags end where the coast runs on dead straight.
          const share = stretch.jag
            ? stretchShare(stretch, along) *
              (1 - smoothstep(coast.straightBeyond * 0.7, coast.straightBeyond, Math.abs(along)))
            : 0;
          if (stretch.jag && share > 0) {
            const at = along / stretch.jag.length;
            inland +=
              (noise(at + 31.9, 77.1) +
                0.5 * noise(at * 2.7 - 12.4, 3.3) +
                0.28 * noise(at * 6.3 + 5.1, -8.6)) *
              stretch.jag.depth *
              share;
          }
        }
      }
      let relief = reliefAt(coast.profile, inland);
      let height = cut(inland);
      for (const entry of stretches) {
        const share = stretchShare(entry.stretch, along);
        if (share > 0) {
          height += (entry.cut(inland) - height) * share;
          relief += (reliefAt(entry.stretch.profile, inland) - relief) * share;
        }
      }
      return relief === 0 ? height : height + (hills(x, z) - shape.baseHeight) * relief;
    };
  }

  const mounds = shape.mounds ?? [];
  const raised =
    mounds.length === 0
      ? shore
      : (x: number, z: number): number => {
          let height = shore(x, z);
          for (const mound of mounds) {
            const dx = x - mound.x;
            const dz = z - mound.z;
            const share = (dx * dx + dz * dz) / (mound.radius * mound.radius);
            if (share < 1) {
              height += mound.height * (1 - share) * (1 - share);
            }
          }
          return height;
        };

  const basins = shape.basins ?? [];
  const natural =
    basins.length === 0
      ? raised
      : (x: number, z: number): number => {
          let height = raised(x, z);
          for (const basin of basins) {
            const distance = Math.hypot(x - basin.x, z - basin.z);
            const reach = basin.radius + basin.shore;
            if (distance < reach) {
              // The bowl under the water, running out into the raised shore.
              const inside = distance / basin.radius;
              const profile =
                distance <= basin.radius
                  ? basin.level - basin.depth * (1 - inside * inside)
                  : basin.level + basin.rim * smoothstep(basin.radius, reach, distance);
              // Pushed up and down a little, so the shoreline is not a circle. Not at the
              // outer edge of the water: there the land must stay above it.
              const wander =
                noise((x + offsetX) / 70 + 311.7, (z + offsetZ) / 70 - 127.3) *
                basin.wander *
                (1 - smoothstep(basin.radius, basin.radius + basin.shore * 0.4, distance));
              const dug = 1 - smoothstep(basin.radius + basin.shore * 0.6, reach, distance);
              height += (profile + wander - height) * dug;
            }
          }
          return height;
        };
  const levels = shape.levels ?? [];
  const built =
    levels.length === 0
      ? natural
      : (x: number, z: number): number => {
          let height = natural(x, z);
          for (const area of levels) {
            const outside = Math.hypot(
              Math.max(area.minX - x, x - area.maxX, 0),
              Math.max(area.minZ - z, z - area.maxZ, 0),
            );
            if (outside < area.blend) {
              height += (area.height - height) * (1 - smoothstep(0, area.blend, outside));
            }
          }
          return height;
        };
  const flats = shape.flats.map((spot) => ({ ...spot, height: built(spot.x, spot.z) }));

  const sample = (x: number, z: number): number => {
    let height = built(x, z);
    for (const spot of flats) {
      const distance = Math.hypot(x - spot.x, z - spot.z);
      if (distance < spot.radius + spot.blend) {
        const level = 1 - smoothstep(spot.radius, spot.radius + spot.blend, distance);
        height += (spot.height - height) * level;
      }
    }
    return height;
  };

  // The aircraft asks for the same lattice cell many times in a row; keep its corners.
  let cellX = Number.NaN;
  let cellZ = Number.NaN;
  let h00 = 0;
  let h10 = 0;
  let h01 = 0;
  let h11 = 0;

  const heightAt = (x: number, z: number): number => {
    const ix = Math.floor(x / LATTICE_M);
    const iz = Math.floor(z / LATTICE_M);
    if (ix !== cellX || iz !== cellZ) {
      cellX = ix;
      cellZ = iz;
      const x0 = ix * LATTICE_M;
      const z0 = iz * LATTICE_M;
      h00 = sample(x0, z0);
      h10 = sample(x0 + LATTICE_M, z0);
      h01 = sample(x0, z0 + LATTICE_M);
      h11 = sample(x0 + LATTICE_M, z0 + LATTICE_M);
    }
    const fx = x / LATTICE_M - ix;
    const fz = z / LATTICE_M - iz;
    // Each cell is two triangles, split along the diagonal from its north-east to its
    // south-west corner, exactly as the tiles are drawn (see `chunkData.ts`).
    return fx + fz <= 1
      ? h00 + (h10 - h00) * fx + (h01 - h00) * fz
      : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
  };

  return { shape, sample, heightAt };
}
