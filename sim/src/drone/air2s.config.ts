/**
 * Every number that describes the DJI Air 2S lives in this file.
 *
 * Two kinds of numbers are kept apart:
 *
 *   AIR_2S_SPECS   Values DJI publishes. Each has its source next to it. Checked on
 *                  2026-11-23 through web search of the pages named below; the pages
 *                  themselves could not be opened from the build session.
 *   MODE_TUNING    Values DJI does not publish (how quickly the aircraft reacts). They
 *                  are tuned by feel and by the tests, and are the ones to change when
 *                  the flight does not feel right. The same goes for CINE_CHOSEN,
 *                  FLIGHT_PROCEDURE, CRASH_CHOSEN, WIND_CHOSEN and PROPULSION_CHOSEN.
 *
 * Sources:
 *   [support]  DJI support page, https://www.dji.com/support/product/air-2s
 *   [info]     DJI product page, https://www.dji.com/air-2s/info
 *   [manual]   DJI Air 2S User Manual
 */

import type { FlightMode } from '../input/types';

const DEG = Math.PI / 180;

/** Limits that depend on the flight mode. Angles in radians, speeds in m/s. */
export interface ModeLimits {
  /** Highest horizontal speed. */
  maxSpeed: number;
  /** Highest climb speed. */
  maxAscent: number;
  /** Highest descent speed. */
  maxDescent: number;
  /** Highest turn rate around the vertical axis. */
  maxYawRate: number;
  /** Largest tilt of the aircraft from level. */
  maxTilt: number;
}

export const AIR_2S_SPECS = {
  /** Take-off weight in kg. [support] "595 g" */
  takeoffMassKg: 0.595,

  /** Size unfolded, length x width x height, in metres. [support] "183x253x77 mm" */
  sizeUnfoldedM: { length: 0.183, width: 0.253, height: 0.077 },

  /** Highest horizontal speed in m/s, near sea level, no wind. [support] S 19, N 15, C 5. */
  maxSpeed: { C: 5, N: 15, S: 19 },

  /** Highest climb and descent speed in m/s. [support] 6 in S and N. Not published for C. */
  maxAscent: { N: 6, S: 6 },
  maxDescent: { N: 6, S: 6 },

  /** Highest turn rate ("max angular velocity"). [support] S 250, N 90, C 60 deg/s. */
  maxYawRate: { C: 60 * DEG, N: 90 * DEG, S: 250 * DEG },

  /**
   * Largest tilt from level. [support] S 35 deg, N 25 deg (35 deg in strong wind).
   * Not published for C.
   */
  maxTilt: { N: 25 * DEG, S: 35 * DEG },

  /** [info] "31 minutes" with no wind; hovering "30 minutes". Used from Step 26. */
  maxFlightTimeMin: 31,
  maxHoverTimeMin: 30,

  /** [support] Max wind speed resistance "10.7 m/s". See WIND_CHOSEN. */
  maxWindResistance: 10.7,

  /** Gimbal. [support] Used from Step 08. */
  gimbal: {
    /** Tilt the pilot can command by default: -90 deg (straight down) to 0 deg (level). */
    tiltMin: -90 * DEG,
    tiltMax: 0,
    /** Upper tilt limit with the "extended" setting: +24 deg. */
    tiltMaxExtended: 24 * DEG,
    /** Fastest commanded tilt: 100 deg/s. */
    maxTiltSpeed: 100 * DEG,
  },

  /**
   * Camera lens. [support] FOV 88 deg, 22 mm equivalent, f/2.8.
   * The 88 deg is measured across the diagonal of the full 3:2 photo.
   */
  camera: {
    fieldOfView: 88 * DEG,
    /** Width : height of the full sensor picture that the field of view refers to. */
    sensorAspect: 3 / 2,
    focalLengthEquivalentMm: 22,
  },

  /**
   * Obstacle sensing: measurement range in metres. There is none to the sides.
   * [support] Used from Step 27.
   */
  sensing: {
    forward: { min: 0.38, max: 23.8 },
    backward: { min: 0.37, max: 23.4 },
    upward: { min: 0.34, max: 28.6 },
    downward: { min: 0.1, max: 8 },
  },

  /** Battery. [manual] "11.55 V, 3500 mAh"; [support] 40.42 Wh. Used from Step 26. */
  battery: {
    capacityMah: 3500,
    voltage: 11.55,
    energyWh: 40.42,
  },
} as const;

/**
 * Propellers and motor speeds, used for the motor sound. DJI publishes no motor speeds.
 *
 * The hover speed is worked out, not measured: four 183 mm (7.2 inch) propellers carrying
 * the 595 g take-off weight need about 98 turns per second each by the usual propeller
 * formula (thrust = 0.11 x air density x turns per second squared x diameter to the
 * fourth). Idle and top speed are chosen so that the sound has a sensible range.
 */
export const PROPULSION_CHOSEN = {
  /** Blades per propeller: the Air 2S has two-blade folding propellers. */
  blades: 2,
  /** Motor speed in turns per minute: standing on the ground with the motors running. */
  idleRpm: 2200,
  /** Hovering at take-off weight. */
  hoverRpm: 5900,
  /** The most the motors give. */
  maxRpm: 9000,
} as const;

/**
 * Cine mode values that DJI does not publish, chosen to give the slow, smooth flight the
 * mode is for. Tuned, not measured.
 */
export const CINE_CHOSEN = {
  maxAscent: 2,
  maxDescent: 2,
  maxTilt: 12 * DEG,
} as const;

/** The limits of each flight mode. Published where DJI publishes them, chosen for Cine. */
export const MODE_LIMITS: Record<FlightMode, ModeLimits> = {
  C: {
    maxSpeed: AIR_2S_SPECS.maxSpeed.C,
    maxAscent: CINE_CHOSEN.maxAscent,
    maxDescent: CINE_CHOSEN.maxDescent,
    maxYawRate: AIR_2S_SPECS.maxYawRate.C,
    maxTilt: CINE_CHOSEN.maxTilt,
  },
  N: {
    maxSpeed: AIR_2S_SPECS.maxSpeed.N,
    maxAscent: AIR_2S_SPECS.maxAscent.N,
    maxDescent: AIR_2S_SPECS.maxDescent.N,
    maxYawRate: AIR_2S_SPECS.maxYawRate.N,
    maxTilt: AIR_2S_SPECS.maxTilt.N,
  },
  S: {
    maxSpeed: AIR_2S_SPECS.maxSpeed.S,
    maxAscent: AIR_2S_SPECS.maxAscent.S,
    maxDescent: AIR_2S_SPECS.maxDescent.S,
    maxYawRate: AIR_2S_SPECS.maxYawRate.S,
    maxTilt: AIR_2S_SPECS.maxTilt.S,
  },
};

/** Gravity in m/s². */
export const GRAVITY = 9.81;

/**
 * Air drag, as deceleration = DRAG * speed², in 1/m. Not published; derived so that the
 * published tilt limits and top speeds agree: at 35 deg tilt the aircraft can just hold a
 * little over 19 m/s, and at 25 deg a little over 15 m/s.
 */
export const DRAG = 0.0185;

/** How the aircraft reacts. None of this is published; all of it is tuned. */
export interface FlightTuning {
  /** How hard the controller chases the target speed, in 1/s. Higher is snappier. */
  velocityGain: number;
  /** Speed of the tilt response (natural frequency), in rad/s. */
  attitudeFrequency: number;
  /** Damping of the tilt response. 1 means no overshoot. */
  attitudeDamping: number;
  /** Fastest the aircraft can change its tilt, in rad/s. */
  maxTiltRate: number;
  /** How hard the controller chases the target climb rate, in 1/s. */
  verticalGain: number;
  /** Largest upward and downward acceleration, in m/s². */
  maxUpAcceleration: number;
  maxDownAcceleration: number;
  /** How hard the controller chases the target turn rate, in 1/s. */
  yawGain: number;
  /** Largest turn acceleration, in rad/s². */
  maxYawAcceleration: number;
  /** Position hold: speed below which the hover point is fixed, in m/s. */
  holdLatchSpeed: number;
  /** Position hold: pull towards the hover point, in 1/s, and the fastest it may move. */
  holdGain: number;
  holdMaxSpeed: number;
  /** Height hold: the same three values for the vertical axis. */
  altitudeLatchSpeed: number;
  altitudeGain: number;
  altitudeMaxSpeed: number;
}

/** Position and height hold behave the same in every mode. */
const HOLD_TUNING = {
  holdLatchSpeed: 0.2,
  holdGain: 1,
  holdMaxSpeed: 2,
  altitudeLatchSpeed: 0.15,
  altitudeGain: 1.5,
  altitudeMaxSpeed: 1,
} as const;

/**
 * How each mode feels. Cine reacts slowly and smoothly, Sport quickly and sharply.
 * These are the values to change when a mode does not feel right.
 */
export const MODE_TUNING: Record<FlightMode, FlightTuning> = {
  C: {
    velocityGain: 1,
    attitudeFrequency: 6,
    attitudeDamping: 1,
    maxTiltRate: 90 * DEG,
    verticalGain: 2,
    maxUpAcceleration: 2,
    maxDownAcceleration: 2,
    yawGain: 3,
    maxYawAcceleration: 120 * DEG,
    ...HOLD_TUNING,
  },
  N: {
    velocityGain: 2,
    attitudeFrequency: 10,
    attitudeDamping: 1,
    maxTiltRate: 200 * DEG,
    verticalGain: 3,
    maxUpAcceleration: 4.5,
    maxDownAcceleration: 4,
    yawGain: 6,
    maxYawAcceleration: 300 * DEG,
    ...HOLD_TUNING,
  },
  S: {
    velocityGain: 2.5,
    attitudeFrequency: 12,
    attitudeDamping: 1,
    maxTiltRate: 300 * DEG,
    verticalGain: 3,
    maxUpAcceleration: 4.5,
    maxDownAcceleration: 4,
    yawGain: 8,
    maxYawAcceleration: 700 * DEG,
    ...HOLD_TUNING,
  },
};

/** How the camera gimbal moves. Tuned; only the top speed is published. */
export const GIMBAL_TUNING = {
  /** Tilt speed with the dial fully turned, in rad/s. */
  dialSpeed: 50 * DEG,
  /** How long the gimbal takes to pick up and lose speed, in seconds. Longer is softer. */
  smoothingSeconds: 0.12,
  /** Recentre and look-down shortcuts: how firmly they close in on the target, in 1/s. */
  shortcutGain: 6,
  /** Recentre and look-down shortcuts: their top speed, the published maximum. */
  shortcutSpeed: AIR_2S_SPECS.gimbal.maxTiltSpeed,
} as const;

/**
 * How the aircraft deals with wind. DJI publishes two numbers: the largest tilt in Normal
 * mode is 25°, "35° in strong wind", and the aircraft resists wind up to 10.7 m/s. That
 * second number is the top of force 5 on the Beaufort scale (8.0 to 10.7 m/s), so the
 * warning comes where force 5 begins. Everything else here is chosen.
 */
export const WIND_CHOSEN = {
  /** To stand against wind the aircraft may tilt this far in every mode, in radians. [support] */
  strongWindTilt: 35 * DEG,
  /** How long the flight controller takes to notice that the wind has changed, in seconds. */
  estimateSeconds: 0.6,
  /** The warning goes by the wind of the last few seconds, not by a single gust: this many. */
  feltSeconds: 2,
  /** "High wind" is shown from this wind speed, in m/s, and taken back below the second one. */
  warnAbove: 8,
  warnBelow: 7,
  /**
   * "Wind too strong" is shown from this share of the wind the aircraft can just stand
   * against (`WIND_HOLD_LIMIT`), and taken back below the second one.
   */
  tooStrongAbove: 0.97,
  tooStrongBelow: 0.88,
} as const;

/**
 * The strongest wind the aircraft can hold its place in, in m/s: the wind whose push is as
 * large as the pull of the largest tilt. It follows from the tilt and the drag above and
 * comes to a little over 19 m/s, the same as the top speed in Sport mode: an aircraft
 * that can fly that fast through still air can stand in air that moves that fast.
 */
export const WIND_HOLD_LIMIT = Math.sqrt((GRAVITY * Math.tan(WIND_CHOSEN.strongWindTilt)) / DRAG);

/**
 * The aircraft's lights. Chosen values: the real aircraft has red lights on the front arms,
 * a status light at the back that blinks green in normal flight, and a white light
 * underneath that comes on by itself near the ground when it is dark. DJI publishes no
 * numbers for them.
 */
export const LIGHTS_CHOSEN = {
  /** The light at the back: seconds from one blink to the next, and the share of that time it is lit. */
  rearBlinkPeriod: 1.6,
  rearBlinkLit: 0.5,
  /** The light underneath is on below this height above the surface, in metres, and fades out over the second number. */
  bottomLightBelow: 5,
  bottomLightFade: 1,
  /** It is on only when it is this dark: how far lamps are switched on (0 by day, 1 at night). */
  bottomLightFromDark: 0.5,
  /** Half the angle of its cone of light, in degrees. */
  bottomLightHalfAngleDeg: 32,
} as const;

/**
 * What counts as a crash, and what happens after one. Chosen values: a camera drone
 * tips over or breaks long before these numbers on hard ground, but a simulator that
 * punishes every firm landing is no fun to learn on.
 */
export const CRASH_CHOSEN = {
  /** Coming down on a surface faster than this is a crash, in m/s. */
  maxTouchdownSpeed: 3,
  /** Touching a surface while moving sideways faster than this is a crash, in m/s. */
  maxSlideSpeed: 2.5,
  /** Flying into the side of something faster than this is a crash, in m/s. Slower just stops. */
  maxBumpSpeed: 0.8,
  /**
   * A surface that is at most this much higher than the aircraft is still "the ground it
   * is coming down on" (a slope, a kerb); higher than that it is a wall. In metres.
   */
  stepHeight: 0.25,
  /**
   * The room the aircraft needs above its underside to pass below something, in metres:
   * its own height (77 mm) and a little air over the propellers.
   */
  headroom: 0.15,
  /** Seconds the wreck lies there before the aircraft is put back at the start. */
  resetDelay: 3,
  /** How a crashed aircraft lies: tipped over to the side and a little nose up, in radians. */
  restRoll: 32 * DEG,
  restPitch: -12 * DEG,
  /**
   * Water this deep or deeper ends the flight when the aircraft touches it, in metres.
   * Thinner than that (the wet edge of a shore) it is ground like any other.
   */
  waterDepth: 0.05,
  /** How fast an aircraft sinks once it is in the water, in m/s. */
  sinkSpeed: 0.6,
  /** How fast it tips over while it sinks, in radians per second. */
  sinkTipRate: 20 * DEG,
} as const;

/**
 * Take-off, landing and motor start / stop. Chosen to match how the aircraft is
 * described to behave; none of these numbers were checked against a DJI page.
 */
export const FLIGHT_PROCEDURE = {
  /** Automatic take-off climbs to this height and hovers, in metres. */
  takeoffHeight: 1.2,
  /** Fastest climb during automatic take-off, in m/s. */
  takeoffClimbSpeed: 1.5,
  /** How firmly the take-off closes in on hover height, in 1/s. Higher overshoots. */
  takeoffGain: 1.2,
  /** Automatic landing: descent speed high up, and the gentle speed just before touchdown, in m/s. */
  landingSpeed: 3,
  landingTouchdownSpeed: 0.5,
  /** Automatic landing slows down below this height, in metres. */
  landingSlowHeight: 7,
  /** How far each stick must be pushed into its corner for the stick command, 0 to 1. */
  stickCommandThreshold: 0.9,
  /** Stick command on the ground: seconds to hold before the motors start or stop. */
  stickCommandHold: 0.25,
  /** Stick command in the air: seconds to hold before the motors are cut (emergency stop). */
  emergencyStopHold: 2,
  /** On the ground with motors running: seconds of throttle held fully down before they stop. */
  throttleDownStopHold: 3,
} as const;
