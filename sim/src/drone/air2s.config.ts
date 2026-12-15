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
 *                  FLIGHT_PROCEDURE, CRASH_CHOSEN, WIND_CHOSEN, PROPULSION_CHOSEN,
 *                  BATTERY_CHOSEN, RTH_CHOSEN, LIMITS_CHOSEN and SIGNAL_CHOSEN.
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

  /** [info] "31 minutes" with no wind; hovering "30 minutes". See BATTERY_CHOSEN. */
  maxFlightTimeMin: 31,
  maxHoverTimeMin: 30,
  /** [support] "Max Flight Distance (no wind) 18.5 km". */
  maxFlightDistanceKm: 18.5,

  /** [support] Max wind speed resistance "10.7 m/s". See WIND_CHOSEN. */
  maxWindResistance: 10.7,

  /**
   * The radio link to the controller ("O3"). [support] "Max Transmission Distance 12 km
   * (FCC), 8 km (CE, SRRC, MIC)", in the open with nothing in the way. Used from Step 29.
   */
  transmission: { maxDistanceFccM: 12_000, maxDistanceCeM: 8_000 },
  /**
   * [manual] "Failsafe RTH automatically activates after the remote controller signal is
   * lost for more than 6 seconds." Read through a copy of the manual, not on DJI's site.
   */
  failsafeDelaySeconds: 6,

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
    /**
     * [support] Still photos: "20 MP, 5472×3648 (3:2), 5472×3078 (16:9)". The simulator's
     * largest photo is that wide. Used from Step 28.
     */
    photoWidthPx: 5472,
    photoHeightPx: 3648,
    /**
     * [support] Digital zoom, by video size: 4× at 4K/30, 6× at 2.7K/30 and 1080p/60,
     * 8× at 1080p/30. The simulator offers up to the largest of them.
     */
    maxDigitalZoom: 8,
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

  /** Battery. [manual] "11.55 V, 3500 mAh"; [support] 40.42 Wh. See BATTERY_CHOSEN. */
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
 * The battery: how fast it runs down, and what the aircraft does about it.
 *
 * DJI publishes the energy of the battery and three results: 30 minutes of hovering, 31
 * minutes of flight at the best speed and 18.5 km at the best speed for distance. How much
 * power the aircraft draws at a given speed is not published. The power below is a small
 * formula with two chosen numbers (`forwardRelief` and `efficiency`) that gives all three
 * results back; `battery.test.ts` checks that it does.
 *
 * The warnings follow how the manual is known to describe them: a warning when the
 * battery is low, a return to home by itself when it is only just enough for the way
 * back, after a countdown of 10 seconds [manual], and a landing that cannot be stopped
 * when it is nearly empty. The percentages are chosen; DJI's are not published.
 */
export const BATTERY_CHOSEN = {
  /**
   * Flying forward, air flows through the propellers by itself and hovering takes less
   * power: at most this share of the hover power, half of it at `forwardReliefSpeed` m/s.
   */
  forwardRelief: 0.1,
  forwardReliefSpeed: 4,
  /** The share of the motors' power that ends up as push against the air, or as height. */
  efficiency: 0.8,
  /** Coming down, the aircraft gets this share of the height's energy back. */
  descentRecovery: 0.5,
  /** However fast it comes down, flying never takes less than this share of the hover power. */
  leastFlightShare: 0.6,
  /** Standing on the ground with the motors running takes this share of the hover power. */
  idleShare: 0.25,
  /** "Low battery" is shown from this charge down, in percent. */
  lowPercent: 20,
  /**
   * From this charge down the aircraft lands where it is and cannot be stopped, and on
   * the ground it will not start its motors. In percent.
   */
  criticalPercent: 10,
  /** Seconds between "only just enough to fly home" and the return starting by itself. [manual] */
  returnCountdown: 10,
  /** The return is started with this much charge to spare over what it needs, in percent. */
  returnMarginPercent: 2,
  /**
   * Seconds of hovering counted on top of the way home: turning towards home, picking up
   * speed, slowing down over the home point.
   */
  returnOverheadSeconds: 15,
  /** And the landing that cannot be stopped with this much over what the way down needs. */
  landingMarginPercent: 2,
  /** How many times faster the battery may be made to run down, for practice. */
  maxDrain: 60,
} as const;

/** The power the aircraft draws hovering in still air, in watts: its energy over the published hover time. */
export const HOVER_POWER_W = AIR_2S_SPECS.battery.energyWh / (AIR_2S_SPECS.maxHoverTimeMin / 60);

/**
 * Return to home. The manual could not be opened from the build session; the numbers are
 * the ones it is known for (a return height of 100 m unless the pilot sets another, 12 m/s
 * on the way, 50 m and 5 m as the distances that decide how it returns) and count as
 * chosen until someone has checked them against the manual. The rest is tuned.
 */
export const RTH_CHOSEN = {
  /** The height above the home point the aircraft climbs to before it flies back, in metres. */
  altitude: 100,
  /** What the pilot may set that height to, in metres. */
  altitudeMin: 20,
  altitudeMax: 500,
  /** Speed over the ground on the way back, in m/s. */
  speed: 12,
  /** Further from home than this, in metres, the aircraft climbs to the return height first. */
  farBeyond: 50,
  /** Nearer than that it flies back at the height it has, at this speed in m/s ... */
  nearSpeed: 3,
  /** ... but at least this high above the surface below it, in metres. */
  nearMinHeight: 2,
  /** Nearer than this, in metres, it lands where it is. */
  landWithin: 5,
  /** Climb and descent speed on the way to the height it wants, in m/s, and how firmly it closes in on it, in 1/s. */
  climbSpeed: 5,
  descentSpeed: 2,
  altitudeGain: 1,
  /** How firmly the nose is turned towards home, in 1/s, and how well it must point there before it sets off, in radians. */
  yawGain: 2,
  aimWithin: 6 * DEG,
  /** Coming up to home it slows down: its speed is at most this many times the distance left, in 1/s. */
  approachGain: 0.4,
  /** Nearer than this, in metres, position hold takes it the rest of the way. */
  holdWithin: 4,
  /** It is over home, and lands, when it is this near, in metres, and this slow, in m/s. */
  arriveWithin: 0.3,
  arriveSpeed: 0.3,
  /**
   * On the way it looks ahead with the forward sensors, at its own height and this far
   * below it, in metres: what is in the way there, it climbs over.
   */
  clearance: 4,
  /** It stops this far short of what is in its way, in metres, and climbs from there ... */
  standOff: 3,
  /** ... aiming this far above where it is, in metres, for as long as the way is blocked. */
  climbStep: 5,
  /** It stays this far below the underside of something it is flying under, in metres. */
  ceilingMargin: 0.5,
} as const;

/**
 * Automatic flights: the camera moves the aircraft flies by itself (pull away, rocket,
 * circle, helix), circling a spot for as long as the pilot likes (orbit), and cruise
 * control. DJI's manual says what each of its "QuickShots" does, that the aircraft must
 * hover at least 2 m up to begin one, that it flies back to where it began, and that
 * flight pause ends one. How far, how high and how fast is not published and is chosen
 * here. The real Air 2S has no cruise control; later aircraft have.
 */
export const AUTO_CHOSEN = {
  /** The least height above the surface below to begin one, in metres (the manual's). */
  minHeight: 2,
  /** How far the camera's line of sight is followed to find the subject, in metres. */
  subjectReach: 120,
  /** A camera that looks at nothing takes the surface this far ahead as the subject, in metres. */
  subjectAhead: 20,
  /** Circle, helix and orbit: the nearest to the subject they fly, in metres over the ground. */
  leastRadius: 5,
  /** Pull away: this far back from where it began, in metres, climbing this much, at this speed in m/s. */
  pullAway: { distance: 40, rise: 20, speed: 5 },
  /** Rocket: this far straight up, in metres, at this speed in m/s. */
  rocket: { rise: 40, speed: 4 },
  /** Circle: once round at this speed in m/s, where the circle is wide enough for it. */
  circle: { speed: 5 },
  /** Helix: once round, this much further out and this much higher at the end, in metres, at this speed. */
  helix: { widen: 20, rise: 20, speed: 5 },
  /**
   * Orbit: the speed it begins with, in m/s (to the aircraft's right), the fastest the
   * pilot can make it, and how fast the sticks change its speed (m/s every second), its
   * distance from the subject and its height (m/s) when held fully over. It comes no
   * nearer to the surface below than `minHeight` and goes no further out than `mostRadius`.
   */
  orbit: {
    speed: 4,
    mostSpeed: 10,
    speedRate: 2,
    radiusRate: 3,
    heightRate: 3,
    mostRadius: 300,
  },
  /** Flying round something it leans in no harder than this sideways acceleration, in m/s². */
  turnAcceleration: 1.5,
  /** A rocket is not begun with less room than this below the height limit, in metres. */
  leastRise: 2,
  /** A move begins softly: its speed grows by this much a second, in m/s². */
  startAcceleration: 1.5,
  /** The way back to where a shot began: at this speed, in m/s. */
  backSpeed: 6,
  /** Coming up to the end of a move it slows down: at most this many times the way left, in 1/s, and this much, in m/s. */
  approachGain: 0.6,
  approachLeast: 0.2,
  /** Nearer to the end of a move than this, in metres, position hold takes it the rest of the way. */
  holdWithin: 2,
  /** A move has ended when the aircraft is this near its end, in metres, and this slow, in m/s. */
  arriveWithin: 0.5,
  arriveSpeed: 0.4,
  /** How firmly it keeps its line, its distance from the subject and its height, in 1/s. */
  lineGain: 1,
  radiusGain: 0.8,
  heightGain: 1,
  /** The fastest it climbs, descends and closes in on its distance from the subject, in m/s. */
  climbSpeed: 4,
  descentSpeed: 3,
  radialSpeed: 4,
  /** How firmly the nose is kept on the subject, in 1/s, and the camera's tilt, in 1/s. */
  yawGain: 3,
  gimbalGain: 5,
  /** A shot that has stood still for this long, in seconds, slower than this in m/s, cannot go on and ends. */
  stallAfter: 2.5,
  stallSpeed: 0.3,
  /** Cruise control takes a stick that is held at least this far over. */
  cruiseLeastStick: 0.1,
} as const;

/**
 * Flight limits: how high and how far from home the aircraft lets itself be flown. The
 * manual says that there are such limits, that they are set in the app, and that at a
 * limit "you can still control the aircraft, but you cannot fly it any further"; the
 * numbers are the ones the app is known for (120 m unless the pilot sets another, up to
 * 500 m) and count as chosen until someone has checked them.
 */
export const LIMITS_CHOSEN = {
  /** The height above the home point the aircraft climbs to at most, in metres ... */
  maxHeight: 120,
  /** ... and what the pilot may set it to. */
  maxHeightMin: 20,
  maxHeightMax: 500,
  /** The distance from home it flies to at most, in metres: what the pilot may set. Unset, there is none. */
  maxDistanceMin: 15,
  maxDistanceMax: 8000,
  /** Nearer to a limit than this, in metres, and held back by it, the aircraft has "reached" it. */
  reachedWithin: 2,
  /** It aims to stop this far short of a limit, in metres, so that it does not pass it. */
  shortOf: 0.3,
  /**
   * Flown beyond the distance limit (along it, the way out bends away from home), it
   * comes back in at this many m/s for every metre beyond, and at most at so many m/s.
   */
  backInGain: 1,
  backInSpeed: 1,
  /** A limit counts as "reached" on the display until the aircraft has been left alone by it for this long, in seconds. */
  messageRest: 1.5,
} as const;

/**
 * The controller's radio signal. Published are the range in the open
 * (`AIR_2S_SPECS.transmission`) and the 6 seconds after which the aircraft acts on a
 * lost signal; how the signal fades and what solid things take from it is chosen here.
 *
 * The signal is counted in decibels to spare: how much stronger it is than the weakest
 * the aircraft can still use. In the open that falls by 6 for every doubling of the
 * distance and is 0 at the range. What stands in the straight line between the pilot
 * and the aircraft takes more away, by the metre.
 */
export const SIGNAL_CHOSEN = {
  /** The pilot stands at the home point and holds the controller this high above it, in metres. */
  pilotHeight: 1.5,
  /** The signal is measured this often: every so many steps of the simulation (120 a second). */
  everySteps: 12,
  /** The straight line is tried every so many metres, with at most so many tries: far off, they lie further apart. */
  lookStep: 1.5,
  maxLooks: 160,
  /** Every metre of something solid in the line takes this many decibels, up to so many. */
  lossPerMetre: 1,
  maxLoss: 40,
  /** What the display shows follows what is measured within about this many seconds. */
  smoothSeconds: 0.6,
  /** With this much to spare, in decibels, the signal counts as full: five bars. */
  fullAt: 20,
  /** "Weak signal" from here down, and no longer once it is back above the second number. */
  weakBelow: 6,
  weakAbove: 8,
  /** Lost at nothing to spare; heard again with this much. */
  backAbove: 2,
  /** What the pilot may set the range in the open to, in metres (`?range=`), for trying it out. */
  rangeMin: 50,
  rangeMax: 20_000,
} as const;

/**
 * Obstacle sensing. Published are the reach of the sensors (`AIR_2S_SPECS.sensing`) and
 * that there are none to the sides; how the aircraft brakes and how it finds a way
 * round is not published and is chosen here.
 */
export const SENSING_CHOSEN = {
  /** The sensors are read this often: every so many steps of the simulation (120 a second). */
  everySteps: 4,
  /** A line of sight is tried every so many metres. Thinner things than that may be missed. */
  lookStep: 0.35,
  /** Ahead and behind, the aircraft looks along its line of flight and this far to either side of it, in metres. */
  corridor: 0.4,
  /** It aims to stop this far from what is in its way, in metres ... */
  standOff: 2,
  /**
   * ... and is never faster than lets it stop there with gentle braking: this share of
   * the hardest braking its flight mode has (the mode's largest tilt).
   */
  brakingShare: 0.7,
  /** Too fast for that when it first sees something, it brakes as hard as this tilt gives, in radians, whatever the mode. */
  brakeTilt: 35 * DEG,
  /** The same for what is above it: where it stops, and the share of the mode's hardest braking of a climb. */
  upStandOff: 0.8,
  upBrakingShare: 0.7,
  /** The display shows what is nearer than this, in metres, and the aircraft beeps ... */
  warnWithin: 10,
  /** ... orange and faster from here, red and fastest from here. */
  nearWithin: 5,
  closeWithin: 2.5,
  /** Seconds from one beep to the next: far, near, close. */
  beepEvery: { warn: 1, near: 0.5, close: 0.25 },
  /** A message about an obstacle is not repeated or replaced within this many seconds. */
  messageRest: 2,
  /** Going round ("bypass"). */
  bypass: {
    /** It looks for a way round when straight ahead is blocked within this many metres. */
    look: 16,
    /** The ways it tries: this far to either side of straight ahead, in radians. The forward sensors see 36° to either side. */
    angles: [15 * DEG, 30 * DEG],
    /** A way is free when nothing is in it for this many metres ... */
    need: 10,
    /** ... nor within this far to either side of it, in metres. */
    clearance: 1.2,
    /** Going round, it flies no faster than this, in m/s. */
    speed: 5,
    /** With no way round it climbs over, at this rate in m/s, if it has this much room above it, in metres. */
    climb: 2,
    upRoom: 3,
  },
} as const;

/**
 * The camera's features: zoom, exposure compensation, photos and video. Chosen values,
 * except where a published one is named. DJI's exposure compensation is commonly given
 * as ±3 EV in thirds; that figure was not found on its specification page, so it counts
 * as chosen here.
 */
export const CAMERA_CHOSEN = {
  /** The zoom steps, from no zoom up to the published 8×. */
  zoomSteps: [1, 2, 3, 4, 6, 8],
  /** Exposure compensation: this many steps to one EV, and so many EV either way. */
  evStepsPerStop: 3,
  evLimitStops: 3,
  /** A photo is saved as a JPEG of this quality, 0 to 1. */
  photoQuality: 0.92,
  /** Video: pictures per second, and when a recording ends by itself, in seconds. */
  videoFps: 30,
  videoLimitSeconds: 600,
  /** Video: bits per second for each pixel of the picture, and the limits of the total. */
  videoBitsPerPixel: 5.5,
  videoMinBitrate: 6_000_000,
  videoMaxBitrate: 45_000_000,
} as const;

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
