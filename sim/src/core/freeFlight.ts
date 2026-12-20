import type { AvoidanceMode } from '../drone/obstacleSensing';

/**
 * The three rules of the real aircraft that "Free flight" takes away: a battery that
 * runs down, a controller signal that fades and is blocked, and obstacle sensors that
 * hold the aircraft back.
 */
export interface FlightRules {
  /** How many times faster than the real one the battery runs down; 0: never. */
  drain: number;
  /** How far the controller's signal reaches, in metres; Infinity: it is never lost. */
  signalRange: number;
  /** What the obstacle sensors do. */
  avoidance: AvoidanceMode;
}

/** The rules of free flight: nothing runs out, nothing is lost, nothing holds back. */
export const FREE_FLIGHT_RULES: Readonly<FlightRules> = {
  drain: 0,
  signalRange: Infinity,
  avoidance: 'off',
};

/** Which of the rules the address of the page names; those stay as the address says. */
export interface RulesNamed {
  drain: boolean;
  signalRange: boolean;
  avoidance: boolean;
}

/**
 * The rules a flight is flown by.
 * @param free whether free flight is switched on
 * @param real the rules as they are with free flight off
 * @param named the rules the address of the page asks for: free flight leaves them alone
 */
export function flightRules(
  free: boolean,
  real: Readonly<FlightRules>,
  named: Readonly<RulesNamed>,
): FlightRules {
  if (!free) {
    return { ...real };
  }
  return {
    drain: named.drain ? real.drain : FREE_FLIGHT_RULES.drain,
    signalRange: named.signalRange ? real.signalRange : FREE_FLIGHT_RULES.signalRange,
    avoidance: named.avoidance ? real.avoidance : FREE_FLIGHT_RULES.avoidance,
  };
}

/** The message when free flight is switched on or off. */
export function freeFlightMessage(free: boolean): string {
  return free
    ? 'Free flight · the battery stays full, the signal is never lost, the obstacle sensors are off'
    : 'Real flight · the battery runs down, the signal can be lost, the obstacle sensors work';
}

/** What the label of the obstacle sensors says while free flight keeps them off. */
export const FREE_FLIGHT_AVOID_LABEL = 'Obstacles: off in free flight · Esc for the settings';

/** The message when the pilot asks for the sensors while free flight keeps them off. */
export const FREE_FLIGHT_AVOID_MESSAGE =
  'Free flight keeps the obstacle sensors off · switch free flight off in the settings (Esc)';
