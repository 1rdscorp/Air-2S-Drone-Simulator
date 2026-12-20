import { LAMP_COLOURS, type Lamp } from '../core/lamps';
import type { Spans } from './collision';
/**
 * What stands on the beach, as plain numbers: a pier, a lifeguard tower and umbrellas
 * with loungers. This file says how big they are and how high the top of each is over
 * any spot. The simulation asks it; `beachMarksView.ts` draws exactly what it says.
 *
 * Pier and tower are measured in their own frame: `x` ahead (the way the pier runs, the
 * way the tower looks), `z` to the right.
 */

/**
 * The pier: a wooden walkway on piles with a wider platform at its head. Lengths in
 * metres; `x` runs from the land (0) to the head, heights are above the still sea.
 */
export const PIER = {
  length: 150,
  halfWidth: 2.2,
  /** Top of the deck. */
  deck: 3.1,
  thickness: 0.3,
  rail: { height: 1.05, thick: 0.08 },
  /** The platform at the end: from where, and half its width. */
  head: { from: 136, halfWidth: 6.5 },
  /** Pairs of piles: the gap between pairs, their radius, how far in from the edge, how deep they are drawn. */
  piles: { every: 7.5, radius: 0.2, inset: 0.35, foot: -7 },
  /** The beam across each row of piles, under the deck: how deep, half its thickness, how far past the piles. */
  beam: { deep: 0.3, halfThick: 0.15, beyond: 0.3 },
  /** Lamp posts along the left rail: the first, the gap, their top above the deck, the size of the lantern. */
  lamps: { first: 15, every: 30, top: 3.4, radius: 0.2 },
} as const;

/**
 * The lamps of the pier, in its own frame (heights above the still sea): one in every
 * lantern, each with a pool of light on the deck in front of it.
 */
export function pierLamps(): Lamp[] {
  const { halfWidth, deck, rail, head, lamps } = PIER;
  const list: Lamp[] = [];
  for (let x = lamps.first; x < head.from; x += lamps.every) {
    list.push({
      x,
      y: deck + lamps.top - 0.15,
      z: -(halfWidth - rail.thick / 2),
      color: LAMP_COLOURS.street,
      size: 0.9,
      // The deck is narrow: the pool lies on its middle and stays on the planks.
      pool: { radius: halfWidth - 0.1, y: deck, z: 0, strength: 1.2 },
    });
  }
  return list;
}

/** A row of piles across the pier: how far along it stands and where its piles are across. */
export interface PileRow {
  x: number;
  /** The outermost piles stand this far from the middle. */
  half: number;
  places: readonly number[];
}

/** The row of piles nearest to a distance along the pier: a pair under the walkway, four under the head. */
export function pileRowNear(x: number): PileRow {
  const { length, halfWidth, head, piles } = PIER;
  const last = Math.ceil((length - piles.every / 2) / piles.every) - 1;
  const index = Math.min(Math.max(Math.round((x - piles.every / 2) / piles.every), 0), last);
  const at = piles.every / 2 + index * piles.every;
  const half = (at >= head.from ? head.halfWidth : halfWidth) - piles.inset;
  return {
    x: at,
    half,
    places: at >= head.from ? [-half, -half / 3, half / 3, half] : [-half, half],
  };
}

/** Every row of piles, from the land to the head. */
export function pileRows(): PileRow[] {
  const rows: PileRow[] = [];
  for (let x = PIER.piles.every / 2; x < PIER.length; x += PIER.piles.every) {
    rows.push(pileRowNear(x));
  }
  return rows;
}

/** The middle of the landing mark on the head of the pier, along and across it. */
export const PIER_LANDING = { x: 143, z: 0, radius: 2.3 } as const;

/**
 * The lifeguard tower: a cabin on stilts with a deck in front, a roof that rises
 * towards the sea, a ramp down behind and a flag. Heights in metres above its ground.
 */
export const TOWER = {
  platform: { minX: -2.2, maxX: 2.2, minZ: -2, maxZ: 2, top: 2.1, thickness: 0.2 },
  cabin: { minX: -2, maxX: 0.6, minZ: -1.6, maxZ: 1.6, top: 4.3 },
  /** The roof's upper side: its height at the back edge and at the front edge. */
  roof: { minX: -2.4, maxX: 1.8, minZ: -2, maxZ: 2, back: 4.4, front: 5, thickness: 0.12 },
  /** The ramp falls from the platform at its `maxX` to the ground at its `minX`. */
  ramp: { minX: -6.6, maxX: -2.2, minZ: -0.65, maxZ: 0.65 },
  legs: { inset: 0.3, radius: 0.11 },
  flag: { x: -1.7, z: 1.3, radius: 0.04, top: 6.8 },
} as const;

/** An umbrella and the two loungers under it. Heights in metres above the sand. */
export const UMBRELLA = {
  radius: 1.5,
  /** Height of the rim of the canopy, and of its tip. */
  edge: 1.95,
  tip: 2.4,
  pole: 0.03,
  /** The loungers lie either side of the pole, `aside` from it, and fit under the canopy. */
  lounger: { length: 1.9, width: 0.62, top: 0.32, aside: 0.72 },
} as const;

/**
 * The top of the pier over a spot of its own plan, above the still sea, or null beside
 * it. `margin` makes everything that much wider: half the width of the aircraft.
 */
export function pierTop(x: number, z: number, margin = 0): number | null {
  const { length, halfWidth, deck, rail, head, lamps } = PIER;
  if (x < -margin || x > length + margin) {
    return null;
  }
  const onHead = x >= head.from - margin;
  const half = onHead ? head.halfWidth : halfWidth;
  const across = Math.abs(z);
  if (across > half + margin) {
    return null;
  }
  // The lamp posts stand on the left rail of the walkway.
  if (x < head.from) {
    const along = (x - lamps.first) / lamps.every;
    const nearest = lamps.first + Math.round(along) * lamps.every;
    if (
      nearest >= lamps.first &&
      nearest < head.from &&
      Math.hypot(x - nearest, z + halfWidth - rail.thick / 2) <= lamps.radius + margin
    ) {
      return deck + lamps.top;
    }
  }
  const reach = rail.thick + margin;
  const railed =
    // Along both sides, of the walkway and of the head.
    across >= half - reach ||
    // Across the far end.
    x >= length - reach ||
    // The landward side of the head, either side of where the walkway comes in.
    (onHead && x <= head.from + reach && across >= halfWidth - reach);
  return railed ? deck + rail.height : deck;
}

/**
 * What of the pier is solid over a spot of its own plan, added to `spans` with heights
 * above `level` (the still sea): the deck with whatever stands on it, down to its
 * underside or to the beam of a row of piles, and a pile all the way down. Between the
 * piles there is room below the deck. Says whether the spot is under the pier at all.
 */
export function pierSpans(
  x: number,
  z: number,
  margin: number,
  level: number,
  spans: Spans,
): boolean {
  const top = pierTop(x, z, margin);
  if (top === null) {
    return false;
  }
  const { deck, thickness, piles, beam } = PIER;
  const row = pileRowNear(x);
  for (const place of row.places) {
    if (Math.hypot(x - row.x, z - place) <= piles.radius + margin) {
      spans.column(level + top);
      return true;
    }
  }
  const underBeam =
    Math.abs(x - row.x) <= beam.halfThick + margin &&
    Math.abs(z) <= row.half + beam.beyond + margin;
  spans.add(level + deck - thickness - (underBeam ? beam.deep : 0), level + top);
  return true;
}

function inBox(
  box: { minX: number; maxX: number; minZ: number; maxZ: number },
  x: number,
  z: number,
  margin: number,
): boolean {
  return (
    x >= box.minX - margin &&
    x <= box.maxX + margin &&
    z >= box.minZ - margin &&
    z <= box.maxZ + margin
  );
}

/** The top of the lifeguard tower over a spot, above its ground, or null beside it. */
export function towerTop(ahead: number, right: number, margin = 0): number | null {
  const { platform, roof, ramp, flag } = TOWER;
  if (Math.hypot(ahead - flag.x, right - flag.z) <= flag.radius + margin) {
    return flag.top;
  }
  if (inBox(roof, ahead, right, margin)) {
    // The roof rises evenly from its back edge to its front edge.
    const share = (ahead - roof.minX) / (roof.maxX - roof.minX);
    return roof.back + (roof.front - roof.back) * Math.min(Math.max(share, 0), 1);
  }
  if (inBox(platform, ahead, right, margin)) {
    return platform.top;
  }
  if (inBox(ramp, ahead, right, margin)) {
    const share = (ahead + margin - ramp.minX) / (ramp.maxX - ramp.minX);
    return platform.top * Math.min(Math.max(share, 0), 1);
  }
  return null;
}

/**
 * The top of an umbrella at a distance from its pole, above its sand, or null beyond
 * its rim: a shallow cone. The loungers lie wholly under it.
 */
export function umbrellaTop(distance: number, margin = 0): number | null {
  if (distance > UMBRELLA.radius + margin) {
    return null;
  }
  const share = Math.max(distance - margin, 0) / UMBRELLA.radius;
  return UMBRELLA.tip - (UMBRELLA.tip - UMBRELLA.edge) * share;
}

/** Side of a square of the umbrellas' lookup grid, in metres. */
const UMBRELLA_CELL_M = 6;

export interface BeachMarksLayout {
  /** Where the pier leaves the land, and the way it runs. */
  pier: { x: number; z: number; headingDeg: number };
  /** The tower and the height of the sand it stands on. */
  tower: { x: number; z: number; headingDeg: number; ground: number };
  /** The umbrellas, each with the height of its sand. */
  umbrellas: readonly { x: number; z: number; ground: number; colour: number }[];
}

interface Frame {
  x: number;
  z: number;
  /** Unit vectors ahead and to the right, as x and z. */
  aheadX: number;
  aheadZ: number;
  rightX: number;
  rightZ: number;
}

function frame(place: { x: number; z: number; headingDeg: number }): Frame {
  const heading = (place.headingDeg * Math.PI) / 180;
  // Heading 0 is north, -z; to its right is east, +x.
  return {
    x: place.x,
    z: place.z,
    aheadX: Math.sin(heading),
    aheadZ: -Math.cos(heading),
    rightX: Math.cos(heading),
    rightZ: Math.sin(heading),
  };
}

/** Longer than the tower is from its middle to its furthest corner, in metres: for a quick "not near". */
const TOWER_REACH_M = 8;

/** The marks of a beach: where each one is and what is solid. None of them moves. */
export class BeachMarks {
  private readonly pierFrame: Frame;
  private readonly towerFrame: Frame;
  /** The stretch of sand the umbrellas stand on, with room for their canopies. */
  private readonly umbrellaField: { minX: number; maxX: number; minZ: number; maxZ: number };
  /**
   * The umbrellas sorted into squares of the field, each under every square its canopy
   * reaches into: a spot is then compared with the few umbrellas near it, not with all.
   * The flight asks many times a step, and the start of the place is in this field.
   */
  private readonly umbrellaCells: (readonly BeachMarksLayout['umbrellas'][number][])[] = [];
  private umbrellaColumns = 0;
  private umbrellaRows = 0;

  /**
   * @param level height of the still sea
   * @param margin half the width of the aircraft: everything counts as that much wider
   */
  constructor(
    readonly layout: BeachMarksLayout,
    private readonly level: number,
    private readonly margin = 0,
  ) {
    this.pierFrame = frame(layout.pier);
    this.towerFrame = frame(layout.tower);
    const reach = UMBRELLA.radius + margin;
    const field = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (const umbrella of layout.umbrellas) {
      field.minX = Math.min(field.minX, umbrella.x - reach);
      field.maxX = Math.max(field.maxX, umbrella.x + reach);
      field.minZ = Math.min(field.minZ, umbrella.z - reach);
      field.maxZ = Math.max(field.maxZ, umbrella.z + reach);
    }
    this.umbrellaField = field;
    if (layout.umbrellas.length === 0) {
      return;
    }
    this.umbrellaColumns = Math.ceil((field.maxX - field.minX) / UMBRELLA_CELL_M) || 1;
    this.umbrellaRows = Math.ceil((field.maxZ - field.minZ) / UMBRELLA_CELL_M) || 1;
    const cells: BeachMarksLayout['umbrellas'][number][][] = [];
    for (let i = 0; i < this.umbrellaColumns * this.umbrellaRows; i += 1) {
      cells.push([]);
    }
    for (const umbrella of layout.umbrellas) {
      const fromColumn = this.umbrellaColumn(umbrella.x - reach);
      const toColumn = this.umbrellaColumn(umbrella.x + reach);
      const fromRow = this.umbrellaRow(umbrella.z - reach);
      const toRow = this.umbrellaRow(umbrella.z + reach);
      for (let row = fromRow; row <= toRow; row += 1) {
        for (let column = fromColumn; column <= toColumn; column += 1) {
          cells[row * this.umbrellaColumns + column]?.push(umbrella);
        }
      }
    }
    this.umbrellaCells = cells;
  }

  private umbrellaColumn(x: number): number {
    const column = Math.floor((x - this.umbrellaField.minX) / UMBRELLA_CELL_M);
    return Math.min(Math.max(column, 0), this.umbrellaColumns - 1);
  }

  private umbrellaRow(z: number): number {
    const row = Math.floor((z - this.umbrellaField.minZ) / UMBRELLA_CELL_M);
    return Math.min(Math.max(row, 0), this.umbrellaRows - 1);
  }

  /** The landing mark on the head of the pier, in the world: where it is and how high. */
  pierLanding(): { x: number; y: number; z: number } {
    const f = this.pierFrame;
    return {
      x: f.x + f.aheadX * PIER_LANDING.x + f.rightX * PIER_LANDING.z,
      y: this.level + PIER.deck,
      z: f.z + f.aheadZ * PIER_LANDING.x + f.rightZ * PIER_LANDING.z,
    };
  }

  /**
   * What is solid over a spot, added to `spans`: the pier as a deck on piles with room
   * below, the tower and the umbrellas down to the sand. The tops are those of `topAt`.
   */
  spansAt(x: number, z: number, spans: Spans): void {
    const p = this.pierFrame;
    const dx = x - p.x;
    const dz = z - p.z;
    const along = dx * p.aheadX + dz * p.aheadZ;
    const across = dx * p.rightX + dz * p.rightZ;
    if (pierSpans(along, across, this.margin, this.level, spans)) {
      return;
    }
    const top = this.topAt(x, z);
    if (top !== null) {
      spans.column(top);
    }
  }

  /** The top of whatever mark is over a spot, in metres, or null where there is none. */
  topAt(x: number, z: number): number | null {
    const p = this.pierFrame;
    let dx = x - p.x;
    let dz = z - p.z;
    const pier = pierTop(dx * p.aheadX + dz * p.aheadZ, dx * p.rightX + dz * p.rightZ, this.margin);
    if (pier !== null) {
      return this.level + pier;
    }

    const t = this.towerFrame;
    dx = x - t.x;
    dz = z - t.z;
    if (Math.abs(dx) < TOWER_REACH_M && Math.abs(dz) < TOWER_REACH_M) {
      const top = towerTop(
        dx * t.aheadX + dz * t.aheadZ,
        dx * t.rightX + dz * t.rightZ,
        this.margin,
      );
      if (top !== null) {
        return this.layout.tower.ground + top;
      }
    }

    const field = this.umbrellaField;
    if (x < field.minX || x > field.maxX || z < field.minZ || z > field.maxZ) {
      return null;
    }
    let highest: number | null = null;
    const near =
      this.umbrellaCells[this.umbrellaRow(z) * this.umbrellaColumns + this.umbrellaColumn(x)];
    if (!near) {
      return null;
    }
    for (const umbrella of near) {
      const top = umbrellaTop(Math.hypot(x - umbrella.x, z - umbrella.z), this.margin);
      if (top !== null) {
        highest = Math.max(highest ?? -Infinity, umbrella.ground + top);
      }
    }
    return highest;
  }
}
