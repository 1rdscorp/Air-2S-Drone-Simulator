import { type Hit, rayIntoBox, type Spans, type Vec3 } from './collision';

/**
 * Many solid things on the ground of a place, found quickly: a town has thousands of
 * buildings, and the flight asks what is below it many times a second. The ground is cut
 * into squares, each square knows what stands in it, and a question only looks at the
 * few things of one square. Plain numbers and no graphics.
 *
 * Most of these are columns from far below the ground up to their top. One that has an
 * underside (`bottom`, or the `belly` of something round) hangs in the air and can be
 * flown under: the deck of a bridge, the crown of a tree. `topAt` is the view from above;
 * `spansAt` says what is solid at which heights.
 */

/** A solid box with its sides along the x and z axes. */
export interface SolidBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Height of its top in the world, in metres. With a `gable`, the top of its walls. */
  top: number;
  /**
   * Height of its underside in the world, in metres, for a box with room below it. It
   * should be thicker than a kerb is high. Left out, the box reaches down into the ground.
   */
  bottom?: number;
  /**
   * A pitched roof on top: its ridge runs along this axis through the middle of the box
   * and lies `rise` metres above the walls.
   */
  gable?: { along: 'x' | 'z'; rise: number };
}

/** Something round, seen from above: a tower, a mast, the crown of a tree. */
export interface SolidRound {
  x: number;
  z: number;
  radius: number;
  /** Height of its top in the world, at the middle, in metres. */
  top: number;
  /**
   * A rounded top: it falls by this much from the middle to the rim, as the upper half
   * of an egg does. Left out, the top is level.
   */
  dome?: number;
  /**
   * A rounded underside as well, which makes a whole egg of it: its lowest point lies
   * this far below its top, at the middle, and the underside rises to meet the dome at
   * the rim. Needs a `dome`. Left out, the thing reaches down into the ground.
   */
  belly?: number;
}

/** Side of a square of the grid, in metres. */
export const SOLID_CELL_M = 32;

/** Everything reaches down to this far below its top at least, for rays, in metres. */
const COLUMN_DEPTH_M = 1000;

/** The height of a box's top over a spot inside it. */
function boxTop(box: SolidBox, x: number, z: number): number {
  const gable = box.gable;
  if (!gable) {
    return box.top;
  }
  // The roof falls from the ridge in the middle to the walls on either side.
  const across =
    gable.along === 'x'
      ? Math.abs(z - (box.minZ + box.maxZ) / 2) / ((box.maxZ - box.minZ) / 2)
      : Math.abs(x - (box.minX + box.maxX) / 2) / ((box.maxX - box.minX) / 2);
  return box.top + gable.rise * Math.max(1 - across, 0);
}

export class SolidGrid {
  /** For each square that holds something: the numbers of its boxes and of its round things. */
  private readonly cells = new Map<number, { boxes: number[]; rounds: number[] }>();
  /** For rays: which ray looked at a box last, so no box is looked at twice by one ray. */
  private readonly seenBy: Uint32Array;
  private rays = 0;

  /**
   * @param margin half the width of the aircraft: for `topAt`, everything counts as
   *   that much wider. Rays meet things at their true size.
   */
  constructor(
    readonly boxes: readonly SolidBox[],
    readonly rounds: readonly SolidRound[] = [],
    readonly margin = 0,
    private readonly cell = SOLID_CELL_M,
  ) {
    this.seenBy = new Uint32Array(boxes.length);
    boxes.forEach((box, index) => {
      this.enter(box.minX, box.maxX, box.minZ, box.maxZ, (found) => found.boxes.push(index));
    });
    rounds.forEach((round, index) => {
      this.enter(
        round.x - round.radius,
        round.x + round.radius,
        round.z - round.radius,
        round.z + round.radius,
        (found) => found.rounds.push(index),
      );
    });
  }

  /** How many squares of the grid hold something. */
  get squares(): number {
    return this.cells.size;
  }

  /** The most things any one square holds: what a question has to look through at worst. */
  get fullest(): number {
    let most = 0;
    for (const cell of this.cells.values()) {
      most = Math.max(most, cell.boxes.length + cell.rounds.length);
    }
    return most;
  }

  /** The top of the highest thing over a spot, in metres, or null where nothing stands. */
  topAt(x: number, z: number): number | null {
    const found = this.cells.get(this.key(Math.floor(x / this.cell), Math.floor(z / this.cell)));
    if (!found) {
      return null;
    }
    const m = this.margin;
    let top: number | null = null;
    for (const index of found.boxes) {
      const box = this.boxes[index];
      if (box && x >= box.minX - m && x <= box.maxX + m && z >= box.minZ - m && z <= box.maxZ + m) {
        const height = boxTop(box, x, z);
        top = top === null ? height : Math.max(top, height);
      }
    }
    for (const index of found.rounds) {
      const round = this.rounds[index];
      if (!round) {
        continue;
      }
      const distance = Math.hypot(x - round.x, z - round.z);
      if (distance <= round.radius + m) {
        let height = round.top;
        if (round.dome) {
          const share = Math.min(Math.max(distance - m, 0) / round.radius, 1);
          height -= round.dome * (1 - Math.sqrt(1 - share * share));
        }
        top = top === null ? height : Math.max(top, height);
      }
    }
    return top;
  }

  /**
   * What is solid over a spot, added to `spans`: each thing from its underside (or from
   * far below the ground) up to its top. The tops are those of `topAt`.
   */
  spansAt(x: number, z: number, spans: Spans): void {
    const found = this.cells.get(this.key(Math.floor(x / this.cell), Math.floor(z / this.cell)));
    if (!found) {
      return;
    }
    const m = this.margin;
    for (const index of found.boxes) {
      const box = this.boxes[index];
      if (box && x >= box.minX - m && x <= box.maxX + m && z >= box.minZ - m && z <= box.maxZ + m) {
        spans.add(box.bottom ?? -Infinity, boxTop(box, x, z));
      }
    }
    for (const index of found.rounds) {
      const round = this.rounds[index];
      if (!round) {
        continue;
      }
      const distance = Math.hypot(x - round.x, z - round.z);
      if (distance > round.radius + m) {
        continue;
      }
      if (!round.dome) {
        spans.column(round.top);
        continue;
      }
      const share = Math.min(Math.max(distance - m, 0) / round.radius, 1);
      const curve = Math.sqrt(1 - share * share);
      const top = round.top - round.dome * (1 - curve);
      if (round.belly === undefined) {
        spans.column(top);
      } else {
        // The widest part lies `dome` below the top; the underside hangs from there.
        const middle = round.top - round.dome;
        spans.add(middle - (round.belly - round.dome) * curve, top);
      }
    }
  }

  /**
   * The first box along a ray, or null when the way is free for `maxDistance`. The ray
   * goes from square to square and only looks at the boxes of the squares it crosses.
   * A pitched roof counts up to the top of its walls.
   * Rays see the boxes, not the round things or the pitch of a roof. Nothing flies by
   * them: the obstacle sensors measure the rooms the flight meets (`spansAt`).
   * @param direction unit vector
   */
  raycast(origin: Vec3, direction: Vec3, maxDistance: number): Hit | null {
    this.rays = this.rays >= 0xffffffff ? 1 : this.rays + 1;
    if (this.rays === 1) {
      this.seenBy.fill(0);
    }
    const size = this.cell;
    let ix = Math.floor(origin.x / size);
    let iz = Math.floor(origin.z / size);
    const stepX = direction.x > 0 ? 1 : -1;
    const stepZ = direction.z > 0 ? 1 : -1;
    // How far along the ray the next border of a square lies, and from one to the next.
    const perX = direction.x === 0 ? Infinity : Math.abs(size / direction.x);
    const perZ = direction.z === 0 ? Infinity : Math.abs(size / direction.z);
    let nextX =
      direction.x === 0
        ? Infinity
        : ((direction.x > 0 ? (ix + 1) * size : ix * size) - origin.x) / direction.x;
    let nextZ =
      direction.z === 0
        ? Infinity
        : ((direction.z > 0 ? (iz + 1) * size : iz * size) - origin.z) / direction.z;

    let nearest: { distance: number; normal: Vec3 } | null = null;
    let entered = 0;
    while (entered <= maxDistance && (!nearest || entered <= nearest.distance)) {
      const found = this.cells.get(this.key(ix, iz));
      if (found) {
        for (const index of found.boxes) {
          const box = this.boxes[index];
          if (!box || this.seenBy[index] === this.rays) {
            continue;
          }
          this.seenBy[index] = this.rays;
          const floor = box.top - COLUMN_DEPTH_M;
          // The box as a ray meets it: from its underside, or from far below, to its top.
          const hit = rayIntoBox(
            origin,
            direction,
            {
              minX: box.minX,
              maxX: box.maxX,
              minZ: box.minZ,
              maxZ: box.maxZ,
              top: COLUMN_DEPTH_M,
              ...(box.bottom === undefined ? {} : { bottom: box.bottom - floor }),
            },
            floor,
          );
          if (hit && hit.distance <= maxDistance && (!nearest || hit.distance < nearest.distance)) {
            nearest = hit;
          }
        }
      }
      if (nextX === Infinity && nextZ === Infinity) {
        break; // straight up or down: it never leaves its square
      }
      if (nextX < nextZ) {
        entered = nextX;
        nextX += perX;
        ix += stepX;
      } else {
        entered = nextZ;
        nextZ += perZ;
        iz += stepZ;
      }
    }
    if (!nearest) {
      return null;
    }
    return {
      distance: nearest.distance,
      point: {
        x: origin.x + direction.x * nearest.distance,
        y: origin.y + direction.y * nearest.distance,
        z: origin.z + direction.z * nearest.distance,
      },
      normal: nearest.normal,
    };
  }

  /** Good for sixty kilometres in every direction with squares of 32 m. */
  private key(ix: number, iz: number): number {
    return (ix + 32768) * 65536 + (iz + 32768);
  }

  /** Puts something into every square its outline touches, margin included. */
  private enter(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    put: (cell: { boxes: number[]; rounds: number[] }) => void,
  ): void {
    const size = this.cell;
    const m = this.margin;
    for (let iz = Math.floor((minZ - m) / size); iz <= Math.floor((maxZ + m) / size); iz++) {
      for (let ix = Math.floor((minX - m) / size); ix <= Math.floor((maxX + m) / size); ix++) {
        const key = this.key(ix, iz);
        let cell = this.cells.get(key);
        if (!cell) {
          cell = { boxes: [], rounds: [] };
          this.cells.set(key, cell);
        }
        put(cell);
      }
    }
  }
}
