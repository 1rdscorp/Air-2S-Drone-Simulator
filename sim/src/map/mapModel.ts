/**
 * The map in the corner, as plain numbers: how much of the place it shows, where a spot
 * of the world lies on it, and what colour the land has there. North is up.
 *
 * The map reads the place and the aircraft and changes nothing.
 */

/** How the map is shown: in the corner, large in the middle, or not at all. */
export const MAP_MODES = ['small', 'large', 'off'] as const;
export type MapMode = (typeof MAP_MODES)[number];

export const MAP_MODE_NAMES: Record<MapMode, string> = {
  small: 'small',
  large: 'large',
  off: 'off',
};

export function nextMapMode(mode: MapMode): MapMode {
  return MAP_MODES[(MAP_MODES.indexOf(mode) + 1) % MAP_MODES.length] ?? 'small';
}

/** The numbers of the map; all chosen. */
export const MAP_CHOSEN = {
  /** From the middle of the map to its edge, in metres: the steps it goes through. */
  halfSpans: [100, 200, 400, 800, 1600, 3200, 6400, 12800],
  /** The home point is kept within this share of the way from the middle to the edge. */
  homeInside: 0.8,
  /** The map shows less again only when the home point is well inside the smaller one. */
  narrowAt: 0.65,
  /** The picture of the land has this many squares along a side. */
  cells: 192,
  /** The picture of the land covers this many times what the map shows, so that the
   *  aircraft can fly on for a while before it has to be made again. */
  cover: 1.6,
  /** It is made again when the aircraft is this share of the map's half width from the
   *  middle of the picture. */
  redrawAt: 0.25,
  /** The picture of the land may take this many milliseconds of every picture of the
   *  flight, and is given one row of squares in any case. */
  budgetMs: 2.5,
  /** A track is drawn with at most this many points. */
  trackPoints: 500,
} as const;

/**
 * How much the map shows: the smallest step that holds the home point. It is given the
 * step in use so that it does not flip back and forth at a border.
 * @param fromHome level distance from the aircraft to the home point, in metres
 */
export function chooseHalfSpan(fromHome: number, inUse: number | null): number {
  const steps = MAP_CHOSEN.halfSpans;
  const largest = steps[steps.length - 1] ?? 1000;
  const fitting = (share: number): number =>
    steps.find((step) => fromHome <= share * step) ?? largest;
  const needed = fitting(MAP_CHOSEN.homeInside);
  if (inUse === null || needed > inUse) {
    return needed;
  }
  const roomy = fitting(MAP_CHOSEN.homeInside * MAP_CHOSEN.narrowAt);
  return roomy < inUse ? roomy : inUse;
}

/** What the map shows: the spot in its middle and how far it reaches from there. */
export interface MapView {
  centreX: number;
  centreZ: number;
  halfSpan: number;
}

export interface MapPoint {
  x: number;
  y: number;
  /** True when the spot lies beyond the edge and was put on the edge. */
  outside: boolean;
}

/**
 * Where a spot of the world lies on a square map `size` pixels wide. North (−Z) is up,
 * east (+X) is right.
 */
export function toMap(view: MapView, x: number, z: number, size: number, out: MapPoint): MapPoint {
  const half = size / 2;
  out.x = half + ((x - view.centreX) / view.halfSpan) * half;
  out.y = half + ((z - view.centreZ) / view.halfSpan) * half;
  out.outside = false;
  return out;
}

/**
 * Keeps a point of the map `margin` pixels inside its edge: one beyond is moved along the
 * line from the middle onto that inner edge, so it still shows the direction.
 */
export function keepOnMap(point: MapPoint, size: number, margin: number): MapPoint {
  const half = size / 2;
  const reach = half - margin;
  const dx = point.x - half;
  const dy = point.y - half;
  const most = Math.max(Math.abs(dx), Math.abs(dy));
  if (most > reach && most > 0) {
    point.x = half + (dx / most) * reach;
    point.y = half + (dy / most) * reach;
    point.outside = true;
  }
  return point;
}

/** A round distance for the scale of the map: half of what it shows from middle to edge. */
export function scaleLabel(halfSpan: number): { metres: number; text: string } {
  const metres = halfSpan / 2;
  return {
    metres,
    text: metres < 1000 ? `${Math.round(metres)} m` : `${metres / 1000} km`,
  };
}

/** Every how many points of a track one is drawn, so that it has `most` points at most. */
export function trackStride(points: number, most: number = MAP_CHOSEN.trackPoints): number {
  return Math.max(1, Math.ceil(points / most));
}

// ---- The picture of the land ---------------------------------------------------------------

/** What the map asks of a place. */
export interface MapSource {
  /** The top of whatever is over a spot: land, a roof, a tree. Under water, the bed. */
  topAt(x: number, z: number): number;
  /** The land itself, without what stands on it. */
  landAt(x: number, z: number): number;
  /** The water's surface over a spot, or null where there is none. */
  waterAt(x: number, z: number): number | null;
}

type Rgb = readonly [number, number, number];

/** The land's colour by its height in metres. */
const LAND_RAMP: readonly (readonly [number, Rgb])[] = [
  [0, [98, 130, 80]],
  [150, [122, 136, 88]],
  [500, [136, 128, 106]],
  [1000, [152, 148, 142]],
  [1600, [232, 234, 238]],
];
const SHALLOW: Rgb = [104, 160, 176];
const DEEP: Rgb = [44, 86, 128];
/** Water deeper than this, in metres, has the colour of deep water. */
const DEEP_AT_M = 12;
/** A level roof. */
const ROOF: Rgb = [186, 188, 194];
/** Trees, and whatever else stands without a level top: the land's colour darkened towards this. */
const GROWTH: Rgb = [52, 74, 56];
/** Something this much higher than the land stands on it. */
const STANDS_M = 1.2;
/** Land by the water: sand, up to this many metres above the water's level. */
const SAND: Rgb = [214, 198, 152];
const SAND_REACH_M = 3.5;

function landColour(height: number, out: number[]): void {
  let from = LAND_RAMP[0] ?? [0, [0, 0, 0] as Rgb];
  let to = from;
  for (const stop of LAND_RAMP) {
    to = stop;
    if (height <= stop[0]) {
      break;
    }
    from = stop;
  }
  const span = to[0] - from[0];
  const share = span > 0 ? Math.min(1, Math.max(0, (height - from[0]) / span)) : 0;
  for (let i = 0; i < 3; i += 1) {
    out[i] = (from[1][i] ?? 0) + ((to[1][i] ?? 0) - (from[1][i] ?? 0)) * share;
  }
}

const scratchColour = [0, 0, 0];

/**
 * The colour of one square of the map, written into `pixels` at `at` (four bytes).
 * `westTop` and `northTop` are the tops of the squares to its left and above it; the
 * land is shaded by them as if lit from the north-west. NaN where there is no such square.
 * `shore` is the level of the water in this part of the place, or null where there is
 * none: land just above it is sand.
 */
export function paintCell(
  source: MapSource,
  x: number,
  z: number,
  cell: number,
  top: number,
  westTop: number,
  northTop: number,
  pixels: Uint8ClampedArray,
  at: number,
  shore: number | null = null,
): void {
  const colour = scratchColour;
  const water = source.waterAt(x, z);
  if (water !== null && water > top) {
    const share = Math.min(1, (water - top) / DEEP_AT_M);
    for (let i = 0; i < 3; i += 1) {
      colour[i] = (SHALLOW[i] ?? 0) + ((DEEP[i] ?? 0) - (SHALLOW[i] ?? 0)) * share;
    }
  } else {
    const land = source.landAt(x, z);
    landColour(land, colour);
    if (shore !== null && land < shore + SAND_REACH_M) {
      const share = Math.min(1, Math.max(0, 1 - (land - shore) / SAND_REACH_M)) ** 0.6;
      for (let i = 0; i < 3; i += 1) {
        colour[i] = (colour[i] ?? 0) + ((SAND[i] ?? 0) - (colour[i] ?? 0)) * share;
      }
    }
    const west = Number.isNaN(westTop) ? top : westTop;
    const north = Number.isNaN(northTop) ? top : northTop;
    if (top - land > STANDS_M) {
      const level = Math.abs(top - west) < 0.02 || Math.abs(top - north) < 0.02;
      const [toR, toG, toB] = level ? ROOF : GROWTH;
      const share = level ? 1 : 0.55;
      colour[0] = (colour[0] ?? 0) + (toR - (colour[0] ?? 0)) * share;
      colour[1] = (colour[1] ?? 0) + (toG - (colour[1] ?? 0)) * share;
      colour[2] = (colour[2] ?? 0) + (toB - (colour[2] ?? 0)) * share;
    }
    // Lit from the north-west: ground that rises towards the south-east is bright.
    const rise = (top - west + (top - north)) / (2 * cell);
    const shade = Math.min(1.3, Math.max(0.62, 1 + rise * 0.9));
    colour[0] = (colour[0] ?? 0) * shade;
    colour[1] = (colour[1] ?? 0) * shade;
    colour[2] = (colour[2] ?? 0) * shade;
  }
  pixels[at] = colour[0] ?? 0;
  pixels[at + 1] = colour[1] ?? 0;
  pixels[at + 2] = colour[2] ?? 0;
  pixels[at + 3] = 255;
}

/** How many spots along a side are looked at for water before a picture is made. */
const WATER_LOOKS = 9;

/**
 * The level of the water in a square part of the place: the average over the spots that
 * have any, or null when none has. Waves make it uneven; that is averaged away.
 */
export function waterLevel(
  source: MapSource,
  centreX: number,
  centreZ: number,
  half: number,
): number | null {
  let sum = 0;
  let found = 0;
  for (let row = 0; row < WATER_LOOKS; row += 1) {
    for (let column = 0; column < WATER_LOOKS; column += 1) {
      const x = centreX - half + ((column + 0.5) / WATER_LOOKS) * 2 * half;
      const z = centreZ - half + ((row + 0.5) / WATER_LOOKS) * 2 * half;
      const water = source.waterAt(x, z);
      if (water !== null && water > source.topAt(x, z)) {
        sum += water;
        found += 1;
      }
    }
  }
  return found > 0 ? sum / found : null;
}

/** A finished picture of the land: square, north up, `cells` squares along a side. */
export interface MapImage {
  pixels: Uint8ClampedArray;
  cells: number;
  centreX: number;
  centreZ: number;
  /** From the middle of the picture to its edge, in metres. */
  half: number;
  /** Counts up with every picture that is finished. */
  version: number;
}

/**
 * Makes the picture of the land a few rows at a time, so that no picture of the flight
 * has to wait for it. The picture in use stays until the next one is finished.
 */
export class MapPainter {
  image: MapImage | null = null;
  private job: {
    centreX: number;
    centreZ: number;
    half: number;
    row: number;
    pixels: Uint8ClampedArray;
    /** The level of the water in this part of the place; null: none, or not looked for yet. */
    shore: number | null;
    looked: boolean;
    /** The tops of the row above, and of the row that is being made. */
    above: Float32Array;
    here: Float32Array;
  } | null = null;
  private versions = 0;

  constructor(readonly cells: number = MAP_CHOSEN.cells) {}

  get busy(): boolean {
    return this.job !== null;
  }

  /** True when the picture in use no longer fits what the map is to show. */
  wants(view: MapView): boolean {
    const target = this.job ?? this.image;
    if (!target) {
      return true;
    }
    return (
      target.half !== view.halfSpan * MAP_CHOSEN.cover ||
      Math.max(Math.abs(target.centreX - view.centreX), Math.abs(target.centreZ - view.centreZ)) >
        MAP_CHOSEN.redrawAt * view.halfSpan
    );
  }

  /** Begins a new picture round the middle of `view`; one that is half made is dropped. */
  begin(view: MapView): void {
    this.job = {
      centreX: view.centreX,
      centreZ: view.centreZ,
      half: view.halfSpan * MAP_CHOSEN.cover,
      row: 0,
      shore: null,
      looked: false,
      pixels: new Uint8ClampedArray(this.cells * this.cells * 4),
      above: new Float32Array(this.cells).fill(NaN),
      here: new Float32Array(this.cells),
    };
  }

  /** Forgets everything: the place has changed. */
  clear(): void {
    this.image = null;
    this.job = null;
  }

  /** What one square of the picture costs to work out, in milliseconds, as last measured. */
  cellMs = 0;

  /**
   * Works on the picture that is being made for about `budgetMs` milliseconds: as many
   * rows as fit, one at least.
   * @param clock the time in milliseconds, for measuring
   * @returns true when that finished it
   */
  workWithin(source: MapSource, budgetMs: number, clock: () => number): boolean {
    if (!this.job) {
      return false;
    }
    const began = clock();
    let rows = 0;
    let finished: boolean;
    do {
      finished = this.work(source, 1);
      rows += 1;
    } while (!finished && this.job && clock() - began < budgetMs);
    this.cellMs = (clock() - began) / (rows * this.cells);
    return finished;
  }

  /**
   * Works out up to `rows` more rows of the picture that is being made.
   * @returns true when that finished it
   */
  work(source: MapSource, rows: number): boolean {
    const job = this.job;
    if (!job) {
      return false;
    }
    const { cells } = this;
    const cell = (job.half * 2) / cells;
    if (!job.looked) {
      job.shore = waterLevel(source, job.centreX, job.centreZ, job.half);
      job.looked = true;
    }
    const end = Math.min(cells, job.row + rows);
    for (; job.row < end; job.row += 1) {
      const z = job.centreZ - job.half + (job.row + 0.5) * cell;
      let west = NaN;
      for (let column = 0; column < cells; column += 1) {
        const x = job.centreX - job.half + (column + 0.5) * cell;
        const top = source.topAt(x, z);
        job.here[column] = top;
        paintCell(
          source,
          x,
          z,
          cell,
          top,
          west,
          job.above[column] ?? NaN,
          job.pixels,
          (job.row * cells + column) * 4,
          job.shore,
        );
        west = top;
      }
      const swap = job.above;
      job.above = job.here;
      job.here = swap;
    }
    if (job.row < cells) {
      return false;
    }
    this.versions += 1;
    this.image = {
      pixels: job.pixels,
      cells,
      centreX: job.centreX,
      centreZ: job.centreZ,
      half: job.half,
      version: this.versions,
    };
    this.job = null;
    return true;
  }
}
