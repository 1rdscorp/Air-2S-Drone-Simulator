import type { Vec3 } from '../world/collision';

/**
 * Where the sun and the moon stand in the sky, as plain numbers, from the hour, the day
 * of the year and the latitude. Hours are local solar time: the sun is due south (north
 * of the tropics) and highest at 12:00 exactly. Angles are in radians.
 *
 * The formulas are the usual short ones (declination as a cosine over the year, the hour
 * angle from the clock). They are right to within a degree or two, which is plenty for
 * light and shadows; they are not an almanac.
 */

const DEG = Math.PI / 180;
/** Tilt of the earth's axis, in degrees. */
const AXIAL_TILT_DEG = 23.44;
const DAYS_IN_YEAR = 365;
/** From one new moon to the next, in days. */
const MOON_MONTH_DAYS = 29.53;
/** Day of the year of a new moon to count from (any one will do; this is 6 January 2000). */
const NEW_MOON_DAY = 6;

/** A direction in the sky. */
export interface SkyPosition {
  /** Height above the horizon, in radians; below it when negative. */
  elevation: number;
  /** Compass bearing in radians: 0 is north, a quarter turn is east. Always 0 to 2π. */
  azimuth: number;
}

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** How many days a month has, 1 for January. February has 28. */
export function daysInMonth(month: number): number {
  return MONTH_DAYS[month - 1] ?? 0;
}

/** Day of the year, 1 to 365, of a date. */
export function dayOfYear(month: number, day: number): number {
  let before = 0;
  for (let index = 0; index < month - 1; index++) {
    before += MONTH_DAYS[index] ?? 0;
  }
  return before + day;
}

/** The date of a day of the year. */
export function dateOfDay(dayOfTheYear: number): { month: number; day: number } {
  let left = dayOfTheYear;
  for (let month = 1; month <= 12; month++) {
    const days = daysInMonth(month);
    if (left <= days) {
      return { month, day: left };
    }
    left -= days;
  }
  return { month: 12, day: 31 };
}

/** How far north of the equator the sun stands on a day of the year, in radians. */
export function sunDeclination(day: number): number {
  return -AXIAL_TILT_DEG * DEG * Math.cos((2 * Math.PI * (day + 10)) / DAYS_IN_YEAR);
}

/** Where something with a given declination stands, `hourAngle` after it was highest. */
function positionOf(declination: number, hourAngle: number, latitude: number): SkyPosition {
  const sinLat = Math.sin(latitude);
  const cosLat = Math.cos(latitude);
  const sinDec = Math.sin(declination);
  const cosDec = Math.cos(declination);
  const sinElevation = sinLat * sinDec + cosLat * cosDec * Math.cos(hourAngle);
  const elevation = Math.asin(Math.min(1, Math.max(-1, sinElevation)));
  // East and north parts of the direction, on the ground.
  const east = -cosDec * Math.sin(hourAngle);
  const north = cosLat * sinDec - sinLat * cosDec * Math.cos(hourAngle);
  const azimuth = Math.atan2(east, north);
  return { elevation, azimuth: azimuth < 0 ? azimuth + 2 * Math.PI : azimuth };
}

/**
 * Where the sun stands.
 * @param hour local solar time, 0 to 24
 * @param day day of the year, 1 to 365
 * @param latitudeDeg degrees north of the equator
 */
export function sunPosition(hour: number, day: number, latitudeDeg: number): SkyPosition {
  return positionOf(sunDeclination(day), (hour - 12) * 15 * DEG, latitudeDeg * DEG);
}

/** How far the moon is through its month: 0 new, 0.5 full, back to new at 1. */
export function moonPhase(day: number): number {
  const phase = ((day - NEW_MOON_DAY) / MOON_MONTH_DAYS) % 1;
  return phase < 0 ? phase + 1 : phase;
}

/**
 * Where the moon stands. It trails the sun by its phase: a new moon stands with the sun,
 * a full moon opposite it, rising as the sun sets. Its path through the year is taken to
 * be the sun's (the real one swings up to five degrees to either side).
 */
export function moonPosition(hour: number, day: number, latitudeDeg: number): SkyPosition {
  const phase = moonPhase(day + hour / 24);
  // The sun will be where the moon is now this fraction of a year later.
  const declination = sunDeclination(day + phase * DAYS_IN_YEAR);
  const hourAngle = ((hour - 12) * 15 - phase * 360) * DEG;
  return positionOf(declination, hourAngle, latitudeDeg * DEG);
}

/** The unit vector from the ground towards a place in the sky. North is -Z, east +X, up +Y. */
export function skyDirection(position: SkyPosition): Vec3 {
  const level = Math.cos(position.elevation);
  return {
    x: level * Math.sin(position.azimuth),
    y: Math.sin(position.elevation),
    z: -level * Math.cos(position.azimuth),
  };
}

/**
 * The hour at which the sun stands at a height on its way up (`'morning'`) or down
 * (`'evening'`), or null when it never does on that day at that latitude.
 */
export function hourOfSunAt(
  elevationDeg: number,
  half: 'morning' | 'evening',
  day: number,
  latitudeDeg: number,
): number | null {
  const declination = sunDeclination(day);
  const latitude = latitudeDeg * DEG;
  const cosHourAngle =
    (Math.sin(elevationDeg * DEG) - Math.sin(latitude) * Math.sin(declination)) /
    (Math.cos(latitude) * Math.cos(declination));
  if (!(cosHourAngle >= -1 && cosHourAngle <= 1)) {
    return null;
  }
  const hours = Math.acos(cosHourAngle) / DEG / 15;
  return half === 'morning' ? 12 - hours : 12 + hours;
}
