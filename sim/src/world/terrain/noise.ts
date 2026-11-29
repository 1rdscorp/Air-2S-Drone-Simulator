/**
 * Seeded noise: the raw material of every generated landscape. The same seed always gives
 * the same numbers, on every machine and in every thread.
 */

/** A small random number generator (mulberry32). Returns numbers from 0 up to, not including, 1. */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth noise over the plane: about -1 to 1, and 0 on average. */
export type Noise2D = (x: number, y: number) => number;

const TABLE = 256;
const MASK = TABLE - 1;
/** Number of directions a gradient can point in; evenly spread, so no direction is favoured. */
const DIRECTIONS = 16;

/**
 * Gradient noise (Perlin's, with his smoother fade curve). It has no creases: the value
 * and its slope change smoothly everywhere, which is what a walkable surface needs.
 */
export function createNoise(seed: number): Noise2D {
  const random = createRandom(seed);
  // A shuffled list of 0..255, written twice so that looking up never runs off the end.
  const order = new Uint8Array(TABLE * 2);
  for (let i = 0; i < TABLE; i++) {
    order[i] = i;
  }
  for (let i = TABLE - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const kept = order[i] ?? 0;
    order[i] = order[j] ?? 0;
    order[j] = kept;
  }
  for (let i = 0; i < TABLE; i++) {
    order[i + TABLE] = order[i] ?? 0;
  }
  const gradientX = new Float64Array(DIRECTIONS);
  const gradientY = new Float64Array(DIRECTIONS);
  for (let i = 0; i < DIRECTIONS; i++) {
    const angle = (i / DIRECTIONS) * Math.PI * 2;
    gradientX[i] = Math.cos(angle);
    gradientY[i] = Math.sin(angle);
  }

  const corner = (cellX: number, cellY: number, dx: number, dy: number): number => {
    const index = (order[(order[cellX & MASK] ?? 0) + (cellY & MASK)] ?? 0) % DIRECTIONS;
    return (gradientX[index] ?? 0) * dx + (gradientY[index] ?? 0) * dy;
  };
  const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

  return (x, y) => {
    const cellX = Math.floor(x);
    const cellY = Math.floor(y);
    const dx = x - cellX;
    const dy = y - cellY;
    const u = fade(dx);
    const v = fade(dy);
    const a = corner(cellX, cellY, dx, dy);
    const b = corner(cellX + 1, cellY, dx - 1, dy);
    const c = corner(cellX, cellY + 1, dx, dy - 1);
    const d = corner(cellX + 1, cellY + 1, dx - 1, dy - 1);
    const top = a + (b - a) * u;
    const bottom = c + (d - c) * u;
    // Unscaled, this noise stays within ±√½; stretch it to about ±1.
    return (top + (bottom - top) * v) * Math.SQRT2;
  };
}

/** How several layers of noise are stacked into a landscape. */
export interface FractalOptions {
  /** Number of layers. Each one is finer than the one before. */
  octaves: number;
  /** How much weaker each finer layer is, 0 to 1. Lower is smoother. */
  gain: number;
  /** How much finer each layer is. 2 means half the size. */
  lacunarity: number;
  /** 0 gives rounded hills, 1 gives sharp ridges with rounded valleys. */
  ridge: number;
}

/** Each layer is read from a different part of the noise, so they do not line up. */
const LAYER_SHIFT_X = 37.17;
const LAYER_SHIFT_Y = 91.73;

/** Layers of noise added up: broad shapes with finer and finer detail on top. About -1 to 1. */
export function fractal(noise: Noise2D, x: number, y: number, options: FractalOptions): number {
  let sum = 0;
  let total = 0;
  let strength = 1;
  let scale = 1;
  for (let layer = 0; layer < options.octaves; layer++) {
    const value = noise(x * scale + layer * LAYER_SHIFT_X, y * scale + layer * LAYER_SHIFT_Y);
    const ridged = 1 - 2 * Math.abs(value);
    sum += strength * (value + (ridged - value) * options.ridge);
    total += strength;
    strength *= options.gain;
    scale *= options.lacunarity;
  }
  return total > 0 ? sum / total : 0;
}
