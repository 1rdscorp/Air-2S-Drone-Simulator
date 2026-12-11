import type { LightingProfile } from '../world/environment';
import { type SceneLight, sceneLight } from './skyModel';
import { hourOfSunAt, moonPhase, moonPosition, sunPosition } from './sunPosition';
import type { Weather } from './weather';

/**
 * The time of day the place is seen at: an hour, a date and a latitude, and how fast the
 * hours pass. Plain numbers; `sunPosition.ts` turns them into where the sun stands.
 */

/** When nothing else is asked for: a summer morning at middle latitudes, the sun high in the south-east. */
export const DEFAULT_HOUR = 10;
/** 21 June. */
export const DEFAULT_DAY = 172;
export const DEFAULT_LATITUDE_DEG = 45;
/** Latitudes further from the equator than this are not offered: the sun may never rise or set there. */
export const MAX_LATITUDE_DEG = 60;

/** How many seconds of the day pass in one second of flight. 0: the time stands still. */
export const TIME_SPEEDS = [0, 1, 60, 600, 3600] as const;
/** The fastest the time of day may be asked to pass. */
export const MAX_TIME_SPEED = 7200;
export const TIME_SPEED_NAMES: Record<number, string> = {
  0: 'Stopped',
  1: 'Real time',
  60: '1 min a second',
  600: '10 min a second',
  3600: '1 hour a second',
};

export const TIME_PRESET_IDS = ['sunrise', 'noon', 'golden', 'sunset', 'blue', 'night'] as const;
export type TimePresetId = (typeof TIME_PRESET_IDS)[number];

interface TimePreset {
  name: string;
  /** The sun's height at that moment in degrees, on its way up or down; null for a fixed hour. */
  sun: { elevationDeg: number; half: 'morning' | 'evening' } | null;
  /** The hour when the sun never stands at that height on the day, and for fixed hours. */
  hour: number;
}

/**
 * The moments a pilot is likely to want. Most are named after what the sun does, so
 * their hour depends on the date and the latitude.
 */
export const TIME_PRESETS: Record<TimePresetId, TimePreset> = {
  sunrise: { name: 'Sunrise', sun: { elevationDeg: 1.5, half: 'morning' }, hour: 6 },
  noon: { name: 'Noon', sun: null, hour: 12 },
  golden: { name: 'Golden hour', sun: { elevationDeg: 9, half: 'evening' }, hour: 17 },
  sunset: { name: 'Sunset', sun: { elevationDeg: 1, half: 'evening' }, hour: 18 },
  blue: { name: 'Blue hour', sun: { elevationDeg: -5, half: 'evening' }, hour: 18.5 },
  night: { name: 'Night', sun: null, hour: 0 },
};

/** The hour of a preset on a day at a latitude, 0 to 24. */
export function presetHour(id: TimePresetId, day: number, latitudeDeg: number): number {
  const preset = TIME_PRESETS[id];
  const hour = preset.sun
    ? hourOfSunAt(preset.sun.elevationDeg, preset.sun.half, day, latitudeDeg)
    : null;
  return wrapHour(hour ?? preset.hour);
}

/** An hour brought into 0 to 24 (24 itself becomes 0). */
export function wrapHour(hour: number): number {
  const wrapped = hour % 24;
  return wrapped < 0 ? wrapped + 24 : wrapped;
}

/** An hour as the clock shows it, to the minute: 9.5 is "09:30". */
export function formatClock(hour: number): string {
  const minutes = Math.round(wrapHour(hour) * 60) % (24 * 60);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** The preset whose hour this is, to within two minutes, or null. */
export function presetAt(hour: number, day: number, latitudeDeg: number): TimePresetId | null {
  for (const id of TIME_PRESET_IDS) {
    const apart = Math.abs(wrapHour(hour - presetHour(id, day, latitudeDeg) + 12) - 12);
    if (apart < 2 / 60) {
      return id;
    }
  }
  return null;
}

/** The light of a moment in a place with this clear day, in this weather (clear if left out). */
export function lightAt(
  time: { hour: number; day: number; latitudeDeg: number },
  profile: LightingProfile,
  weather?: Readonly<Weather>,
): SceneLight {
  const latitude = (time.latitudeDeg * Math.PI) / 180;
  return sceneLight(
    sunPosition(time.hour, time.day, time.latitudeDeg),
    profile,
    {
      moon: {
        position: moonPosition(time.hour, time.day, time.latitudeDeg),
        phase: moonPhase(time.day + time.hour / 24),
      },
      // The stars are back in the same place a day later, less four minutes.
      starsTurn: 2 * Math.PI * (time.hour / 24 + time.day / 365.25),
      // The sky turns about a point in the north, as high as the latitude.
      pole: { x: 0, y: Math.sin(latitude), z: -Math.cos(latitude) },
    },
    weather,
  );
}

/** The light a place has when no time of day is asked for. */
export function defaultLight(profile: LightingProfile): SceneLight {
  return lightAt(
    { hour: DEFAULT_HOUR, day: DEFAULT_DAY, latitudeDeg: DEFAULT_LATITUDE_DEG },
    profile,
  );
}

export interface DayClockOptions {
  hour?: number;
  day?: number;
  latitudeDeg?: number;
  speed?: number;
}

/**
 * The clock of the place. It only moves when it is told that simulated time has passed
 * (`advance`), so the light of a flight is the same every time the flight is repeated.
 */
export class DayClock {
  /** Hour of the day, 0 to 24. */
  hour: number;
  /** Day of the year, 1 to 365. */
  day: number;
  latitudeDeg: number;
  /** Seconds of the day that pass in one second of flight. */
  speed: number;

  constructor(options: DayClockOptions = {}) {
    this.hour = wrapHour(options.hour ?? DEFAULT_HOUR);
    this.day = options.day ?? DEFAULT_DAY;
    this.latitudeDeg = options.latitudeDeg ?? DEFAULT_LATITUDE_DEG;
    this.speed = options.speed ?? 0;
  }

  /** Lets `seconds` of flight pass. The date moves on at midnight. */
  advance(seconds: number): void {
    if (this.speed === 0) {
      return;
    }
    const hour = this.hour + (seconds * this.speed) / 3600;
    const days = Math.floor(hour / 24);
    this.hour = hour - days * 24;
    this.day = ((((this.day - 1 + days) % 365) + 365) % 365) + 1;
  }

  setPreset(id: TimePresetId): void {
    this.hour = presetHour(id, this.day, this.latitudeDeg);
  }

  /** The preset the clock stands at, or null. */
  get preset(): TimePresetId | null {
    return presetAt(this.hour, this.day, this.latitudeDeg);
  }
}
