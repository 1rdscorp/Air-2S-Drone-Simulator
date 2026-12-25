import { describe, expect, it } from 'vitest';
import { SIM_DT } from '../core/gameLoop';
import { createDroneState, createFlyingState, type DroneState } from '../drone/droneState';
import { flyFor, press, testFlight } from '../drone/flightTestKit';
import {
  createReplayFrame,
  durationOf,
  flightFileName,
  FlightRecorder,
  type FlightRecording,
  frameAt,
  LOG_CHOSEN,
  parseRecording,
  parseRecordingText,
  pointsUntil,
  type RecordingContext,
  recordingToCsv,
  recordingToJson,
  SAMPLE_FIELDS,
} from './flightRecording';
import { madeUpFlight } from './logTestKit';

const CONTEXT: RecordingContext = {
  place: 'beach',
  seed: 7,
  hour: 17.5,
  weather: 'hazy',
};
const STARTED = new Date('2026-12-18T15:30:12.000Z');

function recorder(tuning = LOG_CHOSEN): { flights: FlightRecording[]; recorder: FlightRecorder } {
  const flights: FlightRecording[] = [];
  return {
    flights,
    recorder: new FlightRecorder(
      () => CONTEXT,
      (flight) => flights.push(flight),
      () => STARTED,
      tuning,
    ),
  };
}

/** Steps the recorder as the app does: after every step of a made-up state. */
function run(
  recording: FlightRecorder,
  state: DroneState,
  seconds: number,
  change: (state: DroneState, dt: number) => void = () => undefined,
  from = 0,
): number {
  const steps = Math.round(seconds / SIM_DT);
  let time = from;
  for (let i = 0; i < steps; i += 1) {
    change(state, SIM_DT);
    time += SIM_DT;
    recording.step(state, SIM_DT, time);
  }
  return time;
}

describe('writing a flight down', () => {
  it('writes nothing while the motors are off', () => {
    const { flights, recorder: log } = recorder();
    run(log, createDroneState(), 5);
    expect(log.recording).toBe(false);
    expect(log.track).toHaveLength(0);
    log.finish();
    expect(flights).toHaveLength(0);
  });

  it('writes a real flight down from the take-off to the landing', () => {
    const { flights, recorder: log } = recorder();
    const flight = testFlight(createDroneState());
    const watch = (state: DroneState): void => {
      log.step(state, SIM_DT, flight.time);
    };
    press(flight, 'takeoffLand');
    flyFor(flight, 6, {}, { watch });
    expect(flight.state.phase).toBe('flying');
    expect(log.recording).toBe(true);
    flyFor(flight, 8, { pitch: 1 }, { watch });
    flyFor(flight, 3, {}, { watch });
    press(flight, 'takeoffLand');
    flyFor(flight, 20, {}, { watch, until: (state) => state.phase === 'motorsOff' });
    // One more step: the recorder sees the motors off.
    flyFor(flight, SIM_DT, {}, { watch });
    expect(log.recording).toBe(false);
    expect(flights).toHaveLength(1);

    const [recording] = flights;
    const summary = recording?.summary;
    expect(summary).toMatchObject({
      place: 'beach',
      seed: 7,
      mission: null,
      startedAt: STARTED.toISOString(),
      end: 'landed',
    });
    expect(recording).toMatchObject({ version: 1, hour: 17.5, weather: 'hazy' });
    expect(recording?.home).toEqual({ x: 0, y: 0, z: 0 });
    expect(summary?.seconds).toBeGreaterThan(17);
    expect(summary?.seconds).toBeLessThan(40);
    // Flown north for eight seconds in Normal mode: tens of metres, and back down again.
    expect(summary?.farthest).toBeGreaterThan(40);
    expect(summary?.distance).toBeGreaterThan(summary?.farthest ?? Infinity);
    expect(summary?.maxHeight).toBeGreaterThan(1);
    expect(summary?.maxHeight).toBeLessThan(3);
    expect(summary?.maxSpeed).toBeGreaterThan(8);
    expect(summary?.maxSpeed).toBeLessThan(16);

    const samples = recording?.samples ?? [];
    // A point every tenth of a second, each with every field.
    expect(samples.length).toBeGreaterThan(170);
    expect(samples.every((sample) => sample.length === SAMPLE_FIELDS.length)).toBe(true);
    expect(samples[0]?.[0]).toBe(0);
    expect(samples[1]?.[0]).toBeCloseTo(LOG_CHOSEN.everySteps * SIM_DT, 3);
    expect(samples[10]?.[0]).toBeCloseTo(1, 2);
    // It ends where the aircraft came down, north of the home point.
    const last = samples[samples.length - 1] ?? [];
    expect(last[3]).toBeLessThan(-40);
    expect(last[2]).toBeCloseTo(0, 1);
  });

  it('begins with the aircraft already in the air when a flight starts in a hover', () => {
    const { flights, recorder: log } = recorder();
    const state = createFlyingState(20, { x: 30, z: -40 });
    const end = run(log, state, 3);
    expect(log.recording).toBe(true);
    expect(log.runningSeconds).toBeCloseTo(3 - SIM_DT, 2);
    log.finish('reset');
    expect(flights[0]?.summary.end).toBe('reset');
    expect(flights[0]?.startTime).toBeCloseTo(SIM_DT, 4);
    expect(flights[0]?.samples[0]?.slice(1, 4)).toEqual([30, 20, -40]);
    expect(end).toBeCloseTo(3, 6);
  });

  it('does not keep motors that only ran on the ground', () => {
    const { flights, recorder: log } = recorder();
    const state = createDroneState();
    state.phase = 'idle';
    run(log, state, 10);
    state.phase = 'motorsOff';
    run(log, state, 1);
    expect(flights).toHaveLength(0);
  });

  it('does not keep a flight of a moment', () => {
    const { flights, recorder: log } = recorder();
    run(log, createFlyingState(5), LOG_CHOSEN.leastSeconds - 0.5);
    log.finish();
    expect(flights).toHaveLength(0);
  });

  it('ends a crashed flight where it fell, not where the aircraft is put back', () => {
    const { flights, recorder: log } = recorder();
    const state = createFlyingState(30, { x: 200, z: 100 });
    run(log, state, 4);
    state.phase = 'crashed';
    run(log, state, 3, (crashing) => {
      crashing.y = Math.max(0, crashing.y - 0.2);
    });
    // Put back at the start, motors off.
    Object.assign(state, createDroneState());
    run(log, state, 1);
    const [recording] = flights;
    expect(recording?.summary.end).toBe('crashed');
    const last = recording?.samples[recording.samples.length - 1] ?? [];
    expect(last[1]).toBe(200);
    expect(last[3]).toBe(100);
    expect(last[2]).toBe(0);
  });

  it('goes on through a fall with the motors cut, and calls its end a crash', () => {
    const { flights, recorder: log } = recorder();
    const state = createFlyingState(30);
    run(log, state, 4);
    // The motors are cut in the air.
    state.phase = 'motorsOff';
    state.onGround = false;
    run(log, state, 2, (falling) => {
      falling.y = Math.max(0, falling.y - 0.1);
    });
    expect(flights).toHaveLength(0);
    expect(log.recording).toBe(true);
    state.phase = 'crashed';
    run(log, state, 1);
    Object.assign(state, createDroneState());
    run(log, state, 1);
    expect(flights[0]?.summary.end).toBe('crashed');
    expect(flights[0]?.summary.seconds).toBeCloseTo(7, 0);
  });

  it('calls a flight that is cut off after a crash a crash', () => {
    const { flights, recorder: log } = recorder();
    const state = createFlyingState(30);
    run(log, state, 4);
    state.phase = 'crashed';
    run(log, state, 1);
    log.finish('reset');
    expect(flights[0]?.summary.end).toBe('crashed');
  });

  it('closes a flight that runs longer than the log holds, and begins the next', () => {
    const { flights, recorder: log } = recorder({ ...LOG_CHOSEN, mostSeconds: 5 });
    const state = createFlyingState(10);
    run(log, state, 12);
    expect(flights.map((flight) => flight.summary.end)).toEqual(['full', 'full']);
    expect(flights[0]?.summary.seconds).toBeCloseTo(5, 1);
    expect(flights[0]?.summary.id).not.toBe(flights[1]?.summary.id);
    expect(log.recording).toBe(true);
  });

  it('measures the way flown, the height and the distance from home', () => {
    const { flights, recorder: log } = recorder();
    const state = createFlyingState(10);
    state.homeY = 0;
    run(log, state, 10, (moving, dt) => {
      moving.vx = 4;
      moving.vy = 3;
      moving.x += 4 * dt;
      moving.y += 3 * dt;
    });
    log.finish();
    expect(flights[0]?.summary).toMatchObject({ maxSpeed: 4, end: 'reset' });
    expect(flights[0]?.summary.distance).toBeCloseTo(50, 0);
    expect(flights[0]?.summary.farthest).toBeCloseTo(40, 0);
    expect(flights[0]?.summary.maxHeight).toBeCloseTo(40, 0);
  });
});

describe('the aircraft at a moment of a recording', () => {
  const flight = madeUpFlight('a', 10);
  const frame = createReplayFrame();

  it('is half-way between the two points round that moment', () => {
    frameAt(flight, 3.25, frame);
    expect(frame.time).toBe(3.25);
    expect(frame.z).toBeCloseTo(-16.25, 6);
    expect(frame.y).toBeCloseTo(3.25, 6);
    expect(frame.simTime).toBeCloseTo(7.25, 6);
    expect(frame.height).toBeCloseTo(3.25, 6);
    expect(frame.fromHome).toBeCloseTo(16.25, 6);
    expect(frame.speed).toBe(5);
    expect(frame.gimbalTilt).toBe(-0.5);
    expect(frame.phase).toBe('flying');
  });

  it('is the first point before the start and the last after the end', () => {
    expect(frameAt(flight, -4, frame)).toMatchObject({ time: 0, z: 0, y: 0 });
    expect(frameAt(flight, 99, frame)).toMatchObject({ time: 10, z: -50, y: 10 });
    expect(durationOf(flight)).toBe(10);
  });

  it('has the phase of the point before it', () => {
    const landing = madeUpFlight('b', 2);
    const last = landing.samples[landing.samples.length - 1];
    if (last) {
      last[10] = 0;
    }
    expect(frameAt(landing, 1.95, frame).phase).toBe('flying');
    expect(frameAt(landing, 2, frame).phase).toBe('motorsOff');
  });

  it('counts the points that lie behind a moment', () => {
    expect(pointsUntil(flight, -1)).toBe(0);
    expect(pointsUntil(flight, 0)).toBe(1);
    expect(pointsUntil(flight, 0.95)).toBe(10);
    expect(pointsUntil(flight, 1)).toBe(11);
    expect(pointsUntil(flight, 500)).toBe(101);
  });
});

describe('a flight as a file', () => {
  const flight = madeUpFlight('a', 3);

  it('is read again exactly as it was saved', () => {
    expect(parseRecordingText(recordingToJson(flight))).toEqual(flight);
  });

  it('is still read when it was flown in a training mission of an earlier version', () => {
    const old = { ...flight, summary: { ...flight.summary, mission: 'pier' } };

    expect(parseRecordingText(recordingToJson(old))).toEqual(old);
  });

  it('is not taken from a file of something else', () => {
    expect(parseRecordingText('not a file of ours')).toBeNull();
    expect(parseRecordingText('{"hello": 1}')).toBeNull();
    expect(parseRecordingText(JSON.stringify(flight))).toBeNull();
    expect(parseRecordingText(JSON.stringify({ app: 'air2s-sim', kind: 'flight' }))).toBeNull();
  });

  const damaged = (change: (flight: FlightRecording) => void): unknown => {
    const copy = JSON.parse(JSON.stringify(flight)) as FlightRecording;
    change(copy);
    return copy;
  };

  it.each([
    ['another version', (f: FlightRecording) => Object.assign(f, { version: 2 })],
    ['a place there is not', (f: FlightRecording) => Object.assign(f.summary, { place: 'moon' })],
    ['a mission that is no name', (f: FlightRecording) => Object.assign(f.summary, { mission: 7 })],
    ['no id', (f: FlightRecording) => Object.assign(f.summary, { id: '' })],
    ['a date that is none', (f: FlightRecording) => Object.assign(f.summary, { startedAt: '?' })],
    ['an ending there is not', (f: FlightRecording) => Object.assign(f.summary, { end: 'lost' })],
    ['a weather there is not', (f: FlightRecording) => Object.assign(f, { weather: 'snow' })],
    ['no home point', (f: FlightRecording) => Object.assign(f, { home: null })],
    ['one point only', (f: FlightRecording) => (f.samples.length = 1)],
    ['a point with a field missing', (f: FlightRecording) => f.samples[2]?.pop()],
    ['a point that is not a number', (f: FlightRecording) => f.samples[2]?.splice(1, 1, NaN)],
    ['time that runs backwards', (f: FlightRecording) => f.samples[2]?.splice(0, 1, 0)],
    ['a phase there is not', (f: FlightRecording) => f.samples[2]?.splice(10, 1, 9)],
    ['a time before the start', (f: FlightRecording) => f.samples[0]?.splice(0, 1, -1)],
  ])('is not read with %s', (_name, change) => {
    // NaN does not survive JSON; it is put in after the copy is made.
    expect(parseRecording(damaged(change))).toBeNull();
  });

  it('is not read with more points than a flight can have', () => {
    const long = damaged((f) => {
      const [first] = f.samples;
      f.samples = Array.from({ length: 40_000 }, (_unused, index) => [
        index / 10,
        ...(first ?? []).slice(1),
      ]);
    });
    expect(parseRecording(long)).toBeNull();
  });

  it('brings the hour into the day', () => {
    expect(parseRecording(damaged((f) => (f.hour = 25.5)))?.hour).toBeCloseTo(1.5, 6);
  });

  it('is a table with a line for every point', () => {
    const lines = recordingToCsv(flight).trimEnd().split('\n');
    expect(lines).toHaveLength(flight.samples.length + 1);
    expect(lines[0]).toBe(
      'time_s,east_m,north_m,height_m,heading_deg,pitch_deg,roll_deg,camera_tilt_deg,' +
        'speed_m_s,battery_percent,phase',
    );
    // Two seconds in: 10 m north of home, 2 m up, the camera 28.6° down.
    expect(lines[21]).toBe('2.00,0.00,10.00,2.00,0.0,5.7,0.0,-28.6,5.00,99.8,flying');
  });

  it('gives the heading as a compass bearing, however often the aircraft has turned', () => {
    const turned = madeUpFlight('c', 1);
    turned.samples[0]?.splice(4, 1, -Math.PI / 2);
    turned.samples[1]?.splice(4, 1, 5 * Math.PI);
    const lines = recordingToCsv(turned).split('\n');
    expect(lines[1]?.split(',')[4]).toBe('270.0');
    expect(lines[2]?.split(',')[4]).toBe('180.0');
  });

  it('is named after the moment the flight began', () => {
    const began = new Date(2026, 11, 18, 9, 5, 7);
    const summary = { ...flight.summary, startedAt: began.toISOString() };
    expect(flightFileName(summary, 'json')).toBe('Air2S-flight-20261218-090507.json');
    expect(flightFileName(summary, 'csv')).toBe('Air2S-flight-20261218-090507.csv');
  });
});
