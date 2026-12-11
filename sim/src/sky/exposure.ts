/**
 * Automatic exposure, as plain numbers. Now and then a small copy of the picture is drawn
 * and measured (`meterPixels`). While its brightness is within a wide band the picture is
 * left as the time of day makes it; a picture that is much darker (a moonless night over
 * the sea) is made brighter, one that is much brighter (white sand or a wall filling the
 * view) darker, within limits, and never in one jump while flying.
 *
 * The measuring picture is always drawn at the exposure of the time of day, never at the
 * corrected one. So the correction depends on what is in view only, not on what it was
 * before: the same view always ends at the same exposure.
 */

/** The size of the measuring picture in pixels. */
export const METER_PX = { width: 64, height: 36 } as const;

export const AUTO_EXPOSURE = {
  /** A picture whose mean brightness (0 black, 1 white) is below this is made brighter. */
  darkBelow: 0.13,
  /** One above this is made darker. */
  brightAbove: 0.78,
  /** The picture is never made more than this many times brighter, or darker than the second number. */
  most: 1.5,
  least: 0.6,
  /** The correction moves in steps of this share of a doubling, so that a tiny change in view changes nothing. */
  stepStops: 0.125,
  /** While flying, the exposure follows with this many seconds of delay. */
  seconds: 0.9,
  /** While flying, the picture is measured every so many pictures. */
  everyFrames: 10,
} as const;

/**
 * The mean brightness of a picture as the screen shows it, 0 (black) to 1 (white).
 * `rgba` is four bytes for every pixel, as the graphics card hands them over.
 */
export function meterPixels(rgba: Uint8Array | Uint8ClampedArray): number {
  const pixels = Math.floor(rgba.length / 4);
  if (pixels === 0) {
    return 0;
  }
  let sum = 0;
  for (let i = 0; i < pixels * 4; i += 4) {
    sum += 0.2126 * (rgba[i] ?? 0) + 0.7152 * (rgba[i + 1] ?? 0) + 0.0722 * (rgba[i + 2] ?? 0);
  }
  return sum / (pixels * 255);
}

/**
 * How many times brighter (above 1) or darker (below 1) the picture is to be made, from
 * the brightness that was measured at the exposure of the time of day.
 */
export function exposureCorrection(metered: number): number {
  const { darkBelow, brightAbove, most, least, stepStops } = AUTO_EXPOSURE;
  let wanted = 1;
  if (metered < darkBelow) {
    // The screen's brightness grows more slowly than the exposure: go a little further.
    wanted = Math.min(most, (darkBelow / Math.max(metered, 0.01)) ** 1.25);
  } else if (metered > brightAbove) {
    wanted = Math.max(least, (brightAbove / metered) ** 2.5);
  }
  // Whole steps, and none beyond the limits.
  const steps = Math.min(
    Math.floor(Math.log2(most) / stepStops),
    Math.max(Math.ceil(Math.log2(least) / stepStops), Math.round(Math.log2(wanted) / stepStops)),
  );
  return 2 ** (steps * stepStops);
}

/** The correction a moment later: it follows `target` smoothly. `seconds` is real time. */
export function easeCorrection(current: number, target: number, seconds: number): number {
  if (seconds <= 0) {
    return current;
  }
  const share = 1 - Math.exp(-seconds / AUTO_EXPOSURE.seconds);
  const next = current + (target - current) * share;
  // Close enough: arrive, so that a still view comes to rest exactly.
  return Math.abs(next - target) < 0.002 ? target : next;
}
