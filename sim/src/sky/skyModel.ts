import type { Vec3 } from '../world/collision';
import type { LightingProfile } from '../world/environment';
import { type SkyPosition, skyDirection } from './sunPosition';
import { type Weather, WEATHERS } from './weather';

/**
 * The light of a moment, as plain numbers: from how high the sun stands, and from what a
 * clear day looks like in the place (its `LightingProfile`), this works out the colour of
 * the sky, the sunlight, the light from the sky and how bright the picture is made.
 *
 * With the sun well up, the result is the place's own clear day. As the sun goes down the
 * sunlight weakens and reddens, the sky goes through sunset and dusk into night, and the
 * picture is made brighter so that something can still be seen. Tune a time of day here.
 *
 * The weather comes last: haze and cloud take sunlight away and give it back as light
 * from the whole sky, veil the sky's colour and shorten the view (`weather.ts`). In clear
 * weather nothing is changed.
 *
 * Colours are [red, green, blue] in the renderer's linear working space, where 1 is a
 * fully lit white surface before the picture is made brighter or darker.
 */

export type Rgb = readonly [number, number, number];

/** Everything the scene needs to know about the light of a moment. */
export interface SceneLight {
  /** Unit vector towards the sun. It points below the ground at night. */
  sunDirection: Vec3;
  /** Height of the sun above the horizon, in degrees. */
  sunElevationDeg: number;
  /** Colour and strength of the sunlight; the strength is 0 once the sun is down. */
  sunColor: Rgb;
  sunStrength: number;
  /** The sky at the horizon, which is also what the haze fades into, and straight up. */
  horizon: Rgb;
  zenith: Rgb;
  /** The glow of the sky round the sun, strongest at sunrise and sunset. */
  glow: Rgb;
  /** The sun's own disc. */
  disc: Rgb;
  /** Light from the sky above and bounced light from the ground below, and their strength. */
  skyLightColor: Rgb;
  groundLightColor: Rgb;
  skyLightStrength: number;
  /** Distance at which the haze starts and where it hides everything, in metres. */
  hazeStart: number;
  hazeEnd: number;
  /**
   * How far the haze over the land has the colour of the sky as it is shown in the
   * picture, 0 to 1: all the way in fog and under an overcast sky, where land and sky
   * must melt into each other; not at all on a clear day. See `toneMap.ts`.
   */
  hazeAsSky: number;
  /** How bright the picture is made: 1 by day, more in the dark. */
  exposure: number;
  /**
   * The light that casts the shadows: the sun, or the moon once the sun is down. Its
   * strength is 0 when neither shines; `lightFrom` says which it is.
   */
  lightDirection: Vec3;
  lightColor: Rgb;
  lightStrength: number;
  lightFrom: 'sun' | 'moon' | 'none';
  /** Unit vector towards the moon, how much of its disc is lit (0 to 1), and how bright that is. */
  moonDirection: Vec3;
  moonLit: number;
  moonDisc: Rgb;
  /** How well the stars show, 0 to 1, and how the sky has turned: about `pole`, by `starsTurn` radians. */
  stars: number;
  starsTurn: number;
  pole: Vec3;
  /** How far lamps are switched on, 0 to 1: street lights, windows, the lighthouse. */
  lamps: number;
  /**
   * The cloud layer: the share of the sky it covers (0 for none), and the colours of its
   * bright and its dark parts.
   */
  cloudCover: number;
  cloudLit: Rgb;
  cloudShade: Rgb;
}

/** What the night needs to know besides the sun. All of it may be left out. */
export interface NightSky {
  /** Where the moon stands, and how far it is through its month (0 new, 0.5 full). */
  moon?: { position: SkyPosition; phase: number };
  /** How far the sky has turned about the pole, in radians, and where the pole is. */
  starsTurn?: number;
  pole?: Vec3;
}

type Curve<T> = readonly (readonly [number, T])[];

/** Sunlight left after its way through the air, by the sun's height in degrees. */
const SUN_SHARE: Curve<number> = [
  [-0.8, 0],
  [0, 0.07],
  [2, 0.28],
  [6, 0.6],
  [12, 0.84],
  [25, 1],
];

/** What the air does to the colour of the sunlight. */
const SUN_TINT: Curve<Rgb> = [
  [0, [1, 0.36, 0.14]],
  [2, [1, 0.5, 0.24]],
  [6, [1, 0.68, 0.42]],
  [12, [1, 0.84, 0.66]],
  [25, [1, 1, 1]],
];

/** From this height of the sun up to the second one, the place's own clear day takes over. */
const DAY_FROM_DEG = 5;
const DAY_FULL_DEG = 20;

/** The sky at the horizon while the sun is low or down. */
const HORIZON: Curve<Rgb> = [
  [-18, [0.01, 0.014, 0.028]],
  [-12, [0.016, 0.024, 0.055]],
  [-6, [0.07, 0.1, 0.22]],
  [-3, [0.24, 0.22, 0.3]],
  [0, [0.6, 0.36, 0.2]],
  [3, [0.64, 0.42, 0.25]],
  [8, [0.7, 0.5, 0.28]],
];

/** The sky straight up while the sun is low or down. */
const ZENITH: Curve<Rgb> = [
  [-18, [0.003, 0.005, 0.012]],
  [-12, [0.006, 0.01, 0.028]],
  [-6, [0.022, 0.04, 0.11]],
  [-3, [0.05, 0.085, 0.2]],
  [0, [0.1, 0.17, 0.36]],
  [3, [0.13, 0.22, 0.44]],
  [8, [0.15, 0.27, 0.52]],
];

/** By day the sky straight up is the place's sky colour, deeper: this much of each part. */
const DAY_ZENITH_SHARE: Rgb = [0.5, 0.66, 0.92];

const GLOW_STRENGTH: Curve<number> = [
  [-10, 0],
  [-5, 0.32],
  [-1, 1],
  [1, 1],
  [6, 0.55],
  [15, 0.2],
  [30, 0.07],
];

const GLOW_COLOR: Curve<Rgb> = [
  [-6, [1, 0.38, 0.16]],
  [0, [1, 0.5, 0.2]],
  [8, [1, 0.72, 0.42]],
  [25, [1, 0.94, 0.84]],
];

/** How bright the sun's disc is, against a fully lit white surface. */
const DISC_BRIGHTNESS = 30;

/**
 * Light from the sky, as a share of the place's clear day. It falls off far less than the
 * real thing does: a camera would open up as the light goes, and this stands in for that.
 */
const SKY_LIGHT_SHARE: Curve<number> = [
  [-18, 0.17],
  [-12, 0.24],
  [-6, 0.44],
  [-3, 0.66],
  [0, 0.8],
  [6, 0.95],
  [12, 1],
];

/**
 * How bright the picture is made, by the sun's height. Automatic exposure corrects this
 * by what is in view (`exposure.ts`).
 */
const EXPOSURE: Curve<number> = [
  [-18, 1.6],
  [-12, 1.5],
  [-6, 1.35],
  [0, 1.25],
  [6, 1.2],
  [20, 1],
];

/** Moonlight at full moon, high in the sky, as a share of the place's sunlight. */
const MOON_SHARE = 0.1;
/** Moonlight is cool. */
const MOON_TINT: Rgb = [0.62, 0.76, 1];
/** Moonlight left by the moon's height in degrees. */
const MOON_HEIGHT_SHARE: Curve<number> = [
  [-0.8, 0],
  [0, 0.12],
  [4, 0.45],
  [12, 0.8],
  [30, 1],
];
/** The moon lights the land only once the sun is this far down, fully at the second height. */
const MOON_FROM_SUN_DEG = -4;
const MOON_FULL_SUN_DEG = -9;
/** How bright the lit part of the moon's disc is by night; by day it is pale. */
const MOON_DISC_BRIGHTNESS = 0.8;

/** The stars come out between these heights of the sun. */
const STARS_FROM_DEG = -5;
const STARS_FULL_DEG = -13;

/** Lamps are switched on between these heights of the sun. */
const LAMPS_FROM_DEG = 1.5;
const LAMPS_FULL_DEG = -4;

/**
 * Clouds and haze are lit by the sun and by the sky. These are the shares of each in the
 * bright parts of a cloud, in its dark parts and in the veil of haze; a cloud also takes
 * some of the glow round a low sun, and of the moonlight.
 */
const CLOUD_LIT = { sun: 0.95, sky: 0.55, glow: 0.45, moon: 0.5 };
const CLOUD_SHADE = { sun: 0.42, sky: 0.5, glow: 0.12, moon: 0.2 };
const VEIL = { sun: 0.62, sky: 0.75, glow: 0.2 };
/** The weather's extra light from the sky is there in full with the sun this high, and gone with it this low. */
const SCATTER_FROM_DEG = -6;
const SCATTER_FULL_DEG = 4;
/** A heavy cloud is as dark as this share of a thin one's dark parts, in its bright and its dark parts. */
const HEAVY_LIT = 0.9;
const HEAVY_SHADE = 0.55;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function scale(colour: Rgb, by: number): Rgb {
  return [colour[0] * by, colour[1] * by, colour[2] * by];
}

/** Several lights added up: each a colour and how much of it. */
function blend(...parts: readonly (readonly [Rgb, number])[]): Rgb {
  const sum: [number, number, number] = [0, 0, 0];
  for (const [colour, share] of parts) {
    sum[0] += colour[0] * share;
    sum[1] += colour[1] * share;
    sum[2] += colour[2] * share;
  }
  return sum;
}

function smoothstep(from: number, to: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/** The value of a curve at `x`: straight lines between its points, level beyond its ends. */
function at(curve: Curve<number>, x: number): number;
function at(curve: Curve<Rgb>, x: number): Rgb;
function at(curve: Curve<number> | Curve<Rgb>, x: number): number | Rgb {
  let before = curve[0];
  if (!before) {
    throw new Error('A curve needs a point');
  }
  for (const point of curve) {
    if (x < point[0]) {
      const t = point[0] === before[0] ? 0 : Math.max(0, (x - before[0]) / (point[0] - before[0]));
      const from = before[1];
      const to = point[1];
      return typeof from === 'number' ? lerp(from, to as number, t) : mix(from, to as Rgb, t);
    }
    before = point;
  }
  return before[1];
}

/** One part of a colour, 0 to 1 as it is written (sRGB), in the linear working space. */
function toLinear(part: number): number {
  return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
}

/** A colour written as a hex number, in the linear working space. */
export function hexToLinear(hex: number): Rgb {
  return [
    toLinear(((hex >> 16) & 255) / 255),
    toLinear(((hex >> 8) & 255) / 255),
    toLinear((hex & 255) / 255),
  ];
}

/**
 * The light of the moment the sun stands at `sun`, in a place with this clear day.
 * @param weather what the weather makes of it; clear if left out
 */
export function sceneLight(
  sun: SkyPosition,
  profile: LightingProfile,
  night: NightSky = {},
  weather: Readonly<Weather> = WEATHERS.clear,
): SceneLight {
  const degrees = (sun.elevation * 180) / Math.PI;
  const day = smoothstep(DAY_FROM_DEG, DAY_FULL_DEG, degrees);

  const placeSky: Rgb = [
    toLinear(profile.sky[0] / 255),
    toLinear(profile.sky[1] / 255),
    toLinear(profile.sky[2] / 255),
  ];
  const clearHorizon = mix(at(HORIZON, degrees), placeSky, day);
  const clearZenith = mix(
    at(ZENITH, degrees),
    [
      placeSky[0] * DAY_ZENITH_SHARE[0],
      placeSky[1] * DAY_ZENITH_SHARE[1],
      placeSky[2] * DAY_ZENITH_SHARE[2],
    ],
    day,
  );

  const tint = at(SUN_TINT, degrees);
  const placeSun = hexToLinear(profile.sunColor);
  const sunColor: Rgb = [placeSun[0] * tint[0], placeSun[1] * tint[1], placeSun[2] * tint[2]];

  const glowStrength = at(GLOW_STRENGTH, degrees);
  const glowColor = at(GLOW_COLOR, degrees);

  // Light from the sky has the sky's colour, a good deal paler; by day the place says which.
  const overhead = mix(clearZenith, clearHorizon, 0.5);
  const brightest = Math.max(overhead[0], overhead[1], overhead[2], 1e-6);
  const fromSky = mix(
    [overhead[0] / brightest, overhead[1] / brightest, overhead[2] / brightest],
    [1, 1, 1],
    0.35,
  );

  const sunDirection = skyDirection(sun);
  const sunShare = at(SUN_SHARE, degrees);
  const sunStrength = profile.sunStrength * sunShare * weather.sun;

  // The moon: a share of the sunlight, by how much of it is lit and how high it stands.
  const moon = night.moon;
  const moonDirection = moon ? skyDirection(moon.position) : { x: 0, y: -1, z: 0 };
  const moonLit = moon ? (1 - Math.cos(moon.phase * 2 * Math.PI)) / 2 : 0;
  const moonDegrees = moon ? (moon.position.elevation * 180) / Math.PI : -90;
  const sunGone = 1 - smoothstep(MOON_FULL_SUN_DEG, MOON_FROM_SUN_DEG, degrees);
  const moonHeightShare = at(MOON_HEIGHT_SHARE, moonDegrees);
  const moonShare = MOON_SHARE * moonLit * moonHeightShare * sunGone;
  const moonStrength =
    profile.sunStrength * MOON_SHARE * moonLit * moonHeightShare * sunGone * weather.sun;
  const moonBrightness = lerp(0.35, MOON_DISC_BRIGHTNESS, sunGone) * weather.disc;

  // What lights cloud and haze: the sun as it is before the weather takes of it, the sky
  // overhead, the glow round a low sun, and the moon.
  const sunLight = scale(sunColor, sunShare);
  const skyGlow = scale(glowColor, glowStrength);
  const moonLight = scale(MOON_TINT, moonShare);
  const cloudOf = (shares: { sun: number; sky: number; glow: number; moon: number }): Rgb =>
    blend(
      [sunLight, shares.sun],
      [overhead, shares.sky],
      [skyGlow, shares.glow],
      [moonLight, shares.moon],
    );
  const thinLit = cloudOf(CLOUD_LIT);
  const thinShade = cloudOf(CLOUD_SHADE);
  const heavy = weather.cloud.heavy;

  // The veil of haze over the sky, most of all low down. The haze over the land fades into it.
  const veil = scale(
    blend([sunLight, VEIL.sun], [overhead, VEIL.sky], [skyGlow, VEIL.glow]),
    weather.veilBright,
  );
  const horizon = mix(clearHorizon, veil, weather.veil);
  const zenith = mix(clearZenith, veil, weather.veilUp);

  // Cloud and haze scatter the sunlight about, so by day more light comes from the whole
  // sky. By night there is no sunlight to scatter: the land gets what a veiled sky still
  // gives, which is less than a clear night does, and never looks brighter than its sky.
  const sunlit = smoothstep(SCATTER_FROM_DEG, SCATTER_FULL_DEG, degrees);
  const byNight = lerp(1, VEIL.sky * weather.veilBright, weather.veilUp);
  const skyLightShare = lerp(byNight, weather.skyLight, sunlit);

  const lightFrom = sunStrength > 0 ? 'sun' : moonStrength > 0 ? 'moon' : 'none';

  return {
    sunDirection,
    sunElevationDeg: degrees,
    sunColor,
    sunStrength,
    horizon,
    zenith,
    glow: scale(skyGlow, weather.glow),
    disc: scale(sunColor, DISC_BRIGHTNESS * weather.disc),
    skyLightColor: mix(fromSky, hexToLinear(profile.skyLightColor), day),
    groundLightColor: hexToLinear(profile.groundLightColor),
    skyLightStrength: profile.skyLightStrength * at(SKY_LIGHT_SHARE, degrees) * skyLightShare,
    hazeStart: profile.hazeStart * weather.hazeNear,
    hazeEnd: Math.min(profile.hazeEnd * weather.visibility, weather.visibilityMost),
    hazeAsSky: weather.veil,
    exposure: at(EXPOSURE, degrees),
    lightDirection: lightFrom === 'moon' ? moonDirection : sunDirection,
    lightColor: lightFrom === 'moon' ? MOON_TINT : sunColor,
    lightStrength: lightFrom === 'moon' ? moonStrength : sunStrength,
    lightFrom,
    moonDirection,
    moonLit,
    moonDisc: [
      MOON_TINT[0] * moonBrightness,
      MOON_TINT[1] * moonBrightness,
      MOON_TINT[2] * moonBrightness,
    ],
    stars: (1 - smoothstep(STARS_FULL_DEG, STARS_FROM_DEG, degrees)) * weather.stars,
    starsTurn: night.starsTurn ?? 0,
    pole: night.pole ?? { x: 0, y: 1, z: 0 },
    lamps: 1 - smoothstep(LAMPS_FULL_DEG, LAMPS_FROM_DEG, degrees),
    cloudCover: weather.cloud.cover,
    cloudLit: mix(thinLit, scale(thinShade, HEAVY_LIT), heavy),
    cloudShade: mix(thinShade, scale(thinShade, HEAVY_SHADE), heavy),
  };
}
