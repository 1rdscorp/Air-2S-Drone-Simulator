import { createRandom } from '../terrain/noise';

/**
 * Waves as plain numbers.
 *
 * The surface of the water is its level plus a handful of sine waves that run across it.
 * The same sum is worked out in two places: here, for the aircraft, and on the graphics
 * card, for the picture (`waveShader.ts`). Both use the numbers of `wavePhases`, so what
 * the aircraft touches is what is drawn.
 */

/** Pull of the earth, for how fast a wave of a given length runs. */
const GRAVITY = 9.81;
const TWO_PI = Math.PI * 2;

/** The most waves that move the surface, and the most ripples that only catch the light. */
export const MAX_SHAPE_WAVES = 6;
export const MAX_RIPPLES = 6;

/** One sine wave running across the water. */
export interface Wave {
  /** Radians per metre along x (east) and z (south): the direction it runs in, times 2π / length. */
  kx: number;
  kz: number;
  /** From crest to crest, in metres. */
  length: number;
  /** How far it lifts the surface above the level, in metres. */
  amplitude: number;
  /** Radians per second. */
  speed: number;
  /** Where in its swing it is at time 0, in radians. */
  phase: number;
}

/**
 * The waves of a stretch of water.
 *   shape    move the surface up and down: the aircraft meets them and they are drawn
 *   ripples  too small to matter to the aircraft: they only tilt the light on the surface
 */
export interface WaveSet {
  shape: readonly Wave[];
  ripples: readonly Wave[];
}

/** What a stretch of water is asked to look like. */
export interface WaveRules {
  /** The direction the waves run towards, in degrees: 0 is north, 90 east. */
  headingDeg: number;
  /** How far single waves stray from that direction, in degrees to either side. */
  spreadDeg: number;
  /** The highest the surface ever rises above its level, in metres. */
  height: number;
  /** Length of the longest and the shortest wave that moves the surface, in metres. */
  longest: number;
  shortest: number;
  /** How many waves move the surface, 1 to `MAX_SHAPE_WAVES`. */
  count: number;
  /** How rough the fine ripples make the surface: their steepness, about 0 (glassy) to 0.2. */
  ripple: number;
  /** Length of the longest and the shortest ripple, in metres. */
  rippleLongest: number;
  rippleShortest: number;
}

function makeWave(length: number, amplitude: number, headingDeg: number, phase: number): Wave {
  const k = TWO_PI / length;
  const heading = (headingDeg * Math.PI) / 180;
  return {
    // Heading 0 is north, which is -z; 90 is east, +x.
    kx: Math.sin(heading) * k,
    kz: -Math.cos(heading) * k,
    length,
    amplitude,
    // Waves on deep water: the longer, the faster.
    speed: Math.sqrt(GRAVITY * k),
    phase,
  };
}

/** Lengths spread evenly by ratio from `longest` to `shortest`, each nudged a little. */
function lengths(longest: number, shortest: number, count: number, random: () => number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const share = count === 1 ? 0 : i / (count - 1);
    const nudge = 0.92 + random() * 0.16;
    out.push(longest * Math.pow(shortest / longest, share) * nudge);
  }
  return out;
}

/**
 * Makes the waves of a stretch of water from a seed: the same seed, the same waves.
 * Every wave is as steep as the others, so the long ones are the high ones.
 */
export function makeWaves(seed: number, rules: WaveRules): WaveSet {
  const random = createRandom(seed ^ 0x3c6ef372);
  const stray = (): number => (random() * 2 - 1) * rules.spreadDeg;

  const count = Math.max(1, Math.min(MAX_SHAPE_WAVES, Math.round(rules.count)));
  const shapeLengths = lengths(rules.longest, rules.shortest, count, random);
  const total = shapeLengths.reduce((sum, length) => sum + length, 0);
  const shape = shapeLengths.map((length) =>
    makeWave(
      length,
      (rules.height * length) / total,
      rules.headingDeg + stray(),
      random() * TWO_PI,
    ),
  );

  const ripples: Wave[] = [];
  if (rules.ripple > 0) {
    const rippleLengths = lengths(rules.rippleLongest, rules.rippleShortest, MAX_RIPPLES, random);
    for (const length of rippleLengths) {
      // Steepness is amplitude times 2π / length; shared out so that all together give `ripple`.
      const amplitude = (rules.ripple / Math.sqrt(MAX_RIPPLES)) * (length / TWO_PI);
      // Ripples run every which way round the wind, far more than the waves do.
      ripples.push(
        makeWave(length, amplitude, rules.headingDeg + stray() * 2.4, random() * TWO_PI),
      );
    }
  }
  return { shape, ripples };
}

/** Where a wave is in its swing at a moment, between 0 and 2π. */
export function phaseAt(wave: Wave, time: number): number {
  const phase = (wave.phase - wave.speed * time) % TWO_PI;
  return phase < 0 ? phase + TWO_PI : phase;
}

/**
 * How far the waves lift the surface above its level at a spot and a moment, in metres.
 * Only the waves that move the surface count; ripples do not.
 */
export function waveHeight(waves: readonly Wave[], x: number, z: number, time: number): number {
  let height = 0;
  for (const wave of waves) {
    height += wave.amplitude * Math.sin(wave.kx * x + wave.kz * z + phaseAt(wave, time));
  }
  return height;
}

/**
 * How steeply the surface rises at a spot and a moment: metres of height per metre towards
 * the east (`x`) and towards the south (`z`). Something that floats leans by it.
 */
export function waveSlope(
  waves: readonly Wave[],
  x: number,
  z: number,
  time: number,
): { x: number; z: number } {
  let slopeX = 0;
  let slopeZ = 0;
  for (const wave of waves) {
    const swing = wave.amplitude * Math.cos(wave.kx * x + wave.kz * z + phaseAt(wave, time));
    slopeX += swing * wave.kx;
    slopeZ += swing * wave.kz;
  }
  return { x: slopeX, z: slopeZ };
}

/** The highest the waves can lift the surface: all crests at one spot. */
export function crestHeight(waves: readonly Wave[]): number {
  return waves.reduce((sum, wave) => sum + wave.amplitude, 0);
}
