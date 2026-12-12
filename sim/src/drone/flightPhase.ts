import type { ButtonId } from '../input/types';
import { BATTERY_CHOSEN, FLIGHT_PROCEDURE, RTH_CHOSEN } from './air2s.config';
import type { DroneState } from './droneState';
import { startReturn } from './returnHome';

/** The four stick values the flight controller works with, each from -1 to 1. */
export interface Sticks {
  roll: number;
  pitch: number;
  yaw: number;
  throttle: number;
}

/**
 * The stick command that starts and stops the motors: both sticks pulled down and pushed
 * either towards each other or away from each other.
 *
 * Seen as stick functions this is the same in every stick mode: throttle and pitch are
 * both fully down, and roll and yaw are fully over in opposite directions.
 */
export function isStickCommand(sticks: Sticks): boolean {
  const limit = FLIGHT_PROCEDURE.stickCommandThreshold;
  return (
    sticks.throttle <= -limit &&
    sticks.pitch <= -limit &&
    Math.abs(sticks.roll) >= limit &&
    Math.abs(sticks.yaw) >= limit &&
    sticks.roll * sticks.yaw < 0
  );
}

/** Automatic take-off is finished when the aircraft is at hover height and has all but stopped climbing. */
function hasReachedHoverHeight(state: DroneState, ground: number): boolean {
  const height = state.y - ground;
  return Math.abs(FLIGHT_PROCEDURE.takeoffHeight - height) < 0.05 && Math.abs(state.vy) < 0.15;
}

/**
 * Decides what the aircraft is doing: reads the stick command and the buttons and moves
 * between motors off, idle, take-off, flying, landing and the return to home. Changes only
 * `state.phase` and the timers and flags that belong to it; the motion itself is done by
 * the flight model.
 *
 *   motors off --stick command--> idle --throttle up--> flying
 *   motors off or idle --take-off button--> taking off --hover height reached--> flying
 *   flying --take-off / landing button--> landing --touchdown--> motors off
 *   landing --button again, or flight pause--> flying
 *   flying --return-to-home button--> returning --over home--> landing
 *   returning --button again, or flight pause--> flying
 *   idle --stick command, or throttle held down--> motors off
 *   any time in the air --stick command held--> motors off (emergency stop; it falls)
 *
 * Touching the ground while flying leads to idle, and hitting something to crashed; both
 * are decided by the flight model. What the battery makes the aircraft do (return, land,
 * stop) is decided in `battery.ts`. With the battery all but empty the motors are not
 * started, and a landing it has forced cannot be stopped.
 *
 * @param ground height of the surface below the aircraft, in metres
 * @param returnAltitude the height above home a return to home climbs to, in metres
 */
export function updatePhase(
  state: DroneState,
  sticks: Sticks,
  buttons: Readonly<Record<ButtonId, boolean>>,
  dt: number,
  ground = 0,
  returnAltitude: number = RTH_CHOSEN.altitude,
): void {
  // Buttons act once per press, not for as long as they are held.
  const takeoffPressed = buttons.takeoffLand && !state.takeoffButtonWasDown;
  const pausePressed = buttons.pause && !state.pauseButtonWasDown;
  const rthPressed = buttons.rth && !state.rthButtonWasDown;
  state.takeoffButtonWasDown = buttons.takeoffLand;
  state.pauseButtonWasDown = buttons.pause;
  state.rthButtonWasDown = buttons.rth;

  // With the battery all but empty the motors are not started.
  const tooLow = state.battery <= BATTERY_CHOSEN.criticalPercent;

  // The stick command acts once per hold: after it has acted, the sticks must be let go.
  let stickCommandHeldFor = 0;
  if (isStickCommand(sticks)) {
    if (state.stickCommandArmed) {
      state.stickCommandSeconds += dt;
      stickCommandHeldFor = state.stickCommandSeconds;
    }
  } else {
    state.stickCommandSeconds = 0;
    state.stickCommandArmed = true;
  }
  const useStickCommand = (): void => {
    state.stickCommandSeconds = 0;
    state.stickCommandArmed = false;
  };

  if (state.phase !== 'idle') {
    state.throttleDownSeconds = 0;
  }

  switch (state.phase) {
    case 'motorsOff':
      if (!state.onGround) {
        break; // falling: nothing can be started in the air
      }
      if (takeoffPressed) {
        if (tooLow) {
          state.takeoffsRefused += 1;
        } else {
          state.phase = 'takingOff';
        }
      } else if (stickCommandHeldFor >= FLIGHT_PROCEDURE.stickCommandHold) {
        useStickCommand();
        if (tooLow) {
          state.takeoffsRefused += 1;
        } else {
          state.phase = 'idle';
        }
      }
      break;

    case 'idle':
      if (takeoffPressed && tooLow) {
        state.takeoffsRefused += 1;
      } else if (takeoffPressed) {
        state.phase = 'takingOff';
      } else if (stickCommandHeldFor >= FLIGHT_PROCEDURE.stickCommandHold) {
        useStickCommand();
        state.phase = 'motorsOff';
      } else if (sticks.throttle > 0) {
        state.phase = 'flying';
      } else {
        const fullyDown = sticks.throttle <= -FLIGHT_PROCEDURE.stickCommandThreshold;
        state.throttleDownSeconds = fullyDown ? state.throttleDownSeconds + dt : 0;
        if (state.throttleDownSeconds >= FLIGHT_PROCEDURE.throttleDownStopHold) {
          state.throttleDownSeconds = 0;
          state.phase = 'motorsOff';
        }
      }
      break;

    case 'takingOff':
      if (stickCommandHeldFor >= FLIGHT_PROCEDURE.emergencyStopHold) {
        useStickCommand();
        state.phase = 'motorsOff';
      } else if (takeoffPressed) {
        state.phase = 'landing';
      } else if (pausePressed) {
        state.phase = 'flying'; // stays at whatever height it has reached
      } else if (hasReachedHoverHeight(state, ground)) {
        state.phase = 'flying';
        state.altitudeHoldActive = true;
        state.holdY = ground + FLIGHT_PROCEDURE.takeoffHeight;
      }
      break;

    case 'flying':
      if (stickCommandHeldFor >= FLIGHT_PROCEDURE.emergencyStopHold) {
        useStickCommand();
        state.phase = 'motorsOff';
      } else if (takeoffPressed) {
        state.phase = 'landing';
      } else if (rthPressed && state.homeSet) {
        startReturn(state, returnAltitude, ground);
      } else if (pausePressed && state.batteryReturnCountdown > 0) {
        // The battery asked for the return; the pilot stays out.
        state.batteryReturnCountdown = 0;
        state.batteryReturnDeclined = true;
      }
      break;

    case 'landing':
      if (stickCommandHeldFor >= FLIGHT_PROCEDURE.emergencyStopHold) {
        useStickCommand();
        state.phase = 'motorsOff';
      } else if (!state.landingForced && (takeoffPressed || pausePressed)) {
        state.phase = 'flying';
        // A landing the battery's return ended in is not begun again once it was stopped.
        state.batteryReturnDeclined ||= state.returnByBattery;
      }
      break;

    case 'returning':
      if (stickCommandHeldFor >= FLIGHT_PROCEDURE.emergencyStopHold) {
        useStickCommand();
        state.phase = 'motorsOff';
      } else if (takeoffPressed) {
        state.phase = 'landing'; // lands where it is instead
      } else if (rthPressed || pausePressed) {
        state.phase = 'flying';
        // A return the battery began is not begun again once the pilot has stopped it.
        state.batteryReturnDeclined ||= state.returnByBattery;
      }
      break;

    case 'crashed':
      // Nothing the pilot does matters until the aircraft is back at the start.
      break;
  }
}
