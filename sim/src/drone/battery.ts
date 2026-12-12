import {
  AIR_2S_SPECS,
  BATTERY_CHOSEN,
  DRAG,
  FLIGHT_PROCEDURE,
  GRAVITY,
  HOVER_POWER_W,
  RTH_CHOSEN,
} from './air2s.config';
import { distanceFromHome, type DroneState, motorsRunning } from './droneState';
import { returnHeight, startReturn } from './returnHome';

/**
 * The battery as plain numbers: the power the aircraft draws, how the charge runs down,
 * and what the aircraft does when it gets low.
 *
 *   low        "Low battery" is shown. Nothing else changes.
 *   the way    When the charge is only just enough to fly home, a countdown starts; at
 *   home       its end the aircraft returns by itself. The pilot can stay out instead
 *              (flight pause), and is then not asked again in this flight.
 *   critical   The aircraft lands where it is. That cannot be stopped; it can be steered.
 *              It starts sooner when the aircraft is so high that the way down takes more.
 *   empty      The motors stop, wherever the aircraft is.
 */

export const BATTERY_LEVELS = ['ok', 'low', 'critical', 'empty'] as const;
export type BatteryLevel = (typeof BATTERY_LEVELS)[number];

/** What the pilot can set about the battery and the return to home. */
export interface BatterySettings {
  /** How many times faster than the real one the battery runs down. 1 is real. */
  drain: number;
  /** The height above home the aircraft returns at, in metres. */
  returnAltitude: number;
}

/**
 * The power the aircraft draws in flight, in watts.
 * @param airspeed speed through the air over the ground plane, in m/s
 * @param climb climb rate in m/s; negative is descending
 */
export function powerDraw(airspeed: number, climb: number): number {
  const { forwardRelief, forwardReliefSpeed, efficiency, descentRecovery, leastFlightShare } =
    BATTERY_CHOSEN;
  const speed = Math.abs(airspeed);
  const squared = speed * speed;
  const relief = (forwardRelief * squared) / (squared + forwardReliefSpeed * forwardReliefSpeed);
  // Pushing through the air: drag force times speed.
  const push = (AIR_2S_SPECS.takeoffMassKg * DRAG * squared * speed) / efficiency;
  // Lifting its weight, or letting it down.
  const weight = AIR_2S_SPECS.takeoffMassKg * GRAVITY;
  const lift = climb > 0 ? (weight * climb) / efficiency : weight * climb * descentRecovery;
  return Math.max(HOVER_POWER_W * (1 - relief) + push + lift, HOVER_POWER_W * leastFlightShare);
}

/** The power drawn in the state the aircraft is in, in watts: nothing with the motors off. */
export function powerOf(state: Readonly<DroneState>): number {
  if (!motorsRunning(state.phase)) {
    return 0;
  }
  if (state.onGround) {
    return HOVER_POWER_W * BATTERY_CHOSEN.idleShare;
  }
  return powerDraw(Math.hypot(state.vx - state.windX, state.vz - state.windZ), state.vy);
}

/** How much charge a power drawn for a time takes, in percent of a full battery. */
export function chargeUsed(watts: number, seconds: number, drain = 1): number {
  return ((watts * seconds) / 3600 / AIR_2S_SPECS.battery.energyWh) * 100 * drain;
}

/** Puts a charge into the battery, in percent, as when a fresh one is fitted. */
export function setCharge(state: DroneState, percent: number): void {
  state.battery = Math.min(Math.max(percent, 0), 100);
  state.batteryLevel = batteryLevel(state.battery);
}

/** What the charge means for the pilot. */
export function batteryLevel(percent: number): BatteryLevel {
  if (percent <= 0) {
    return 'empty';
  }
  if (percent <= BATTERY_CHOSEN.criticalPercent) {
    return 'critical';
  }
  return percent <= BATTERY_CHOSEN.lowPercent ? 'low' : 'ok';
}

/** Seconds an automatic landing takes from a height above the surface, in metres. */
export function landingSeconds(height: number): number {
  const { landingSpeed, landingTouchdownSpeed, landingSlowHeight } = FLIGHT_PROCEDURE;
  const high = Math.max(height - landingSlowHeight, 0) / landingSpeed;
  // Below the slow height the speed falls evenly to the touchdown speed.
  const low = Math.min(Math.max(height, 0), landingSlowHeight);
  const slope = (landingSpeed - landingTouchdownSpeed) / landingSlowHeight;
  const slow = Math.log((landingTouchdownSpeed + slope * low) / landingTouchdownSpeed) / slope;
  return high + slow;
}

/** The charge a landing from a height takes, in percent. Counted as hovering all the way: on the safe side. */
export function landingNeed(height: number, drain = 1): number {
  return chargeUsed(HOVER_POWER_W, landingSeconds(height), drain);
}

/**
 * The charge the way home takes from where the aircraft is, in percent: the climb to the
 * return height, the flight back against the wind it feels, and the landing there.
 * @param ground height of the surface below the aircraft
 */
export function returnNeed(
  state: Readonly<DroneState>,
  settings: Readonly<BatterySettings>,
  ground: number,
): number {
  const distance = distanceFromHome(state);
  if (!state.homeSet || distance < RTH_CHOSEN.landWithin) {
    return landingNeed(state.y - ground, settings.drain);
  }
  const far = distance > RTH_CHOSEN.farBeyond;
  const cruiseY = returnHeight(state, settings.returnAltitude, ground);
  const climb = Math.max(cruiseY - state.y, 0);
  const climbing = chargeUsed(
    powerDraw(0, RTH_CHOSEN.climbSpeed),
    climb / RTH_CHOSEN.climbSpeed,
    settings.drain,
  );

  // Over the ground it flies at the return speed; through the air faster or slower by
  // the wind along the way, as the flight controller knows it.
  const speed = far ? RTH_CHOSEN.speed : RTH_CHOSEN.nearSpeed;
  const towardsX = (state.homeX - state.x) / distance;
  const towardsZ = (state.homeZ - state.z) / distance;
  const airspeed = Math.hypot(
    speed * towardsX - state.windEstimateX,
    speed * towardsZ - state.windEstimateZ,
  );
  const cruising = chargeUsed(powerDraw(airspeed, 0), distance / speed, settings.drain);
  const overhead = chargeUsed(HOVER_POWER_W, BATTERY_CHOSEN.returnOverheadSeconds, settings.drain);
  return climbing + cruising + overhead + landingNeed(cruiseY - state.homeY, settings.drain);
}

/**
 * One step of the battery: runs it down by what the aircraft draws, and lets the aircraft
 * act on what is left. Call it after the pilot's buttons have been read.
 * @param ground height of the surface below the aircraft
 */
export function stepBattery(
  state: DroneState,
  dt: number,
  settings: Readonly<BatterySettings>,
  ground: number,
): void {
  state.battery = Math.max(state.battery - chargeUsed(powerOf(state), dt, settings.drain), 0);
  state.batteryLevel = batteryLevel(state.battery);

  if (state.phase !== 'flying') {
    state.batteryReturnCountdown = 0;
  }
  if (!motorsRunning(state.phase)) {
    return;
  }
  if (state.battery <= 0) {
    // Nothing left: the motors stop, in the air too.
    state.phase = 'motorsOff';
    return;
  }
  if (state.onGround) {
    return;
  }

  const { criticalPercent, landingMarginPercent, returnMarginPercent, returnCountdown } =
    BATTERY_CHOSEN;
  const landAt = Math.max(
    criticalPercent,
    landingNeed(state.y - ground, settings.drain) + landingMarginPercent,
  );
  if (state.battery <= landAt) {
    if (!(state.phase === 'landing' && state.landingForced)) {
      state.phase = 'landing';
      state.landingForced = true;
      state.batteryReturnCountdown = 0;
    }
    return;
  }

  if (state.phase !== 'flying' || !state.homeSet || state.batteryReturnDeclined) {
    return;
  }
  if (state.batteryReturnCountdown > 0) {
    state.batteryReturnCountdown -= dt;
    if (state.batteryReturnCountdown <= 0) {
      state.batteryReturnCountdown = 0;
      startReturn(state, settings.returnAltitude, ground, true);
    }
    return;
  }
  // Home must be reached before the landing that cannot be stopped begins, and the
  // countdown takes charge too.
  const waiting = chargeUsed(HOVER_POWER_W, returnCountdown, settings.drain);
  const returnAt =
    returnNeed(state, settings, ground) + waiting + criticalPercent + returnMarginPercent;
  if (state.battery <= returnAt) {
    state.batteryReturnCountdown = returnCountdown;
  }
}
