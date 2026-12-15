import {
  AIR_2S_SPECS,
  AUTO_CHOSEN,
  BATTERY_CHOSEN,
  FLIGHT_PROCEDURE,
  MODE_LIMITS,
} from '../drone/air2s.config';
import { AUTO_NAMES, type AutoKind, type AutoRefusal } from '../drone/autoFlight';
import type { FlightEvent } from '../drone/flightEvents';
import { FLIGHT_MODE_NAMES } from '../input/types';
import type { ToastMessage } from './toasts';

/**
 * The words the pilot reads when something happens in the flight.
 *
 * Everything about what the aircraft is doing shares one key, so "Taking off" gives way
 * to "Take-off complete" instead of standing next to it.
 */
export function flightMessage(event: FlightEvent): ToastMessage {
  const info = (key: string, text: string): ToastMessage => ({ key, text, kind: 'info' });
  const warning = (key: string, text: string): ToastMessage => ({ key, text, kind: 'warning' });

  switch (event.type) {
    case 'homePointSet':
      return info('home', 'Home point recorded');
    case 'motorsStarted':
      return info('flight', 'Motors started');
    case 'takeoffStarted':
      return info('flight', 'Taking off');
    case 'takeoffComplete':
      return info('flight', `Take-off complete · hovering at ${FLIGHT_PROCEDURE.takeoffHeight} m`);
    case 'takeoffStopped':
      return info('flight', 'Take-off stopped · hovering');
    case 'liftedOff':
      return info('flight', 'Lifted off');
    case 'landingStarted':
      return info('flight', 'Landing');
    case 'landingCancelled':
      return info('flight', 'Landing cancelled · hovering');
    case 'landed':
      return info('flight', 'Landed · motors off');
    case 'touchedDown':
      return info('flight', 'On the ground · motors still running');
    case 'motorsStopped':
      return info('flight', 'Motors stopped');
    case 'motorsCut':
      return warning('flight', 'Emergency stop · motors cut');
    case 'hitGround':
      return warning('flight', 'The aircraft hit the ground');
    case 'crashed':
      return warning('flight', 'Crashed');
    case 'inWater':
      return warning('flight', 'In the water · flight over');
    case 'backAtStart':
      return info('flight', 'Back at the start');
    case 'modeChanged': {
      const mode = event.mode ?? 'N';
      return info(
        'mode',
        `${FLIGHT_MODE_NAMES[mode]} mode · up to ${MODE_LIMITS[mode].maxSpeed} m/s`,
      );
    }
    case 'controlLost':
      return warning('control', 'Controller connection lost · hovering');
    case 'controlRestored':
      return info('control', 'Controller connected again');
    case 'obstacleAhead':
      return warning('obstacle', 'Obstacle ahead · braking');
    case 'obstacleBehind':
      return warning('obstacle', 'Obstacle behind · braking');
    case 'obstacleAbove':
      return warning('obstacle', 'Obstacle above');
    case 'obstacleRound':
      return info('obstacle', 'Obstacle ahead · going round');
    case 'obstacleOver':
      return info('obstacle', 'Obstacle ahead · climbing over');
    case 'highWind':
      return warning('wind', 'High wind · fly with care');
    case 'windTooStrong':
      return warning('wind', 'Wind too strong · the aircraft is drifting · come lower');
    case 'windEased':
      return info('wind', 'The wind has eased');
    case 'returnStarted':
      return info('flight', 'Returning to home');
    case 'batteryReturnStarted':
      return warning('flight', 'Low battery · returning to home');
    case 'returnCancelled':
      return info('flight', 'Return to home cancelled · hovering');
    case 'homeReached':
      return info('flight', 'Over the home point · landing');
    case 'batteryLow':
      return warning('battery', 'Low battery · time to fly back');
    case 'batteryReturnSoon':
      return warning(
        'battery',
        `Battery only just enough for the way home · returning in ${BATTERY_CHOSEN.returnCountdown} s`,
      );
    case 'batteryReturnDeclined':
      return warning('battery', 'Staying out · the aircraft will not ask again in this flight');
    case 'batteryLanding':
      return warning('battery', 'Battery critically low · landing now');
    case 'batteryEmpty':
      return warning('battery', 'Battery empty · motors stopped');
    case 'takeoffRefused':
      return warning('battery', 'Battery too low to take off');
    case 'signalWeak':
      return warning(
        'signal',
        event.blocked
          ? 'Weak signal · something is between you and the aircraft · climb or come back'
          : 'Weak signal · the aircraft is far away · come back',
      );
    case 'signalLost':
      return warning(
        'signal',
        event.blocked
          ? 'Signal lost · something is between you and the aircraft'
          : 'Signal lost · the aircraft is out of range',
      );
    case 'signalRestored':
      return info('signal', 'Signal restored');
    case 'failsafeReturn':
      return warning('flight', `No signal for ${NO_SIGNAL_SECONDS} s · returning to home`);
    case 'failsafeLanding':
      return warning('flight', `No signal for ${NO_SIGNAL_SECONDS} s · landing`);
    case 'failsafeHover':
      return warning('flight', `No signal for ${NO_SIGNAL_SECONDS} s · hovering until it is back`);
    case 'heightLimit':
      return warning('limit', `Height limit reached${limitText(event.limit, 'above home')}`);
    case 'distanceLimit':
      return warning('limit', `Distance limit reached${limitText(event.limit, 'from home')}`);
    case 'autoStarted':
      return info('auto', autoStartText(event.auto ?? 'circle'));
    case 'autoFinished':
      return info('auto', `${autoName(event.auto)} finished · back at its start · hovering`);
    case 'autoStopped':
      return info('auto', `${autoName(event.auto)} stopped · hovering`);
    case 'autoBlocked':
      return warning('auto', `${autoName(event.auto)} cannot go on from here · hovering`);
    case 'autoRefused':
      return warning(
        'auto',
        `${autoName(event.auto)} not started · ${REFUSAL_WORDS[event.reason ?? 'none']}`,
      );
  }
}

function autoName(kind: AutoKind | undefined): string {
  return kind ? AUTO_NAMES[kind] : 'Automatic flight';
}

/** What an automatic flight does, said as it begins. */
function autoStartText(kind: AutoKind): string {
  switch (kind) {
    case 'pullAway':
      return 'Pull away · back and up from the subject, then back · Space stops';
    case 'rocket':
      return 'Rocket · straight up with the camera down, then back · Space stops';
    case 'circle':
      return 'Circle · once round the subject · Space stops';
    case 'helix':
      return 'Helix · round the subject, out and up, then back · Space stops';
    case 'orbit':
      return 'Orbit · round the subject until Space · sticks change speed, distance and height';
    case 'cruise':
      return 'Cruise control on · the sticks are held · Space stops';
  }
}

const REFUSAL_WORDS: Record<AutoRefusal, string> = {
  none: 'not now',
  unheard: 'the aircraft does not hear the controller',
  notFlying: 'take off first',
  tooLow: `climb to ${AUTO_CHOSEN.minHeight} m first`,
  tooClose: 'the camera looks straight down · tilt it up at a subject further off',
  noSticks: 'hold the sticks where you want them, then press 9',
};

const NO_SIGNAL_SECONDS = AIR_2S_SPECS.failsafeDelaySeconds;

/** The limit after the words, for example " · 120 m above home"; nothing when it is not known. */
function limitText(limit: number | undefined, where: string): string {
  return limit !== undefined && Number.isFinite(limit) ? ` · ${Math.round(limit)} m ${where}` : '';
}
