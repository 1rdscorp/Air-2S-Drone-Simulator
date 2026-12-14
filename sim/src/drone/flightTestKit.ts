import { SIM_DT } from '../core/gameLoop';
import { type ButtonId, type ControlFrame, neutralFrame, noButtonsPressed } from '../input/types';
import { CALM, type Wind } from '../sky/wind';
import { FLAT_WORLD, type FlightWorld } from '../world/collision';
import { createFlyingState, type DroneState } from './droneState';
import { DEFAULT_FLIGHT_OPTIONS, type FlightOptions, stepDrone } from './flightModel';

/**
 * Helpers for unit tests that fly the aircraft: a place to fly in, the controls held, and
 * a clock that runs with the flight. Only tests use this file.
 */
export interface TestFlight {
  state: DroneState;
  options: FlightOptions;
  world: FlightWorld;
  wind: Readonly<Wind>;
  /** Simulated seconds flown so far. */
  time: number;
}

type Held = Partial<
  Pick<ControlFrame, 'roll' | 'pitch' | 'yaw' | 'throttle' | 'mode' | 'connected'>
>;

export function testFlight(
  state: DroneState,
  more: { options?: Partial<FlightOptions>; world?: FlightWorld; wind?: Readonly<Wind> } = {},
): TestFlight {
  return {
    state,
    options: { ...DEFAULT_FLIGHT_OPTIONS, ...more.options },
    world: more.world ?? FLAT_WORLD,
    wind: more.wind ?? CALM,
    time: 0,
  };
}

/** A hover `height` above level ground at `x`, `z`, with the home point at the origin. */
export function hoverAwayFromHome(x: number, z: number, height: number): DroneState {
  const state = createFlyingState(height, { x, z });
  state.homeX = 0;
  state.homeZ = 0;
  state.homeY = 0;
  return state;
}

/**
 * Flies for `seconds`, or until `until` says so, with the sticks held where given.
 * `watch` is called after every step.
 */
export function flyFor(
  flight: TestFlight,
  seconds: number,
  held: Held = {},
  more: { until?: (state: DroneState) => boolean; watch?: (state: DroneState) => void } = {},
): TestFlight {
  const frame: ControlFrame = { ...neutralFrame(0, 'N', true), ...held };
  const steps = Math.round(seconds / SIM_DT);
  for (let i = 0; i < steps; i++) {
    flight.time += SIM_DT;
    stepDrone(flight.state, frame, SIM_DT, flight.options, flight.world, flight.time, flight.wind);
    more.watch?.(flight.state);
    if (more.until?.(flight.state)) {
      break;
    }
  }
  return flight;
}

/** Presses a button for one step and lets it go for the next. */
export function press(flight: TestFlight, button: ButtonId): TestFlight {
  const down: ControlFrame = {
    ...neutralFrame(0, 'N', true),
    buttons: { ...noButtonsPressed(), [button]: true },
  };
  for (const frame of [down, neutralFrame(0, 'N', true)]) {
    flight.time += SIM_DT;
    stepDrone(flight.state, frame, SIM_DT, flight.options, flight.world, flight.time, flight.wind);
  }
  return flight;
}
