import { type DroneState, type FlightPhase, motorsRunning } from './droneState';

/**
 * Keeps the home point and the flight clock.
 *
 * Starting the motors records the spot the aircraft stands on as its home point and sets
 * the clock to zero. The clock runs for as long as the motors run, also while standing on
 * the ground, and keeps its last value after they stop.
 *
 * Return to home flies back to this point (`returnHome.ts`).
 *
 * @param phaseBefore the flight phase before this step's phase decision
 */
export function updateFlightRecord(state: DroneState, phaseBefore: FlightPhase, dt: number): void {
  const running = motorsRunning(state.phase);
  if (running && !motorsRunning(phaseBefore)) {
    state.homeSet = true;
    state.homeX = state.x;
    state.homeY = state.y;
    state.homeZ = state.z;
    state.flightSeconds = 0;
    // A new flight: the battery may ask for the return again.
    state.batteryReturnDeclined = false;
    state.returnByBattery = false;
  }
  if (running) {
    state.flightSeconds += dt;
  }
}
