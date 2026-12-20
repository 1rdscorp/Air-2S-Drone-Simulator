import {
  AIR_2S_SPECS,
  BATTERY_CHOSEN,
  CAMERA_CHOSEN,
  LIMITS_CHOSEN,
  RTH_CHOSEN,
  SIGNAL_CHOSEN,
} from '../drone/air2s.config';
import { type GridId, GRIDS } from '../camera/cameraFeatures';
import { CAMERA_MODES, type CameraMode } from '../camera/cameraRig';
import { AVOIDANCE_MODES, type AvoidanceMode } from '../drone/obstacleSensing';
import { FAILSAFE_ACTIONS, type FailsafeAction } from '../drone/signal';
import { DEFAULT_INPUT_SETTINGS } from '../input/inputManager';
import { STICK_MODES, type StickMode } from '../input/types';
import { dayOfYear, daysInMonth } from '../sky/sunPosition';
import { MAX_LATITUDE_DEG, MAX_TIME_SPEED } from '../sky/timeOfDay';
import { MAX_WIND_SPEED, WEATHER_IDS, type WeatherId } from '../sky/weather';
import { MAP_MODES, type MapMode } from '../map/mapModel';
import { MISSION_IDS, type MissionId } from '../missions/mission';
import { ENV_IDS, type EnvId } from '../world/environment';
import { MAX_TIME_SCALE, MIN_TIME_SCALE } from './gameLoop';

/** The graphics qualities; what each one sets is in `quality.ts`. */
export const QUALITY_IDS = ['low', 'medium', 'high', 'ultra'] as const;
export type QualityId = (typeof QUALITY_IDS)[number];

/**
 * Settings read from the page address, for example
 * `?env=city&time=21.5&weather=windy&seed=7&quality=low&debug=1&paused=1&speed=0.5&sound=0`.
 * They make any view repeatable, which screenshots and tests rely on.
 */
export interface SimParams {
  /** The place to fly in at the start; the test field when left out. */
  env: EnvId | null;
  /** A training mission to start with (`?mission=`); it is flown in its own place. */
  mission: MissionId | null;
  /** How the map is shown (`?map=small|large|off`), whatever was chosen with the Tab key. */
  map: MapMode | null;
  /**
   * The tutorial (`?tutorial=1|0`): begin with it, or without it; null: with it on the
   * first visit only.
   */
  tutorial: boolean | null;
  /** Time of day in hours, 0 to 24 (local solar time: the sun is highest at 12). Address name: `time`. */
  timeOfDay: number | null;
  /** Day of the year, 1 to 365. Address name: `date`, written as month-day, for example `12-21`. */
  dayOfYear: number | null;
  /** Latitude of the place in degrees north, -60 to 60. Address name: `lat`. */
  latitude: number | null;
  /** Seconds of the day that pass in one second of flight; 0 stands still. Address name: `timespeed`. */
  timeSpeed: number;
  /** Automatic exposure: the picture is made brighter or darker by what is in view. Address name: `autoexposure`. */
  autoExposure: boolean;
  /** The weather at the start; clear when left out. */
  weather: WeatherId | null;
  /** Wind speed 10 m above the ground in m/s, in place of the weather's own. Address name: `wind`. */
  windSpeed: number | null;
  /** The compass bearing the wind comes from, in degrees. Address name: `winddir`. */
  windFromDeg: number | null;
  /** How gusty the wind is, 0 (steady) to 1. Address name: `gusts`. */
  windGusts: number | null;
  /** Seed for everything generated. Not used yet. TODO(step-11) */
  seed: number;
  /** Graphics quality, in place of what was chosen in the settings; null: as chosen. */
  quality: QualityId | null;
  /**
   * Dynamic resolution (`?dynres=1|0`): fewer pixels when the pictures come too slowly.
   * Null: as chosen in the settings, and never without a graphics card.
   */
  dynamicResolution: boolean | null;
  /** Show the debug overlay at start. */
  debug: boolean;
  /** Start with the simulation paused. */
  paused: boolean;
  /** Simulation speed relative to real time. */
  speed: number;
  /** Which stick does what: 1, 2 or 3. Address name: `stickmode`. */
  stickMode: StickMode;
  /** Stick expo curve strength, 0 to 1. */
  expo: number;
  /** Show the stick monitor at start. */
  sticks: boolean;
  /** The labels in the corner that name the keys. */
  hints: boolean;
  /** The welcome screen with its menu, before the first flight (`?welcome=1|0`). */
  welcome: boolean;
  /**
   * Free flight (`?free=1|0`): the battery stays full, the signal is never lost and the
   * obstacle sensors are off, unless the address asks for one of them by name.
   */
  freeFlight: boolean;
  /** View at start: chase, fpv (the drone's own camera) or free. */
  camera: CameraMode;
  /** Lets the camera gimbal tilt above level, up to +24°. Address name: `gimbalup`. */
  gimbalUpward: boolean;
  /** Digital zoom of the drone camera, 1 to 8; the nearest of its steps is used. */
  zoom: number;
  /** Exposure compensation of the drone camera in EV, -3 to 3, used in thirds. */
  ev: number;
  /** Grid lines over the drone camera's picture. */
  grid: GridId;
  /** Start with nothing on top of the picture (clean view). */
  clean: boolean;
  /** How many times faster than the real one the battery runs down; 0 never. */
  drain: number;
  /** The charge a flight starts with, in percent. */
  battery: number;
  /** The height above home a return to home climbs to, in metres. Address name: `rthalt`. */
  returnAltitude: number;
  /**
   * What the aircraft does about obstacles (`?avoid=off|brake|bypass`), in place of what
   * was chosen with the O key; null: as chosen.
   */
  avoidance: AvoidanceMode | null;
  /**
   * The height above home the aircraft climbs to at most, in metres (`?maxheight=`), in
   * place of what was chosen with the Q key; null: as chosen.
   */
  maxHeight: number | null;
  /** The distance from home it flies to at most, in metres (`?maxdist=`); null: no limit. */
  maxDistance: number | null;
  /**
   * How far the controller's signal reaches in the open, in metres (`?range=`); null:
   * the published 12 km; Infinity (`?range=off`): the signal never fades, whatever the
   * distance and whatever is in the way.
   */
  signalRange: number | null;
  /** What the aircraft does when the signal is lost (`?signallost=return|hover|land`). */
  failsafe: FailsafeAction;
  /** Start with the sound on. The M key switches it while flying. */
  sound: boolean;
  /** Overall loudness, 0 to 1. */
  volume: number;
  /** Spoken messages on (`?voice=0` starts without). The `,` key switches them while flying. */
  voice: boolean;
  /** Loudness of the surroundings next to everything else, 0 (none) to 1 (`?ambience=`). */
  ambience: number;
}

export const DEFAULT_PARAMS: Readonly<SimParams> = {
  env: null,
  mission: null,
  map: null,
  tutorial: null,
  timeOfDay: null,
  dayOfYear: null,
  latitude: null,
  timeSpeed: 0,
  autoExposure: true,
  weather: null,
  windSpeed: null,
  windFromDeg: null,
  windGusts: null,
  seed: 1,
  quality: null,
  dynamicResolution: null,
  debug: false,
  paused: false,
  speed: 1,
  stickMode: DEFAULT_INPUT_SETTINGS.stickMode,
  expo: DEFAULT_INPUT_SETTINGS.expo,
  sticks: true,
  hints: false,
  welcome: true,
  freeFlight: true,
  camera: 'chase',
  gimbalUpward: false,
  zoom: 1,
  ev: 0,
  grid: 'off',
  clean: false,
  drain: 1,
  battery: 100,
  returnAltitude: RTH_CHOSEN.altitude,
  avoidance: null,
  maxHeight: null,
  maxDistance: null,
  signalRange: null,
  failsafe: 'return',
  sound: true,
  volume: 0.7,
  voice: true,
  ambience: 1,
};

export interface ParsedParams {
  params: SimParams;
  /** One message for every value that was not understood and replaced by its default. */
  warnings: string[];
}

const TRUE_WORDS = ['', '1', 'true', 'on', 'yes'];
const FALSE_WORDS = ['0', 'false', 'off', 'no'];

/** Reads the simulator settings from a query string such as `location.search`. */
export function parseParams(search: string): ParsedParams {
  const query = new URLSearchParams(search);
  const params: SimParams = { ...DEFAULT_PARAMS };
  const warnings: string[] = [];

  const reject = (name: string, value: string, expected: string): void => {
    warnings.push(`Ignored ${name}="${value}": expected ${expected}.`);
  };

  const oneOf = <T extends string>(name: string, allowed: readonly T[]): T | null => {
    const raw = query.get(name);
    if (raw === null) {
      return null;
    }
    const value = raw.trim().toLowerCase();
    const match = allowed.find((item) => item === value);
    if (match === undefined) {
      reject(name, raw, `one of ${allowed.join(', ')}`);
      return null;
    }
    return match;
  };

  const numberBetween = (name: string, min: number, max: number): number | null => {
    const raw = query.get(name);
    if (raw === null) {
      return null;
    }
    const value = raw.trim() === '' ? Number.NaN : Number(raw);
    if (!Number.isFinite(value) || value < min || value > max) {
      reject(name, raw, `a number from ${min} to ${max}`);
      return null;
    }
    return value;
  };

  const flag = (name: string, fallback: boolean): boolean => {
    const raw = query.get(name);
    if (raw === null) {
      return fallback;
    }
    const value = raw.trim().toLowerCase();
    if (TRUE_WORDS.includes(value)) {
      return true;
    }
    if (FALSE_WORDS.includes(value)) {
      return false;
    }
    reject(name, raw, '1 or 0');
    return fallback;
  };

  params.env = oneOf('env', ENV_IDS);
  params.mission = oneOf('mission', MISSION_IDS);
  params.map = oneOf('map', MAP_MODES);
  params.tutorial = query.has('tutorial') ? flag('tutorial', true) : null;
  params.quality = oneOf('quality', QUALITY_IDS);
  params.dynamicResolution = query.has('dynres') ? flag('dynres', true) : null;
  params.timeOfDay = numberBetween('time', 0, 24);
  params.latitude = numberBetween('lat', -MAX_LATITUDE_DEG, MAX_LATITUDE_DEG);
  params.timeSpeed = numberBetween('timespeed', 0, MAX_TIME_SPEED) ?? DEFAULT_PARAMS.timeSpeed;
  params.weather = oneOf('weather', WEATHER_IDS);
  params.windSpeed = numberBetween('wind', 0, MAX_WIND_SPEED);
  params.windFromDeg = numberBetween('winddir', 0, 360);
  params.windGusts = numberBetween('gusts', 0, 1);

  const date = query.get('date');
  if (date !== null) {
    const match = /^(\d{1,2})-(\d{1,2})$/.exec(date.trim());
    const month = Number(match?.[1]);
    const day = Number(match?.[2]);
    if (match && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(month)) {
      params.dayOfYear = dayOfYear(month, day);
    } else {
      reject('date', date, 'a month and a day such as 6-21');
    }
  }

  const seed = numberBetween('seed', 0, 0xffffffff);
  if (seed !== null) {
    if (Number.isInteger(seed)) {
      params.seed = seed;
    } else {
      reject('seed', String(seed), 'a whole number');
    }
  }

  params.speed = numberBetween('speed', MIN_TIME_SCALE, MAX_TIME_SCALE) ?? DEFAULT_PARAMS.speed;
  params.debug = flag('debug', DEFAULT_PARAMS.debug);
  params.paused = flag('paused', DEFAULT_PARAMS.paused);

  const stickModeRaw = query.get('stickmode');
  if (stickModeRaw !== null) {
    const match = STICK_MODES.find((mode) => String(mode) === stickModeRaw.trim());
    if (match === undefined) {
      reject('stickmode', stickModeRaw, `one of ${STICK_MODES.join(', ')}`);
    } else {
      params.stickMode = match;
    }
  }
  params.expo = numberBetween('expo', 0, 1) ?? DEFAULT_PARAMS.expo;
  params.sticks = flag('sticks', DEFAULT_PARAMS.sticks);
  params.hints = flag('hints', DEFAULT_PARAMS.hints);
  params.welcome = flag('welcome', DEFAULT_PARAMS.welcome);
  params.freeFlight = flag('free', DEFAULT_PARAMS.freeFlight);
  params.camera = oneOf('camera', CAMERA_MODES) ?? DEFAULT_PARAMS.camera;
  params.gimbalUpward = flag('gimbalup', DEFAULT_PARAMS.gimbalUpward);
  params.zoom = numberBetween('zoom', 1, AIR_2S_SPECS.camera.maxDigitalZoom) ?? DEFAULT_PARAMS.zoom;
  params.ev =
    numberBetween('ev', -CAMERA_CHOSEN.evLimitStops, CAMERA_CHOSEN.evLimitStops) ??
    DEFAULT_PARAMS.ev;
  params.grid = oneOf('grid', GRIDS) ?? DEFAULT_PARAMS.grid;
  params.clean = flag('clean', DEFAULT_PARAMS.clean);
  params.drain = numberBetween('drain', 0, BATTERY_CHOSEN.maxDrain) ?? DEFAULT_PARAMS.drain;
  params.battery = numberBetween('battery', 0, 100) ?? DEFAULT_PARAMS.battery;
  params.returnAltitude =
    numberBetween('rthalt', RTH_CHOSEN.altitudeMin, RTH_CHOSEN.altitudeMax) ??
    DEFAULT_PARAMS.returnAltitude;
  params.avoidance = oneOf('avoid', AVOIDANCE_MODES);
  params.maxHeight = numberBetween(
    'maxheight',
    LIMITS_CHOSEN.maxHeightMin,
    LIMITS_CHOSEN.maxHeightMax,
  );
  params.maxDistance = numberBetween(
    'maxdist',
    LIMITS_CHOSEN.maxDistanceMin,
    LIMITS_CHOSEN.maxDistanceMax,
  );
  params.signalRange =
    query.get('range')?.trim().toLowerCase() === 'off'
      ? Infinity
      : numberBetween('range', SIGNAL_CHOSEN.rangeMin, SIGNAL_CHOSEN.rangeMax);
  params.failsafe = oneOf('signallost', FAILSAFE_ACTIONS) ?? DEFAULT_PARAMS.failsafe;
  params.sound = flag('sound', DEFAULT_PARAMS.sound);
  params.autoExposure = flag('autoexposure', DEFAULT_PARAMS.autoExposure);
  params.volume = numberBetween('volume', 0, 1) ?? DEFAULT_PARAMS.volume;
  params.voice = flag('voice', DEFAULT_PARAMS.voice);
  params.ambience = numberBetween('ambience', 0, 1) ?? DEFAULT_PARAMS.ambience;

  return { params, warnings };
}
