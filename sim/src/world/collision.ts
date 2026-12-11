/**
 * What is solid in the world, as plain numbers: where the ground is and what stands on it.
 *
 * The simulation asks this, never the 3D scene, so a flight is the same on every run and
 * can be tested without drawing anything. An environment builds one of these and then
 * draws what it describes.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Where a ray first meets something solid. */
export interface Hit {
  /** Distance from the ray's origin, in metres. */
  distance: number;
  point: Vec3;
  /** Unit vector pointing away from the surface that was hit. */
  normal: Vec3;
}

/** The free room over a spot that an aircraft at some height is in: what is below it and what is above. */
export interface Gap {
  /** The surface below, in metres: the ground, a roof, the deck of a bridge. */
  floor: number;
  /** The underside of whatever is above, in metres; `Infinity` under the open sky. */
  ceiling: number;
}

/**
 * Room that is lower than this does not count as room: the solid below and the solid
 * above are taken as one. A little more than the aircraft is high, in metres.
 */
export const LEAST_ROOM_M = 0.5;

/**
 * What is solid over one spot, from the ground up: a list of spans, each with an
 * underside and a top. A column standing on the ground has its underside far below it.
 * One list is used again and again, so asking costs no memory.
 */
export class Spans {
  private readonly bottoms: number[] = [];
  private readonly tops: number[] = [];
  private count = 0;

  /** Empties the list for the next spot. */
  clear(): this {
    this.count = 0;
    return this;
  }

  /** Something solid from `bottom` up to `top`, in metres. */
  add(bottom: number, top: number): void {
    if (top <= bottom) {
      return;
    }
    // Kept in order of their undersides; there are only ever a few.
    let at = this.count;
    while (at > 0 && (this.bottoms[at - 1] ?? 0) > bottom) {
      this.bottoms[at] = this.bottoms[at - 1] ?? 0;
      this.tops[at] = this.tops[at - 1] ?? 0;
      at -= 1;
    }
    this.bottoms[at] = bottom;
    this.tops[at] = top;
    this.count += 1;
  }

  /** Something solid from far below the ground up to `top`: a building, a pole. */
  column(top: number): void {
    this.add(-Infinity, top);
  }

  /** The top of the highest thing over the spot, or the ground when there is nothing. */
  top(ground: number): number {
    let top = ground;
    for (let index = 0; index < this.count; index++) {
      top = Math.max(top, this.tops[index] ?? ground);
    }
    return top;
  }

  /**
   * The room that holds the height `y`: the floor is the highest surface at or below `y`
   * and the ceiling the underside of the next thing up. A height inside something solid
   * gets the room below that thing, so it lies above the ceiling it is given: that is
   * how the flight notices. The flight asks a little above the aircraft's underside, by
   * the height of a kerb, which is how it steps onto one.
   * @param ground height of the land at the spot
   */
  gapFor(ground: number, y: number, out: Gap): Gap {
    let floor = ground;
    let index = 0;
    while (index < this.count) {
      const bottom = this.bottoms[index] ?? 0;
      let top = this.tops[index] ?? 0;
      index += 1;
      if (bottom - floor < LEAST_ROOM_M) {
        // It stands on the floor, or leaves no room to speak of: part of what is below.
        floor = Math.max(floor, top);
        continue;
      }
      // There is room below this thing. Whatever touches it from above belongs to it.
      let next = index;
      while (next < this.count && (this.bottoms[next] ?? 0) - top < LEAST_ROOM_M) {
        top = Math.max(top, this.tops[next] ?? 0);
        next += 1;
      }
      if (y < top) {
        out.floor = floor;
        out.ceiling = bottom;
        return out;
      }
      floor = Math.max(floor, top);
      index = next;
    }
    out.floor = floor;
    out.ceiling = Infinity;
    return out;
  }
}

export interface CollisionWorld {
  /**
   * Height of the highest surface at (x, z), in metres: the ground, or the top of whatever
   * stands there, seen from above. The aircraft can stand on it. What can be flown under
   * is told by `spaceAt` of the flight's world.
   * @param time simulated time in seconds, for a world in which something solid moves
   *   (a ship on the swell). Left out, it is 0.
   */
  heightAt(x: number, z: number, time?: number): number;
  /**
   * The first solid thing along a ray, or null when the way is free for `maxDistance`.
   * @param direction unit vector
   */
  raycast(origin: Vec3, direction: Vec3, maxDistance: number): Hit | null;
}

/** Where a flight starts. */
export interface Spawn {
  x: number;
  z: number;
  /** Direction the aircraft faces, in radians: 0 is north, positive turns right. */
  heading: number;
}

/** What the flight model needs from the world. */
export interface FlightWorld {
  /** The surface below a spot; `time` (simulated seconds) matters where something solid moves. */
  heightAt(x: number, z: number, time?: number): number;
  /**
   * Height of the water's surface over a spot at a moment, waves included, or null where
   * there is no water. Left out by a world without water. The bed under the water is
   * what `heightAt` gives there. An aircraft that touches water is lost.
   * @param time simulated time in seconds
   */
  waterAt?(x: number, z: number, time: number): number | null;
  /**
   * The room that holds the height `y` over a spot: the surface below it and the
   * underside of whatever is above it (see `Spans.gapFor`). Left out by a world in which
   * nothing can be flown under; the floor is then `heightAt` and there is no ceiling.
   * @param out is filled in and handed back
   */
  spaceAt?(x: number, z: number, y: number, time: number, out: Gap): Gap;
  spawn: Spawn;
}

/** The room that holds the height `y` over a spot, in any world. */
export function roomAt(
  world: FlightWorld,
  x: number,
  z: number,
  y: number,
  time: number,
  out: Gap,
): Gap {
  if (world.spaceAt) {
    return world.spaceAt(x, z, y, time, out);
  }
  out.floor = world.heightAt(x, z, time);
  out.ceiling = Infinity;
  return out;
}

/** A solid box standing on the ground, with its sides along the x and z axes. */
export interface Box {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Height of its top above the ground level of the world, in metres. */
  top: number;
  /**
   * Height of its underside above the ground, in metres, for a box that hangs in the air:
   * the beam of an arch. Left out, the box stands on the ground.
   */
  bottom?: number;
}

/** A box from its centre and size, which is how one thinks of an obstacle. */
export function boxAt(x: number, z: number, width: number, depth: number, height: number): Box {
  return {
    minX: x - width / 2,
    maxX: x + width / 2,
    minZ: z - depth / 2,
    maxZ: z + depth / 2,
    top: height,
  };
}

/**
 * Flat ground with boxes on it.
 *
 * `heightAt` treats every box as wider than it is by `margin` on each side. The aircraft
 * is asked about as a single point, so the margin stands for its own half width: it
 * touches a box when its body does, not only when its centre does.
 */
export class BoxWorld implements CollisionWorld {
  constructor(
    readonly boxes: readonly Box[],
    readonly groundHeight = 0,
    readonly margin = 0,
  ) {}

  heightAt(x: number, z: number): number {
    let height = this.groundHeight;
    const m = this.margin;
    for (const box of this.boxes) {
      if (x >= box.minX - m && x <= box.maxX + m && z >= box.minZ - m && z <= box.maxZ + m) {
        height = Math.max(height, this.groundHeight + box.top);
      }
    }
    return height;
  }

  /** The room an aircraft at height `y` is in: under a box that hangs in the air, or over it. */
  spaceAt(x: number, z: number, y: number, _time: number, out: Gap): Gap {
    const m = this.margin;
    const spans = this.spans.clear();
    for (const box of this.boxes) {
      if (x >= box.minX - m && x <= box.maxX + m && z >= box.minZ - m && z <= box.maxZ + m) {
        spans.add(
          box.bottom === undefined ? -Infinity : this.groundHeight + box.bottom,
          this.groundHeight + box.top,
        );
      }
    }
    return spans.gapFor(this.groundHeight, y, out);
  }

  private readonly spans = new Spans();

  raycast(origin: Vec3, direction: Vec3, maxDistance: number): Hit | null {
    let nearest: Hit | null = null;
    const consider = (distance: number, normal: Vec3): void => {
      if (distance >= 0 && distance <= maxDistance && (!nearest || distance < nearest.distance)) {
        nearest = {
          distance,
          point: {
            x: origin.x + direction.x * distance,
            y: origin.y + direction.y * distance,
            z: origin.z + direction.z * distance,
          },
          normal,
        };
      }
    };

    // The ground, seen from above.
    if (direction.y < 0 && origin.y >= this.groundHeight) {
      consider((this.groundHeight - origin.y) / direction.y, { x: 0, y: 1, z: 0 });
    }

    for (const box of this.boxes) {
      const hit = rayIntoBox(origin, direction, box, this.groundHeight);
      if (hit) {
        consider(hit.distance, hit.normal);
      }
    }
    return nearest;
  }
}

/**
 * Where a ray enters a box, by the usual method: for each axis find where the ray passes
 * the two faces, and the ray is inside the box between the latest entry and the earliest
 * exit. Null when it misses or starts inside.
 */
export function rayIntoBox(
  origin: Vec3,
  direction: Vec3,
  box: Box,
  ground: number,
): { distance: number; normal: Vec3 } | null {
  const axes: [number, number, number, number, Vec3][] = [
    [origin.x, direction.x, box.minX, box.maxX, { x: 1, y: 0, z: 0 }],
    [origin.y, direction.y, ground + (box.bottom ?? 0), ground + box.top, { x: 0, y: 1, z: 0 }],
    [origin.z, direction.z, box.minZ, box.maxZ, { x: 0, y: 0, z: 1 }],
  ];
  let enter = -Infinity;
  let exit = Infinity;
  let normal: Vec3 = { x: 0, y: 1, z: 0 };
  for (const [start, step, low, high, axis] of axes) {
    if (step === 0) {
      if (start < low || start > high) {
        return null; // runs alongside the box, outside it
      }
      continue;
    }
    const first = (low - start) / step;
    const second = (high - start) / step;
    const near = Math.min(first, second);
    if (near > enter) {
      enter = near;
      // The face that is entered looks back along the ray.
      const sign = step > 0 ? -1 : 1;
      normal = { x: axis.x * sign, y: axis.y * sign, z: axis.z * sign };
    }
    exit = Math.min(exit, Math.max(first, second));
  }
  return enter <= exit && enter >= 0 ? { distance: enter, normal } : null;
}

/** Nothing but level ground at height 0, with the start at the origin facing north. */
export const FLAT_WORLD: FlightWorld & CollisionWorld = {
  heightAt: () => 0,
  raycast: (origin, direction, maxDistance) =>
    new BoxWorld([]).raycast(origin, direction, maxDistance),
  spawn: { x: 0, z: 0, heading: 0 },
};
