import { SIGNAL_CHOSEN } from './air2s.config';
import type { AutoEnd, AutoMode, AutoRefusal, AutoStage } from './autoFlight';
import type { BatteryLevel } from './battery';
import type { ReturnStage } from './returnHome';
import type { SignalLevel } from './signal';

/**
 * What the aircraft is doing.
 *
 *   motorsOff  Motors stopped. On the ground this is the resting state; in the air it
 *              means the motors were cut and the aircraft is falling.
 *   idle       Standing on the ground with the motors running, ready to lift off.
 *              This is also where a landing by hand ends.
 *   takingOff  Automatic take-off: climbing to hover height.
 *   flying     Normal flight under the pilot's sticks.
 *   landing    Automatic landing: descending until touchdown, then the motors stop.
 *   returning  Return to home: climbing to the return height and flying back by itself.
 *              Over the home point it becomes a landing.
 *   crashed    It hit something. The motors are off, it falls to the ground and lies
 *              there for a moment, then it is put back at the start.
 */
export const FLIGHT_PHASES = [
  'motorsOff',
  'idle',
  'takingOff',
  'flying',
  'landing',
  'returning',
  'crashed',
] as const;
export type FlightPhase = (typeof FLIGHT_PHASES)[number];

/** True in the phases in which the motors turn. */
export function motorsRunning(phase: FlightPhase): boolean {
  return (
    phase === 'idle' ||
    phase === 'takingOff' ||
    phase === 'flying' ||
    phase === 'landing' ||
    phase === 'returning'
  );
}

/** True in the phases in which the aircraft flies under power. On the ground it is false. */
export function poweredFlight(phase: FlightPhase): boolean {
  return (
    phase === 'takingOff' || phase === 'flying' || phase === 'landing' || phase === 'returning'
  );
}

/**
 * Everything the simulation knows about the aircraft at one moment. Plain numbers and
 * flags only, so it can be copied, compared and sent to tests.
 *
 * Axes: x is east, y is up, z is south (north is -z). Units: metres, seconds, radians.
 */
export interface DroneState {
  phase: FlightPhase;
  /**
   * Position. `y` is the height of the aircraft's underside in the world, so the aircraft
   * stands on the ground when `y` equals `groundY`.
   */
  x: number;
  y: number;
  z: number;
  /** Height of the surface straight below the aircraft: the ground, or the top of what stands there. */
  groundY: number;
  /** Velocity. */
  vx: number;
  vy: number;
  vz: number;
  /** Heading: 0 is north, positive is turned right (clockwise seen from above). Not wrapped at 360°. */
  heading: number;
  /** Forward tilt: positive is nose down, which accelerates the aircraft forward. */
  pitch: number;
  /** Sideways tilt: positive is right side down, which accelerates the aircraft to the right. */
  roll: number;
  /** How fast heading, pitch and roll are changing. */
  yawRate: number;
  pitchRate: number;
  rollRate: number;
  /** True while the aircraft stands on the ground. */
  onGround: boolean;
  /** Position hold: true once the hover point is fixed, and where it is. */
  holdActive: boolean;
  holdX: number;
  holdZ: number;
  /** Height hold: true once the hover height is fixed, and what it is. */
  altitudeHoldActive: boolean;
  holdY: number;
  /** Seconds the stick command (both sticks down and inward or outward) has been held. */
  stickCommandSeconds: number;
  /** False after the stick command has acted, until the sticks have been let go again. */
  stickCommandArmed: boolean;
  /** Seconds the throttle has been held fully down while standing with the motors running. */
  throttleDownSeconds: number;
  /** Whether the take-off / landing, the flight-pause and the return-to-home buttons were down in the last step. */
  takeoffButtonWasDown: boolean;
  pauseButtonWasDown: boolean;
  rthButtonWasDown: boolean;
  /**
   * Camera tilt against the horizon: 0 is level, negative looks down (-90° is straight
   * down), positive looks up. It does not change when the aircraft tilts.
   */
  gimbalTilt: number;
  /** How fast the camera tilt is changing. */
  gimbalRate: number;
  /** True while a shortcut (recentre, look down) is moving the camera to `gimbalTarget`. */
  gimbalMovingToTarget: boolean;
  gimbalTarget: number;
  /**
   * True from a shortcut that was pressed while the dial was turned, until the dial has
   * been let go: the dial is not listened to meanwhile.
   */
  gimbalDialOverruled: boolean;
  /** Whether the two gimbal shortcut buttons (C1, C2) were down in the last step. */
  c1ButtonWasDown: boolean;
  c2ButtonWasDown: boolean;
  /**
   * Home point: where the aircraft stood when its motors were last started. `homeSet` is
   * false until the motors have been started for the first time.
   */
  homeSet: boolean;
  homeX: number;
  homeZ: number;
  /** Height of the home point. The height shown to the pilot is measured from it. */
  homeY: number;
  /** Flight time: seconds the motors have been running since they were last started. */
  flightSeconds: number;
  /** Seconds a crashed aircraft has been lying on the ground, or sinking in the water. */
  crashSeconds: number;
  /** The aircraft went into the water: the flight is over and it sinks. Only with phase `crashed`. */
  inWater: boolean;
  /** How the air moves where the aircraft is: its velocity in m/s. Both 0 in still air. */
  windX: number;
  windZ: number;
  /** What the flight controller takes the wind to be: it follows the real one a moment late. */
  windEstimateX: number;
  windEstimateZ: number;
  /** The wind speed of the last few seconds of flight, in m/s; 0 while it does not fly. */
  windFelt: number;
  /** What the pilot is warned of: nothing, high wind, or wind the aircraft cannot stand against. */
  windLevel: WindLevel;
  /** Charge of the battery, 0 to 100 percent. */
  battery: number;
  /** What that charge means for the pilot: fine, low, critical or empty. */
  batteryLevel: BatteryLevel;
  /**
   * Seconds until the aircraft returns to home by itself because the charge is only just
   * enough for the way back; 0 while no such countdown runs.
   */
  batteryReturnCountdown: number;
  /** The pilot chose to stay out when the battery asked for the return: it is not asked again in this flight. */
  batteryReturnDeclined: boolean;
  /** How often a start of the motors was refused for want of charge. */
  takeoffsRefused: number;
  /** A landing the pilot cannot stop: the battery is all but empty. Only with phase `landing`. */
  landingForced: boolean;
  /** Return to home: the part it is in. Only with phase `returning`. */
  returnStage: ReturnStage;
  /** The height in the world it returns at. It grows when something higher lies ahead. */
  returnY: number;
  /** It started further from home than 50 m, so it flies back fast. */
  returnFar: boolean;
  /** The aircraft began the return itself, for want of charge. */
  returnByBattery: boolean;
  /**
   * Obstacle sensing: metres to the nearest thing ahead, behind, above and below, as the
   * sensors last measured it. Infinity where they see nothing (or are switched off).
   */
  obstacleFront: number;
  obstacleBack: number;
  obstacleUp: number;
  obstacleDown: number;
  /** Steps of the simulation until the sensors are read again. */
  senseIn: number;
  /** What the sensors make the aircraft do right now; see `AVOIDING`. */
  avoiding: Avoiding;
  /** The same, held long enough to tell the pilot about it once. */
  avoidNote: Avoiding;
  /** Seconds `avoidNote` has stood, and seconds since the sensors last held the aircraft back. */
  avoidNoteAge: number;
  avoidQuiet: number;
  /**
   * Going round: the way it has chosen, in radians to the right of straight ahead (0:
   * straight), how far that way is free, in metres, and how fast it climbs to get over
   * what it cannot get round, in m/s (0: not at all).
   */
  bypassAngle: number;
  bypassClear: number;
  bypassClimb: number;
  /**
   * The controller's signal where the aircraft is: decibels to spare (0 and less is
   * lost), as last measured and smoothed a little. See `signal.ts`.
   */
  signalDb: number;
  /** What that means for the pilot: good, weak or lost. */
  signalLevel: SignalLevel;
  /** Metres of something solid in the straight line between the pilot and the aircraft. */
  signalBlocked: number;
  /** Steps of the simulation until the signal is measured again. */
  signalIn: number;
  /**
   * Seconds the aircraft has heard nothing from the controller: the signal is lost, or
   * the controller is no longer connected. 0 while it hears it.
   */
  linkLostSeconds: number;
  /** It has done what it does about that (returned, landed, or stayed), for this loss. */
  failsafeActed: boolean;
  /** The aircraft began the return itself, having lost the controller. */
  returnBySignal: boolean;
  /**
   * Flight limits: the aircraft is held back by the height limit, or by the distance
   * limit, and for how many seconds it has not been since. See `LIMITS_CHOSEN`.
   */
  heightLimited: boolean;
  heightLimitQuiet: number;
  distanceLimited: boolean;
  distanceLimitQuiet: number;
  /**
   * Automatic flights (see `autoFlight.ts`): the one the aircraft is in, or `none`, and
   * for a shot whether it flies the move itself (`out`) or back to where it began.
   */
  auto: AutoMode;
  autoStage: AutoStage;
  /** The one the pilot has asked for; it is used up by the next step. */
  autoAsk: AutoMode;
  /** Why the last one ended. */
  autoEnd: AutoEnd;
  /** How often one that was asked for did not begin, why the last time, and which one that was. */
  autoRefusals: number;
  autoRefusal: AutoRefusal;
  autoRefused: AutoMode;
  /** The subject: the spot the camera looked at when the automatic flight began. */
  subjectX: number;
  subjectY: number;
  subjectZ: number;
  /** Where the automatic flight began, and how the camera was tilted then. */
  autoStartX: number;
  autoStartY: number;
  autoStartZ: number;
  autoStartTilt: number;
  /** Where the way back began. */
  autoFromX: number;
  autoFromY: number;
  autoFromZ: number;
  /** The level direction away from the subject at the start, as a unit vector. */
  autoAwayX: number;
  autoAwayZ: number;
  /**
   * The distance from the subject over the ground: the one a circle or a helix began
   * with, or the one an orbit keeps. The height an orbit keeps, and its speed along the
   * circle in m/s, positive to the aircraft's right.
   */
  autoRadius: number;
  autoHeight: number;
  autoSpeed: number;
  /** How far it has flown round the subject, to its right, in radians. */
  autoTurned: number;
  /** How much of a shot's move is done, 0 to 1. */
  autoShare: number;
  /** Seconds it has stood still in a shot, or been held back in cruise control. */
  autoStill: number;
  /** Seconds since the move began: the way out of a shot, its way back, or an orbit. */
  autoSeconds: number;
  /** Cruise control: the sticks that are held, and how often they were set since it began. */
  cruiseRoll: number;
  cruisePitch: number;
  cruiseYaw: number;
  cruiseThrottle: number;
  cruiseSets: number;
}

/**
 * What the obstacle sensors make the aircraft do:
 *   none   nothing
 *   front  it is held back from what is ahead
 *   back   ... from what is behind
 *   up     ... from what is above
 *   round  it flies round what is ahead
 *   over   it climbs over what is ahead
 */
export const AVOIDING = ['none', 'front', 'back', 'up', 'round', 'over'] as const;
export type Avoiding = (typeof AVOIDING)[number];

/** More signal to spare than this, in decibels, is not counted: it makes no difference. */
export const MOST_SIGNAL_DB = 2 * SIGNAL_CHOSEN.fullAt;

export const WIND_LEVELS = ['none', 'high', 'tooStrong'] as const;
export type WindLevel = (typeof WIND_LEVELS)[number];

/** The part of the state that is needed to draw the aircraft. */
export interface DronePose {
  x: number;
  y: number;
  z: number;
  heading: number;
  pitch: number;
  roll: number;
  /** Camera tilt against the horizon; see `DroneState.gimbalTilt`. */
  gimbalTilt: number;
}

/** Where a state starts: on the ground at the origin facing north, unless said otherwise. */
export interface StartPlace {
  x?: number;
  z?: number;
  /** Height of the ground there. */
  ground?: number;
  heading?: number;
  /** Charge of the battery in percent; full when left out. */
  battery?: number;
}

/** The aircraft at the start: standing on the ground, motors off. */
export function createDroneState(place: StartPlace = {}): DroneState {
  const ground = place.ground ?? 0;
  return {
    phase: 'motorsOff',
    x: place.x ?? 0,
    y: ground,
    z: place.z ?? 0,
    groundY: ground,
    vx: 0,
    vy: 0,
    vz: 0,
    heading: place.heading ?? 0,
    pitch: 0,
    roll: 0,
    yawRate: 0,
    pitchRate: 0,
    rollRate: 0,
    onGround: true,
    holdActive: false,
    holdX: 0,
    holdZ: 0,
    altitudeHoldActive: false,
    holdY: 0,
    stickCommandSeconds: 0,
    stickCommandArmed: true,
    throttleDownSeconds: 0,
    takeoffButtonWasDown: false,
    pauseButtonWasDown: false,
    rthButtonWasDown: false,
    gimbalTilt: 0,
    gimbalRate: 0,
    gimbalMovingToTarget: false,
    gimbalTarget: 0,
    gimbalDialOverruled: false,
    c1ButtonWasDown: false,
    c2ButtonWasDown: false,
    homeSet: false,
    homeX: place.x ?? 0,
    homeZ: place.z ?? 0,
    homeY: ground,
    flightSeconds: 0,
    crashSeconds: 0,
    inWater: false,
    windX: 0,
    windZ: 0,
    windEstimateX: 0,
    windEstimateZ: 0,
    windFelt: 0,
    windLevel: 'none',
    battery: Math.min(Math.max(place.battery ?? 100, 0), 100),
    batteryLevel: 'ok',
    batteryReturnCountdown: 0,
    batteryReturnDeclined: false,
    takeoffsRefused: 0,
    landingForced: false,
    returnStage: 'climb',
    returnY: 0,
    returnFar: false,
    returnByBattery: false,
    obstacleFront: Infinity,
    obstacleBack: Infinity,
    obstacleUp: Infinity,
    obstacleDown: Infinity,
    senseIn: 0,
    avoiding: 'none',
    avoidNote: 'none',
    avoidNoteAge: 0,
    avoidQuiet: 0,
    bypassAngle: 0,
    bypassClear: Infinity,
    bypassClimb: 0,
    signalDb: MOST_SIGNAL_DB,
    signalLevel: 'good',
    signalBlocked: 0,
    signalIn: 0,
    linkLostSeconds: 0,
    failsafeActed: false,
    returnBySignal: false,
    heightLimited: false,
    heightLimitQuiet: 0,
    distanceLimited: false,
    distanceLimitQuiet: 0,
    auto: 'none',
    autoStage: 'out',
    autoAsk: 'none',
    autoEnd: 'none',
    autoRefusals: 0,
    autoRefusal: 'none',
    autoRefused: 'none',
    subjectX: 0,
    subjectY: 0,
    subjectZ: 0,
    autoStartX: 0,
    autoStartY: 0,
    autoStartZ: 0,
    autoStartTilt: 0,
    autoFromX: 0,
    autoFromY: 0,
    autoFromZ: 0,
    autoAwayX: 0,
    autoAwayZ: 0,
    autoRadius: 0,
    autoHeight: 0,
    autoSpeed: 0,
    autoTurned: 0,
    autoShare: 0,
    autoStill: 0,
    autoSeconds: 0,
    cruiseRoll: 0,
    cruisePitch: 0,
    cruiseYaw: 0,
    cruiseThrottle: 0,
    cruiseSets: 0,
  };
}

/**
 * The aircraft already in the air: hovering at rest `height` metres above the start.
 * Its home point is straight below it, and its flight clock starts at zero.
 */
export function createFlyingState(height: number, place: StartPlace = {}): DroneState {
  const start = createDroneState(place);
  return {
    ...start,
    phase: 'flying',
    y: start.groundY + height,
    onGround: false,
    holdActive: true,
    holdX: start.x,
    holdZ: start.z,
    altitudeHoldActive: true,
    holdY: start.groundY + height,
    homeSet: true,
  };
}

/** Height above the home point, which is what the pilot is shown; above the ground before there is one. */
export function heightAboveHome(
  state: Pick<DroneState, 'y' | 'homeSet' | 'homeY' | 'groundY'>,
): number {
  return state.y - (state.homeSet ? state.homeY : state.groundY);
}

export function copyDroneState(target: DroneState, source: DroneState): void {
  Object.assign(target, source);
}

/** Blends two states for drawing: `alpha` 0 gives `from`, 1 gives `to`. */
export function blendPose(
  out: DronePose,
  from: DroneState,
  to: DroneState,
  alpha: number,
): DronePose {
  const t = Math.min(Math.max(alpha, 0), 1);
  out.x = from.x + (to.x - from.x) * t;
  out.y = from.y + (to.y - from.y) * t;
  out.z = from.z + (to.z - from.z) * t;
  out.heading = from.heading + (to.heading - from.heading) * t;
  out.pitch = from.pitch + (to.pitch - from.pitch) * t;
  out.roll = from.roll + (to.roll - from.roll) * t;
  out.gimbalTilt = from.gimbalTilt + (to.gimbalTilt - from.gimbalTilt) * t;
  return out;
}

/** Distance over the ground from the aircraft to its home point, in metres. 0 while no home point is set. */
export function distanceFromHome(
  state: Pick<DroneState, 'x' | 'z' | 'homeSet' | 'homeX' | 'homeZ'>,
): number {
  return state.homeSet ? Math.hypot(state.homeX - state.x, state.homeZ - state.z) : 0;
}

/** Speed over the ground, in m/s. */
export function horizontalSpeed(state: Pick<DroneState, 'vx' | 'vz'>): number {
  return Math.hypot(state.vx, state.vz);
}

/** Heading as a compass bearing from 0 (north) up to, but not including, 360 degrees. */
export function headingDegrees(heading: number): number {
  const degrees = ((heading * 180) / Math.PI) % 360;
  return degrees < 0 ? degrees + 360 : degrees;
}
