/**
 * The wind, as plain numbers: a steady part, gusts that come and go, and more of both the
 * higher one is. It depends on the height and on simulated time only, so a flight in wind
 * is the same every time it is repeated.
 *
 * Axes as everywhere: x is east, z is south (north is -z). A wind "from" a bearing moves
 * the air the other way: a north wind (from 0°) blows towards the south, +z.
 */

/** A wind, as the weather gives it. */
export interface Wind {
  /** Mean speed 10 m above the ground, in m/s. 0 is still air. */
  speed: number;
  /** Compass bearing the wind comes from, in radians: 0 north, growing clockwise. */
  from: number;
  /** How gusty it is: gusts raise and lower the speed by up to this share, 0 to 1. */
  gusts: number;
  /** Which gusts: another number gives the same kind of wind with other gusts. */
  seed: number;
}

/** Still air. */
export const CALM: Readonly<Wind> = { speed: 0, from: 0, gusts: 0, seed: 0 };

/**
 * How the wind grows with height. Near the ground the land slows it; the usual rule of
 * thumb is a power of the height, here with the exponent of open country.
 */
export const WIND_PROFILE = {
  /** The height at which a wind's `speed` is measured, in metres. */
  referenceHeight: 10,
  exponent: 0.16,
  /** Below this height the wind is that of this height: it does not die away to nothing. */
  lowestHeight: 2,
  /** Above this height it grows no more. */
  highestHeight: 600,
} as const;

/** Gusts: slow swells and quicker puffs laid over each other. Periods in seconds, shares add up to 1. */
const GUST_WAVES = [
  { period: 23, share: 0.38 },
  { period: 11.3, share: 0.28 },
  { period: 5.9, share: 0.2 },
  { period: 3.1, share: 0.14 },
] as const;

/** The wind also swings from side to side: by up to this many radians for a `gusts` of 1. */
const SWING_RAD = (28 * Math.PI) / 180;
const SWING_WAVES = [
  { period: 31, share: 0.6 },
  { period: 13.7, share: 0.4 },
] as const;

/** A number from 0 to 1 that depends only on the two numbers given. */
function hash(seed: number, index: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(index + 1, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 0x100000000;
}

function waves(
  list: readonly { period: number; share: number }[],
  seed: number,
  offset: number,
  time: number,
): number {
  let sum = 0;
  list.forEach((wave, index) => {
    const phase = 2 * Math.PI * hash(seed, offset + index);
    sum += wave.share * Math.sin((2 * Math.PI * time) / wave.period + phase);
  });
  return sum;
}

/** The share of a wind's speed that blows at a height above the ground: 1 at 10 m, more higher up. */
export function windShareAt(height: number): number {
  const { referenceHeight, exponent, lowestHeight, highestHeight } = WIND_PROFILE;
  const h = Math.min(Math.max(height, lowestHeight), highestHeight);
  return (h / referenceHeight) ** exponent;
}

/** What the gusts make of the speed at a moment: a factor round 1, from `1 - gusts` to `1 + gusts`. */
export function gustFactor(wind: Readonly<Wind>, time: number): number {
  if (wind.gusts === 0) {
    return 1;
  }
  return 1 + wind.gusts * waves(GUST_WAVES, wind.seed, 0, time);
}

/** The bearing the wind comes from at a moment, in radians: it swings about `from` with the gusts. */
export function windFromAt(wind: Readonly<Wind>, time: number): number {
  if (wind.gusts === 0) {
    return wind.from;
  }
  return wind.from + wind.gusts * SWING_RAD * waves(SWING_WAVES, wind.seed, 16, time);
}

/** The speed of the wind at a height and a moment, in m/s. */
export function windSpeedAt(wind: Readonly<Wind>, height: number, time: number): number {
  return wind.speed * windShareAt(height) * gustFactor(wind, time);
}

/**
 * How the air moves at a height above the ground and at a moment: its velocity in m/s.
 * @param out written to and returned, so that nothing is made anew for every step
 */
export function windAt(
  wind: Readonly<Wind>,
  height: number,
  time: number,
  out: { x: number; z: number } = { x: 0, z: 0 },
): { x: number; z: number } {
  if (wind.speed === 0) {
    out.x = 0;
    out.z = 0;
    return out;
  }
  const speed = windSpeedAt(wind, height, time);
  const from = windFromAt(wind, time);
  out.x = -Math.sin(from) * speed;
  out.z = Math.cos(from) * speed;
  return out;
}

/** The compass bearing a movement of the air comes from, in degrees, 0 (north) up to 360. */
export function bearingFromDeg(air: { x: number; z: number }): number {
  const degrees = (Math.atan2(-air.x, air.z) * 180) / Math.PI;
  return ((degrees % 360) + 360) % 360;
}
