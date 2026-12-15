import type { FlightMode } from '../input/types';
import { FLIGHT_PROCEDURE, RTH_CHOSEN } from './air2s.config';
import type { AutoKind, AutoRefusal } from './autoFlight';
import { distanceFromHome, type DroneState, motorsRunning } from './droneState';

/**
 * Things that happen during a flight and are worth telling the pilot.
 *
 *   homePointSet      the motors were started; this spot is now the home point
 *   motorsStarted     motors running, standing on the ground
 *   takeoffStarted    automatic take-off began
 *   takeoffComplete   automatic take-off reached hover height
 *   takeoffStopped    automatic take-off was stopped before hover height (flight pause)
 *   liftedOff         left the ground by hand, with the throttle stick
 *   landingStarted    automatic landing began
 *   landingCancelled  automatic landing was stopped; hovering again
 *   landed            automatic landing touched down and the motors stopped
 *   touchedDown       set down by hand; the motors are still running
 *   motorsStopped     motors stopped on the ground
 *   motorsCut         motors stopped in the air (emergency stop); the aircraft falls
 *   hitGround         a falling aircraft reached the ground gently enough to stay whole
 *   crashed           it hit the ground or an obstacle too hard
 *   inWater           it touched water; the flight is over and it sinks
 *   backAtStart       after a crash, the aircraft was put back where the flight started
 *   modeChanged       the flight mode switch was moved; `mode` is the new mode
 *   controlLost       the controller is no longer connected
 *   controlRestored   the controller is connected again
 *   highWind          the wind where the aircraft flies has become strong
 *   windTooStrong     it is stronger than the aircraft can stand against: it drifts
 *   windEased         the wind is no longer a worry
 *   returnStarted     the pilot sent the aircraft home
 *   batteryReturnStarted  the aircraft flies home by itself, for want of charge
 *   returnCancelled   the return to home was stopped; hovering
 *   homeReached       the return has brought it over the home point; it lands there
 *   batteryLow        the charge has fallen to "low"
 *   batteryReturnSoon the charge is only just enough for the way home: a countdown runs
 *   batteryReturnDeclined  the pilot chose to stay out; the aircraft does not ask again
 *   batteryLanding    the charge is all but gone: it lands where it is
 *   batteryEmpty      nothing is left; the motors stop
 *   takeoffRefused    the pilot asked for the motors with the battery all but empty
 *   obstacleAhead     the sensors hold the aircraft back from what is ahead of it
 *   obstacleBehind    the same for what is behind it
 *   obstacleAbove     the same for what is above it
 *   obstacleRound     it flies round what is ahead
 *   obstacleOver      it climbs over what is ahead
 *   signalWeak        the controller's signal has become weak; `blocked` says whether
 *                     something stands between the pilot and the aircraft
 *   signalLost        the signal no longer reaches the aircraft: it hears no sticks
 *   signalRestored    it hears the controller again
 *   failsafeReturn    having heard nothing for 6 seconds, it flies home by itself
 *   failsafeLanding   ... it lands where it is
 *   failsafeHover     ... it stays where it is, as was chosen for it
 *   heightLimit       the aircraft is as high as it lets itself be flown; `limit` is that height
 *   distanceLimit     it is as far from home as it lets itself be flown; `limit` is that distance
 *   autoStarted       an automatic flight began (or cruise control was set again); `auto` says which
 *   autoFinished      a shot is finished and the aircraft is back where it began
 *   autoStopped       the pilot stopped an automatic flight; hovering
 *   autoBlocked       it could not go on: something was in its way, or a flight limit
 *   autoRefused       one that was asked for did not begin; `reason` says why
 */
export const FLIGHT_EVENT_TYPES = [
  'homePointSet',
  'motorsStarted',
  'takeoffStarted',
  'takeoffComplete',
  'takeoffStopped',
  'liftedOff',
  'landingStarted',
  'landingCancelled',
  'landed',
  'touchedDown',
  'motorsStopped',
  'motorsCut',
  'hitGround',
  'crashed',
  'inWater',
  'backAtStart',
  'modeChanged',
  'controlLost',
  'controlRestored',
  'highWind',
  'windTooStrong',
  'windEased',
  'returnStarted',
  'batteryReturnStarted',
  'returnCancelled',
  'homeReached',
  'batteryLow',
  'batteryReturnSoon',
  'batteryReturnDeclined',
  'batteryLanding',
  'batteryEmpty',
  'takeoffRefused',
  'obstacleAhead',
  'obstacleBehind',
  'obstacleAbove',
  'obstacleRound',
  'obstacleOver',
  'signalWeak',
  'signalLost',
  'signalRestored',
  'failsafeReturn',
  'failsafeLanding',
  'failsafeHover',
  'heightLimit',
  'distanceLimit',
  'autoStarted',
  'autoFinished',
  'autoStopped',
  'autoBlocked',
  'autoRefused',
] as const;
export type FlightEventType = (typeof FLIGHT_EVENT_TYPES)[number];

export interface FlightEvent {
  type: FlightEventType;
  /** The new flight mode; only with `modeChanged`. */
  mode?: FlightMode;
  /** Something solid is between the pilot and the aircraft; with `signalWeak` and `signalLost`. */
  blocked?: boolean;
  /** The limit that was reached, in metres; with `heightLimit` and `distanceLimit`. */
  limit?: number;
  /** Which automatic flight; with the `auto…` events. */
  auto?: AutoKind;
  /** Why it did not begin; only with `autoRefused`. */
  reason?: AutoRefusal;
}

/** How close to hover height an automatic take-off must be to count as complete, in metres. */
const TAKEOFF_COMPLETE_WITHIN = 0.1;

/**
 * Compares the aircraft before and after one simulation step and names what happened.
 * Reads only; the events are a report, they never change the flight.
 */
export function phaseEvents(
  before: Readonly<DroneState>,
  after: Readonly<DroneState>,
): FlightEventType[] {
  if (!before.inWater && after.inWater) {
    return ['inWater'];
  }
  if (before.phase === after.phase) {
    const fellToGround = after.phase === 'motorsOff' && !before.onGround && after.onGround;
    return fellToGround ? ['hitGround'] : [];
  }
  if (after.phase === 'crashed') {
    return ['crashed'];
  }
  if (before.phase === 'crashed') {
    return ['backAtStart'];
  }

  const events: FlightEventType[] = [];
  if (!motorsRunning(before.phase) && motorsRunning(after.phase)) {
    events.push('homePointSet');
  }

  switch (after.phase) {
    case 'motorsOff':
      if (before.batteryLevel !== 'empty' && after.batteryLevel === 'empty') {
        // The battery's doing; `batteryEvents` says so.
      } else if (!after.onGround) {
        events.push('motorsCut');
      } else if (before.phase === 'landing') {
        events.push('landed');
      } else {
        events.push('motorsStopped');
      }
      break;

    case 'idle':
      events.push(before.phase === 'motorsOff' ? 'motorsStarted' : 'touchedDown');
      break;

    case 'takingOff':
      events.push('takeoffStarted');
      break;

    case 'flying':
      if (before.phase === 'takingOff') {
        const height = after.y - after.groundY;
        const reached = Math.abs(height - FLIGHT_PROCEDURE.takeoffHeight) < TAKEOFF_COMPLETE_WITHIN;
        events.push(reached ? 'takeoffComplete' : 'takeoffStopped');
      } else if (before.phase === 'landing') {
        events.push('landingCancelled');
      } else if (before.phase === 'returning') {
        events.push('returnCancelled');
      } else {
        events.push('liftedOff');
      }
      break;

    case 'landing':
      if (after.landingForced) {
        // The battery's doing; `batteryEvents` says so.
      } else if (!before.failsafeActed && after.failsafeActed) {
        // The lost signal's doing; `signalEvents` says so.
      } else if (before.phase === 'returning' && distanceFromHome(after) < RTH_CHOSEN.holdWithin) {
        events.push('homeReached');
      } else {
        events.push('landingStarted');
      }
      break;

    case 'returning':
      if (after.returnBySignal) {
        // The lost signal's doing; `signalEvents` says so.
      } else {
        events.push(after.returnByBattery ? 'batteryReturnStarted' : 'returnStarted');
      }
      break;
  }
  return events;
}

/**
 * Names what has changed about the battery in one simulation step, if anything, and what
 * the aircraft has decided because of it.
 */
export function batteryEvents(
  before: Readonly<DroneState>,
  after: Readonly<DroneState>,
): FlightEventType[] {
  const events: FlightEventType[] = [];
  if (after.takeoffsRefused > before.takeoffsRefused) {
    events.push('takeoffRefused');
  }
  if (before.batteryLevel === 'ok' && after.batteryLevel === 'low') {
    events.push('batteryLow');
  }
  if (before.batteryReturnCountdown <= 0 && after.batteryReturnCountdown > 0) {
    events.push('batteryReturnSoon');
  }
  if (
    before.batteryReturnCountdown > 0 &&
    !before.batteryReturnDeclined &&
    after.batteryReturnDeclined
  ) {
    events.push('batteryReturnDeclined');
  }
  if (!before.landingForced && after.landingForced) {
    events.push('batteryLanding');
  }
  if (before.batteryLevel !== 'empty' && after.batteryLevel === 'empty') {
    events.push('batteryEmpty');
  }
  return events;
}

/**
 * Names what the obstacle sensors have begun to do in one simulation step, if anything.
 * That they have let the aircraft go again is not news.
 */
export function obstacleEvents(
  before: Readonly<DroneState>,
  after: Readonly<DroneState>,
): FlightEventType[] {
  if (before.avoidNote === after.avoidNote) {
    return [];
  }
  switch (after.avoidNote) {
    case 'front':
      return ['obstacleAhead'];
    case 'back':
      return ['obstacleBehind'];
    case 'up':
      return ['obstacleAbove'];
    case 'round':
      return ['obstacleRound'];
    case 'over':
      return ['obstacleOver'];
    case 'none':
      return [];
  }
}

/**
 * Names what has changed about the wind in one simulation step, if anything. An aircraft
 * that has stopped flying no longer feels the wind; that is not news.
 */
export function windEvents(
  before: Readonly<DroneState>,
  after: Readonly<DroneState>,
): FlightEventType[] {
  if (before.windLevel === after.windLevel) {
    return [];
  }
  switch (after.windLevel) {
    case 'tooStrong':
      return ['windTooStrong'];
    case 'high':
      return ['highWind'];
    case 'none':
      return motorsRunning(after.phase) && !after.onGround ? ['windEased'] : [];
  }
}

/**
 * Names what has changed about the controller's signal in one simulation step, if
 * anything, and what the aircraft has decided because it hears nothing. A signal that
 * is "back" only because the motors have stopped is not news.
 */
export function signalEvents(
  before: Readonly<DroneState>,
  after: Readonly<DroneState>,
): FlightEvent[] {
  const events: FlightEvent[] = [];
  const blocked = after.signalBlocked > 0;
  if (before.signalLevel !== after.signalLevel) {
    if (after.signalLevel === 'lost') {
      events.push({ type: 'signalLost', blocked });
    } else if (before.signalLevel === 'lost') {
      if (motorsRunning(after.phase)) {
        events.push({ type: 'signalRestored' });
      }
    } else if (after.signalLevel === 'weak') {
      events.push({ type: 'signalWeak', blocked });
    }
  }
  if (!before.failsafeActed && after.failsafeActed) {
    const type: FlightEventType =
      after.phase === 'returning'
        ? 'failsafeReturn'
        : after.phase === 'landing'
          ? 'failsafeLanding'
          : 'failsafeHover';
    events.push({ type });
  }
  return events;
}

/** Names the flight limit the aircraft has just come up against, if any. */
export function limitEvents(
  before: Readonly<DroneState>,
  after: Readonly<DroneState>,
): FlightEventType[] {
  const events: FlightEventType[] = [];
  if (!before.heightLimited && after.heightLimited) {
    events.push('heightLimit');
  }
  if (!before.distanceLimited && after.distanceLimited) {
    events.push('distanceLimit');
  }
  return events;
}

/**
 * What happened to automatic flights in one step: one began, ended or was refused.
 * One that something else took over from (a landing, a return to home, a crash) is not
 * reported: that something has its own message.
 */
export function autoEvents(
  before: Readonly<DroneState>,
  after: Readonly<DroneState>,
): FlightEvent[] {
  const events: FlightEvent[] = [];
  if (after.autoRefusals > before.autoRefusals && after.autoRefused !== 'none') {
    events.push({ type: 'autoRefused', auto: after.autoRefused, reason: after.autoRefusal });
  }
  if (before.auto !== after.auto) {
    if (before.auto !== 'none') {
      const ended = {
        done: 'autoFinished',
        stopped: 'autoStopped',
        blocked: 'autoBlocked',
      } as const;
      // Nothing for one that gave way to another: that one's start says it all.
      if (
        after.auto === 'none' &&
        (after.autoEnd === 'done' || after.autoEnd === 'stopped' || after.autoEnd === 'blocked')
      ) {
        events.push({ type: ended[after.autoEnd], auto: before.auto });
      }
    }
    if (after.auto !== 'none') {
      events.push({ type: 'autoStarted', auto: after.auto });
    }
  } else if (after.auto === 'cruise' && after.cruiseSets > before.cruiseSets) {
    events.push({ type: 'autoStarted', auto: 'cruise' });
  }
  return events;
}
