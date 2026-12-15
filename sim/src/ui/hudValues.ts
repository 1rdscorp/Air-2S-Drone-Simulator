import { AUTO_NAMES, autoProgress, isShot } from '../drone/autoFlight';
import type { BatteryLevel } from '../drone/battery';
import {
  distanceFromHome,
  type DroneState,
  headingDegrees,
  heightAboveHome,
  type WindLevel,
} from '../drone/droneState';
import { type ObstacleLevel, obstacleLevel } from '../drone/obstacleSensing';
import { signalBars, type SignalLevel } from '../drone/signal';
import type { FlightMode } from '../input/types';

const DEGREES = 180 / Math.PI;

/** Closer to home than this, in metres, there is no meaningful direction to it. */
const HOME_DIRECTION_MIN_DISTANCE = 0.5;

/** The numbers on the flight display, in display units (metres, m/s, degrees). */
export interface HudValues {
  mode: FlightMode;
  /** Height above the home point; above the ground until there is one. */
  height: number;
  /** Distance over the ground to the home point; null until a home point exists. */
  distance: number | null;
  /** Speed over the ground. */
  speed: number;
  /** Climb rate; negative is descending. */
  climb: number;
  /** Compass heading, 0 (north) up to 360. */
  heading: number;
  /** Compass bearing from the aircraft to home; null without a home point or on top of it. */
  homeBearing: number | null;
  /**
   * Where home is as seen from the aircraft, -180 to 180: 0 is straight ahead, 90 to the
   * right, ±180 behind. Null when `homeBearing` is.
   */
  homeDirection: number | null;
  /** Nose-down tilt. */
  pitch: number;
  /** Right-side-down tilt. */
  roll: number;
  /** Camera tilt against the horizon; negative looks down. */
  gimbal: number;
  /** Seconds the motors have been running. */
  flightSeconds: number;
  /** Battery charge, 0 to 100. */
  battery: number;
  /** What the charge means: ok, low, critical or empty. */
  batteryLevel: BatteryLevel;
  /** True while the aircraft flies home by itself. */
  returning: boolean;
  /** What the pilot is warned of about the wind. */
  wind: WindLevel;
  /** What the obstacle sensors see near the aircraft; null where there is nothing near, or they are off. */
  obstacles: Record<ObstacleSide, ObstacleReading | null>;
  /**
   * The controller's signal at the aircraft: bars from 5 (full) to 0, and what that
   * means. Lost also while the controller itself is not connected.
   */
  signalBars: number;
  signal: SignalLevel;
  /** The aircraft is as high, or as far from home, as it lets itself be flown. */
  heightLimited: boolean;
  distanceLimited: boolean;
  /** The automatic flight the aircraft is in, in a few words; empty when there is none. */
  auto: string;
}

/** The badge for an automatic flight: its name, and how far a shot has come. */
export function autoBadge(state: Readonly<DroneState>): string {
  if (state.auto === 'none' || state.phase !== 'flying') {
    return '';
  }
  const name = AUTO_NAMES[state.auto].toUpperCase();
  if (!isShot(state.auto)) {
    return state.auto === 'cruise' ? 'CRUISE' : name;
  }
  return state.autoStage === 'back'
    ? `${name} · BACK`
    : `${name} ${Math.round(autoProgress(state) * 100)}%`;
}

/** The directions the display shows an obstacle in. */
export const OBSTACLE_SIDES = ['front', 'back', 'up'] as const;
export type ObstacleSide = (typeof OBSTACLE_SIDES)[number];

export interface ObstacleReading {
  /** How far off it is, in metres. */
  distance: number;
  level: Exclude<ObstacleLevel, 'none'>;
}

function obstacleReading(distance: number): ObstacleReading | null {
  const level = obstacleLevel(distance);
  return level === 'none' ? null : { distance, level };
}

/** Brings an angle in degrees into -180 (exclusive) to 180 (inclusive). */
export function wrap180(degrees: number): number {
  const wrapped = ((degrees % 360) + 360) % 360;
  return wrapped > 180 ? wrapped - 360 : wrapped;
}

/** Reads the flight display's numbers off the simulation state. */
export function hudValues(state: Readonly<DroneState>, mode: FlightMode): HudValues {
  const heading = headingDegrees(state.heading);
  // A controller that is gone is heard no better than one out of range.
  const signal: SignalLevel = state.linkLostSeconds > 0 ? 'lost' : state.signalLevel;
  const distance = state.homeSet ? distanceFromHome(state) : null;

  let homeBearing: number | null = null;
  let homeDirection: number | null = null;
  if (distance !== null && distance >= HOME_DIRECTION_MIN_DISTANCE) {
    // North is -z and east is +x, so a bearing is measured from -z towards +x.
    const bearing = Math.atan2(state.homeX - state.x, -(state.homeZ - state.z)) * DEGREES;
    homeBearing = bearing < 0 ? bearing + 360 : bearing;
    homeDirection = wrap180(homeBearing - heading);
  }

  return {
    mode,
    height: heightAboveHome(state),
    distance,
    speed: Math.hypot(state.vx, state.vz),
    climb: state.vy,
    heading,
    homeBearing,
    homeDirection,
    pitch: state.pitch * DEGREES,
    roll: state.roll * DEGREES,
    gimbal: state.gimbalTilt * DEGREES,
    flightSeconds: state.flightSeconds,
    battery: state.battery,
    batteryLevel: state.batteryLevel,
    returning: state.phase === 'returning',
    wind: state.windLevel,
    obstacles: {
      front: obstacleReading(state.obstacleFront),
      back: obstacleReading(state.obstacleBack),
      up: obstacleReading(state.obstacleUp),
    },
    signalBars: signalBars(state.signalDb, signal),
    signal,
    heightLimited: state.heightLimited,
    distanceLimited: state.distanceLimited,
    auto: autoBadge(state),
  };
}

/** A number with one decimal that never reads "-0.0". */
function oneDecimal(value: number): string {
  const text = value.toFixed(1);
  return text === '-0.0' ? '0.0' : text;
}

/** Height in metres, for example "12.3". */
export function formatHeight(metres: number): string {
  return oneDecimal(metres);
}

/** Distance with its unit: whole metres up to 999 m, then kilometres. "–" without a home point. */
export function formatDistance(metres: number | null): { value: string; unit: string } {
  if (metres === null) {
    return { value: '–', unit: 'm' };
  }
  if (Math.round(metres) < 1000) {
    return { value: String(Math.round(metres)), unit: 'm' };
  }
  return { value: (metres / 1000).toFixed(2), unit: 'km' };
}

/** Speed in m/s, for example "5.2". */
export function formatSpeed(metresPerSecond: number): string {
  return oneDecimal(metresPerSecond);
}

/** Climb rate in m/s, always with its sign unless it is zero: "+1.5", "−3.0", "0.0". */
export function formatClimb(metresPerSecond: number): string {
  const text = Math.abs(metresPerSecond).toFixed(1);
  if (text === '0.0') {
    return text;
  }
  return `${metresPerSecond > 0 ? '+' : '−'}${text}`;
}

/** Flight time as minutes and seconds, for example "03:07". */
export function formatFlightTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(whole / 60);
  return `${String(minutes).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

/** Compass heading as three digits, for example "045°". 360 reads "000°". */
export function formatHeading(degrees: number): string {
  return `${String(Math.round(degrees) % 360).padStart(3, '0')}°`;
}

const COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

/** The nearest of the eight compass points, for example "NE" for 50°. */
export function compassPoint(degrees: number): string {
  const index = Math.round((((degrees % 360) + 360) % 360) / 45) % 8;
  return COMPASS_POINTS[index] ?? 'N';
}

/** Camera tilt for display, for example "−45°" (looking down) or "+10°". Level is "0°". */
export function formatGimbal(degrees: number): string {
  const rounded = Math.round(degrees);
  if (rounded === 0) {
    return '0°';
  }
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded)}°`;
}

/** The signal in words, for a screen reader and for tests: "Signal 4 of 5", "No signal". */
export function formatSignal(bars: number): string {
  return bars <= 0 ? 'No signal' : `Signal ${bars} of ${SIGNAL_BARS}`;
}

/** How many bars a full signal has. */
export const SIGNAL_BARS = 5;

/** The wind warning on the display; nothing while the wind is no worry. */
export function formatWindWarning(level: WindLevel): string {
  return level === 'tooStrong' ? 'Wind too strong' : level === 'high' ? 'High wind' : '';
}

const OBSTACLE_WORDS: Record<ObstacleSide, string> = {
  front: 'Ahead',
  back: 'Behind',
  up: 'Above',
};

/** An obstacle on the display, for example "Ahead 4.2 m". */
export function formatObstacle(side: ObstacleSide, metres: number): string {
  return `${OBSTACLE_WORDS[side]} ${oneDecimal(metres)} m`;
}

/**
 * Battery charge, for example "100%". Rounded up, so that the number agrees with the
 * warnings (at 20 % and below it is low) and "0%" is shown only when it is empty.
 */
export function formatBattery(percent: number): string {
  return `${Math.ceil(Math.min(Math.max(percent, 0), 100) - 1e-9)}%`;
}
