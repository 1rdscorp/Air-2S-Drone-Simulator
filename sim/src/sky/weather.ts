import type { Wind } from './wind';

/**
 * The weather, as plain numbers: how hard the wind blows, how far one can see, how much
 * cloud there is and what it does to the light. `skyModel.ts` makes the light of a moment
 * from the time of day, the place and one of these; the wind goes to the flight.
 *
 * Clear is the day every place describes for itself: no wind, no cloud, nothing changed.
 * Tune a kind of weather here.
 */

export const WEATHER_IDS = ['clear', 'hazy', 'overcast', 'windy', 'fog'] as const;
export type WeatherId = (typeof WEATHER_IDS)[number];

export interface Weather {
  id: WeatherId;
  /** Name shown to the pilot. */
  name: string;
  /** One line about it. */
  summary: string;
  /** The wind 10 m above the ground: speed in m/s, the bearing it comes from in degrees, and how gusty it is (0 to 1). */
  wind: { speed: number; fromDeg: number; gusts: number };
  /**
   * How far one can see: the share of the place's clear day that is left, and the most it
   * may be in metres whatever the place.
   */
  visibility: number;
  visibilityMost: number;
  /** Where the haze begins, as a share of where it begins on the place's clear day. */
  hazeNear: number;
  /** The share of the sunlight, and of the moonlight, that reaches the ground directly. */
  sun: number;
  /** Light from the whole sky, against the place's clear day: cloud and haze scatter the sunlight about. */
  skyLight: number;
  /** How much of the sun's and the moon's disc shows through, and of the glow round the sun. */
  disc: number;
  glow: number;
  /** How well the stars show where no cloud is in the way. */
  stars: number;
  /**
   * The veil over the sky: how far the sky at the horizon has lost its own colour to the
   * pale colour of haze, how far the sky straight up has, and how bright that veil is.
   */
  veil: number;
  veilUp: number;
  veilBright: number;
  /** The cloud layer: the share of the sky it covers, and how heavy it is (0 thin and white, 1 thick and grey). */
  cloud: { cover: number; heavy: number };
}

export const WEATHERS: Record<WeatherId, Weather> = {
  clear: {
    id: 'clear',
    name: 'Clear',
    summary: 'No wind, no cloud',
    wind: { speed: 0, fromDeg: 250, gusts: 0 },
    visibility: 1,
    visibilityMost: Number.POSITIVE_INFINITY,
    hazeNear: 1,
    sun: 1,
    skyLight: 1,
    disc: 1,
    glow: 1,
    stars: 1,
    veil: 0,
    veilUp: 0,
    veilBright: 1,
    cloud: { cover: 0, heavy: 0 },
  },
  hazy: {
    id: 'hazy',
    name: 'Hazy',
    summary: 'A light breeze, pale sky, the distance lost in haze',
    wind: { speed: 2, fromDeg: 250, gusts: 0.15 },
    visibility: 0.4,
    visibilityMost: 3500,
    hazeNear: 0.12,
    sun: 0.7,
    skyLight: 1.25,
    disc: 0.5,
    glow: 0.9,
    stars: 0.4,
    veil: 0.75,
    veilUp: 0.4,
    veilBright: 0.82,
    cloud: { cover: 0.3, heavy: 0 },
  },
  overcast: {
    id: 'overcast',
    name: 'Overcast',
    summary: 'A moderate wind under a grey sky, no shadows',
    wind: { speed: 4, fromDeg: 250, gusts: 0.2 },
    visibility: 0.8,
    visibilityMost: 9000,
    hazeNear: 0.7,
    sun: 0,
    skyLight: 1.7,
    disc: 0,
    glow: 0.04,
    stars: 0,
    veil: 1,
    veilUp: 1,
    veilBright: 0.5,
    cloud: { cover: 1, heavy: 1 },
  },
  windy: {
    id: 'windy',
    name: 'Windy',
    summary: 'A strong, gusty wind, clear air, broken cloud moving fast',
    wind: { speed: 7, fromDeg: 250, gusts: 0.3 },
    visibility: 1,
    visibilityMost: Number.POSITIVE_INFINITY,
    hazeNear: 1,
    sun: 0.95,
    skyLight: 1.05,
    disc: 1,
    glow: 1,
    stars: 1,
    veil: 0,
    veilUp: 0,
    veilBright: 1,
    cloud: { cover: 0.5, heavy: 0.3 },
  },
  fog: {
    id: 'fog',
    name: 'Fog',
    summary: 'Hardly any wind, and nothing to be seen beyond 300 m',
    wind: { speed: 1, fromDeg: 250, gusts: 0.1 },
    visibility: 1,
    visibilityMost: 300,
    hazeNear: 0.01,
    sun: 0,
    skyLight: 1.75,
    disc: 0.03,
    glow: 0.2,
    stars: 0,
    veil: 1,
    veilUp: 1,
    veilBright: 0.7,
    cloud: { cover: 0, heavy: 0 },
  },
};

/** Wind asked for by hand: whatever is left out is the weather's own. */
export interface WindOverride {
  /** Speed 10 m above the ground, in m/s. */
  speed?: number;
  /** The bearing it comes from, in degrees. */
  fromDeg?: number;
  /** How gusty it is, 0 to 1. */
  gusts?: number;
}

/** The strongest wind that can be asked for, in m/s. */
export const MAX_WIND_SPEED = 40;

/** The wind of a weather, with what was asked for by hand put in its place. */
export function weatherWind(weather: Weather, override: WindOverride = {}, seed = 1): Wind {
  const speed = Math.min(Math.max(override.speed ?? weather.wind.speed, 0), MAX_WIND_SPEED);
  const fromDeg = override.fromDeg ?? weather.wind.fromDeg;
  return {
    speed,
    from: (((fromDeg % 360) + 360) % 360) * (Math.PI / 180),
    gusts: Math.min(Math.max(override.gusts ?? weather.wind.gusts, 0), 1),
    seed,
  };
}

/**
 * The clouds are a pattern that repeats after this many of its own squares, so that their
 * drift can be started again from 0 without a jump.
 */
export const CLOUD_PERIOD = 64;
/** Squares of the pattern across the height of the cloud layer above the viewer. */
export const CLOUD_SCALE = 1.4;
/** How high the cloud layer is taken to be, in metres: this sets how fast it seems to move. */
const CLOUD_HEIGHT_M = 1500;
/** Up there the wind is this many times the wind near the ground, plus a little in any weather. */
const CLOUD_WIND_FACTOR = 2;
const CLOUD_WIND_LEAST = 5;

/**
 * How far the clouds have moved at a moment, in squares of their pattern, east and south.
 * It grows with simulated time and starts again at a whole period of the pattern.
 */
export function cloudDrift(wind: Readonly<Wind>, time: number): { x: number; z: number } {
  const speed = wind.speed * CLOUD_WIND_FACTOR + CLOUD_WIND_LEAST;
  const along = (speed / CLOUD_HEIGHT_M) * CLOUD_SCALE * time;
  const wrap = (value: number): number => {
    const wrapped = value - Math.floor(value / CLOUD_PERIOD) * CLOUD_PERIOD;
    // The smallest step below 0 would come out as a whole period, which is the same as 0.
    return wrapped < CLOUD_PERIOD ? wrapped : 0;
  };
  return {
    x: wrap(-Math.sin(wind.from) * along),
    z: wrap(Math.cos(wind.from) * along),
  };
}
