import type { AutoKind, AutoMode } from '../drone/autoFlight';
import {
  blendPose,
  copyDroneState,
  createDroneState,
  createFlyingState,
  type DronePose,
  type DroneState,
  type FlightPhase,
} from '../drone/droneState';
import { setCharge } from '../drone/battery';
import type { AvoidanceMode } from '../drone/obstacleSensing';
import {
  batteryEvents,
  type FlightEvent,
  autoEvents,
  limitEvents,
  obstacleEvents,
  phaseEvents,
  signalEvents,
  windEvents,
} from '../drone/flightEvents';
import { checkedFlightOptions, type FlightOptions, stepDrone } from '../drone/flightModel';
import type { FailsafeAction } from '../drone/signal';
import type { ControlFrame, FlightMode } from '../input/types';
import { CALM, type Wind } from '../sky/wind';
import { FLAT_WORLD, type FlightWorld } from '../world/collision';

/** Everything the simulation knows at one moment. For now that is the aircraft. */
export type SimState = DroneState;

/** Events nobody collects are dropped, oldest first, beyond this many. */
const MAX_PENDING_EVENTS = 64;

/**
 * The simulated world. It only changes inside `step`, by a fixed amount of time and from
 * the controls it is given, so the same sequence of steps and controls always produces
 * the same flight.
 *
 * What happens on the way (take-off, landing, a mode change, ...) is reported as flight
 * events. They are a report for the pilot's display and never influence the flight.
 */
export class Simulation {
  private readonly previous: DroneState = createDroneState();
  private readonly current: DroneState = createDroneState();
  private readonly blended: DronePose = {
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    pitch: 0,
    roll: 0,
    gimbalTilt: 0,
  };
  private readonly options: FlightOptions;
  private flightWorld: FlightWorld = FLAT_WORLD;
  /** The wind of the weather. Still air until one is set. */
  wind: Readonly<Wind> = CALM;
  private readonly pending: FlightEvent[] = [];
  /** Flight mode and connection in the previous step; null before the first step. */
  private lastMode: FlightMode | null = null;
  private lastConnected: boolean | null = null;

  /** The automatic flight asked for since the last step. */
  private autoAsked: AutoMode = 'none';

  /** The return height the pilot asked for; the height limit may hold it lower. */
  private wantedReturnAltitude: number;

  constructor(options: Partial<FlightOptions> = {}) {
    this.options = checkedFlightOptions(options);
    this.wantedReturnAltitude = checkedFlightOptions({
      returnAltitude: options.returnAltitude,
    }).returnAltitude;
    setCharge(this.current, this.options.startBattery);
    copyDroneState(this.previous, this.current);
  }

  /** What was chosen for this flight: battery drain, return height and the like. */
  get flightOptions(): Readonly<FlightOptions> {
    return this.options;
  }

  /** What the aircraft does about obstacles from now on: nothing, brake, or go round. */
  setAvoidance(mode: AvoidanceMode): void {
    this.options.avoidance = checkedFlightOptions({ avoidance: mode }).avoidance;
  }

  /**
   * How many times faster than the real one the battery runs down from now on; 0: it
   * never does.
   */
  setDrain(times: number): void {
    this.options.drain = checkedFlightOptions({ drain: times }).drain;
  }

  /**
   * How high above home the aircraft may be flown from now on, in metres; Infinity: no
   * limit. A return to home plans no higher than that.
   */
  setMaxHeight(metres: number): void {
    const checked = checkedFlightOptions({ ...this.options, maxHeight: metres });
    this.options.maxHeight = checked.maxHeight;
    this.options.returnAltitude = Math.min(this.wantedReturnAltitude, checked.maxHeight);
  }

  /**
   * The height above home a return to home climbs to from now on, in metres. The height
   * limit may hold it lower.
   */
  setReturnAltitude(metres: number): void {
    this.wantedReturnAltitude = checkedFlightOptions({ returnAltitude: metres }).returnAltitude;
    this.options.returnAltitude = Math.min(this.wantedReturnAltitude, this.options.maxHeight);
  }

  /** What the aircraft does from now on when the controller's signal is lost. */
  setFailsafe(action: FailsafeAction): void {
    this.options.failsafe = checkedFlightOptions({ failsafe: action }).failsafe;
  }

  /** Whether the camera may tilt above level from now on. */
  setGimbalUpward(allowed: boolean): void {
    this.options.gimbalUpward = allowed;
  }

  /**
   * How far the controller's signal reaches in the open from now on, in metres;
   * Infinity: it never fades and nothing blocks it.
   */
  setSignalRange(metres: number): void {
    this.options.signalRange = checkedFlightOptions({ signalRange: metres }).signalRange;
  }

  /**
   * Asks for an automatic flight (see `autoFlight.ts`): it begins with the next step if
   * the aircraft can fly it. Asking for the one it is flying stops that one.
   */
  askAuto(kind: AutoKind): void {
    this.autoAsked = kind;
  }

  /** Puts a charge into the battery, in percent; for tests and for trying things out. */
  setBattery(percent: number): void {
    setCharge(this.current, percent);
    this.previous.battery = this.current.battery;
    this.previous.batteryLevel = this.current.batteryLevel;
  }

  /**
   * Advance by one fixed step of `dt` seconds, flying with the given controls.
   * @param time simulated time at the end of the step, in seconds. Water and gusts move
   *   with it; a world without water, in still air, does not need it.
   */
  step(dt: number, controls: ControlFrame, time = 0): void {
    copyDroneState(this.previous, this.current);
    // Asked for between two steps; the flight uses it up in this one.
    this.current.autoAsk = this.autoAsked;
    this.autoAsked = 'none';
    stepDrone(this.current, controls, dt, this.options, this.flightWorld, time, this.wind);
    const backAtStart = this.previous.phase === 'crashed' && this.current.phase !== 'crashed';
    this.report(controls);
    if (backAtStart) {
      // The aircraft was put back at the start: it must not be drawn half-way there.
      copyDroneState(this.previous, this.current);
    }
  }

  /** The world the aircraft flies in: where the ground is, what is solid, where it starts. */
  get world(): FlightWorld {
    return this.flightWorld;
  }

  /** Changes the world and puts the aircraft at its start, motors off. */
  setWorld(world: FlightWorld): void {
    this.flightWorld = world;
    this.reset();
  }

  /**
   * Hands every flight event since the last call to `handler`, oldest first, and forgets
   * them. Call it after each step to know in which step something happened.
   */
  drainEvents(handler: (event: FlightEvent) => void): void {
    if (this.pending.length === 0) {
      return;
    }
    const events = this.pending.splice(0);
    for (const event of events) {
      handler(event);
    }
  }

  /** The current state itself, for reading only. Use `snapshot` for a copy to keep. */
  get state(): Readonly<SimState> {
    return this.current;
  }

  /**
   * Where to draw the aircraft, blended between the previous step (alpha 0) and the
   * current one (alpha 1). Does not change the simulation. The returned object is reused
   * on the next call, so read it and do not keep it.
   */
  interpolate(alpha: number): Readonly<DronePose> {
    return blendPose(this.blended, this.previous, this.current, alpha);
  }

  /** A copy of the current state, safe to keep and compare. */
  snapshot(): SimState {
    return { ...this.current };
  }

  /** What the aircraft is doing right now. */
  get phase(): FlightPhase {
    return this.current.phase;
  }

  /**
   * Puts the aircraft back at the start of the world: on the ground with the motors off
   * and a fresh battery.
   * @param height if given, start hovering this many metres above the start instead
   * @param spot if given, another spot than the start of the world; for tests that need
   *   the aircraft somewhere far off
   */
  reset(height?: number, spot?: { x: number; z: number }): void {
    const { spawn } = this.flightWorld;
    const x = spot?.x ?? spawn.x;
    const z = spot?.z ?? spawn.z;
    let ground = this.flightWorld.heightAt(x, z);
    if (height !== undefined) {
      // Over water, "above the ground" is above the water: its bed may be far below.
      ground = Math.max(ground, this.flightWorld.waterAt?.(x, z, 0) ?? -Infinity);
    }
    const place = { x, z, heading: spawn.heading, ground, battery: this.options.startBattery };
    const start = height === undefined ? createDroneState(place) : createFlyingState(height, place);
    copyDroneState(this.current, start);
    copyDroneState(this.previous, start);
    this.pending.length = 0;
    this.autoAsked = 'none';
    this.lastMode = null;
    this.lastConnected = null;
  }

  /** Notes what happened in the step that has just run. */
  private report(controls: ControlFrame): void {
    if (this.lastConnected !== null && controls.connected !== this.lastConnected) {
      this.pending.push({ type: controls.connected ? 'controlRestored' : 'controlLost' });
    }
    this.lastConnected = controls.connected;

    if (this.lastMode !== null && controls.mode !== this.lastMode) {
      this.pending.push({ type: 'modeChanged', mode: controls.mode });
    }
    this.lastMode = controls.mode;

    for (const type of phaseEvents(this.previous, this.current)) {
      this.pending.push({ type });
    }
    for (const type of windEvents(this.previous, this.current)) {
      this.pending.push({ type });
    }
    for (const type of batteryEvents(this.previous, this.current)) {
      this.pending.push({ type });
    }
    for (const type of obstacleEvents(this.previous, this.current)) {
      this.pending.push({ type });
    }
    for (const event of signalEvents(this.previous, this.current)) {
      this.pending.push(event);
    }
    for (const type of limitEvents(this.previous, this.current)) {
      const limit = type === 'heightLimit' ? this.options.maxHeight : this.options.maxDistance;
      this.pending.push({ type, limit });
    }
    for (const event of autoEvents(this.previous, this.current)) {
      this.pending.push(event);
    }
    if (this.pending.length > MAX_PENDING_EVENTS) {
      this.pending.splice(0, this.pending.length - MAX_PENDING_EVENTS);
    }
  }
}
