import {
  type DronePose,
  type DroneState,
  FLIGHT_PHASES,
  type FlightPhase,
  motorsRunning,
} from '../drone/droneState';
import { WEATHER_IDS, type WeatherId } from '../sky/weather';
import { ENV_IDS, type EnvId } from '../world/environment';

/**
 * A flight written down: where the aircraft was, ten times a second, from the moment the
 * motors started until they stopped. Plain numbers, so it can be kept in the browser,
 * saved as a file, read again and played back.
 *
 * Writing a flight down reads the aircraft's state and never changes the flight.
 */

/** The numbers of the flight log; none is DJI's. */
export const LOG_CHOSEN = {
  /** A point is written down every this many steps of the simulation (120 a second). */
  everySteps: 12,
  /** A flight is written down for at most this long, in seconds; then it is closed. */
  mostSeconds: 45 * 60,
  /** A flight shorter than this, in seconds, is not worth keeping. */
  leastSeconds: 2,
  /** How many flights the log holds; the oldest goes when one more comes. */
  mostFlights: 30,
  /** How much of the browser's storage the kept flights may fill, in characters. */
  storageBudget: 2_500_000,
} as const;

/** The same numbers, as a test may set them. */
export type LogTuning = Record<keyof typeof LOG_CHOSEN, number>;

/** How a flight ended. */
export const FLIGHT_ENDS = ['landed', 'crashed', 'reset', 'full'] as const;
export type FlightEnd = (typeof FLIGHT_ENDS)[number];

/** What one point of a flight holds, in this order. Angles are radians. */
export const SAMPLE_FIELDS = [
  't',
  'x',
  'y',
  'z',
  'heading',
  'pitch',
  'roll',
  'gimbal',
  'speed',
  'battery',
  'phase',
] as const;
export type Sample = number[];
const FIELDS = SAMPLE_FIELDS.length;
const [T, X, Y, Z, HEADING, PITCH, ROLL, GIMBAL, SPEED, BATTERY, PHASE] = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
] as const;

/** The flight in a few numbers: what the log shows in its list. */
export interface FlightSummary {
  /** Told apart by this; made from the moment the flight began. */
  id: string;
  /** When the flight began, by the real clock (ISO 8601). */
  startedAt: string;
  place: EnvId;
  /** The seed of the place: generated land is different for every seed. */
  seed: number;
  /**
   * The training mission that was flown, in flights of version 1.1 and before. This
   * version has none and writes null, so that its files can be read wherever theirs can.
   */
  mission: string | null;
  /** How long the motors ran, in seconds. */
  seconds: number;
  /** The way flown, in metres, up and down included. */
  distance: number;
  /** The greatest height above the home point, in metres. */
  maxHeight: number;
  /** The greatest speed over the ground, in m/s. */
  maxSpeed: number;
  /** The greatest distance from the home point, level, in metres. */
  farthest: number;
  end: FlightEnd;
}

export interface FlightRecording {
  version: 1;
  summary: FlightSummary;
  /** The hour of the day when the flight began, 0 to 24, and the weather. */
  hour: number;
  weather: WeatherId;
  /** Where the motors were started. */
  home: { x: number; y: number; z: number };
  /** The simulated time of the first point: what floats is where it was then. */
  startTime: number;
  /** The points, oldest first; see `SAMPLE_FIELDS`. */
  samples: Sample[];
}

/** What the recorder has to be told about the flight that begins. */
export interface RecordingContext {
  place: EnvId;
  seed: number;
  hour: number;
  weather: WeatherId;
}

const round = (value: number, digits: number): number => {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
};

function sampleOf(state: DroneState, seconds: number): Sample {
  return [
    round(seconds, 3),
    round(state.x, 2),
    round(state.y, 2),
    round(state.z, 2),
    round(state.heading, 4),
    round(state.pitch, 4),
    round(state.roll, 4),
    round(state.gimbalTilt, 4),
    round(Math.hypot(state.vx, state.vz), 2),
    round(state.battery, 1),
    FLIGHT_PHASES.indexOf(state.phase),
  ];
}

/**
 * Writes flights down. It is told the aircraft's state after every step of the
 * simulation; a flight begins when the motors start and is handed to `finished` when
 * they stop, when the aircraft is put back at the start, or when it has run too long.
 */
export class FlightRecorder {
  private current: FlightRecording | null = null;
  private seconds = 0;
  private sinceSample = 0;
  private flown = false;
  private crashed = false;
  private last = { x: 0, y: 0, z: 0 };
  private sequence = 0;

  constructor(
    private readonly context: () => RecordingContext,
    private readonly finished: (recording: FlightRecording) => void,
    private readonly now: () => Date = () => new Date(),
    private readonly tuning: LogTuning = LOG_CHOSEN,
  ) {}

  /** True while a flight is being written down. */
  get recording(): boolean {
    return this.current !== null;
  }

  /** The points of the flight that is being written down; none between flights. */
  get track(): readonly Sample[] {
    return this.current?.samples ?? NO_SAMPLES;
  }

  /** How long the flight that is being written down has run, in seconds. */
  get runningSeconds(): number {
    return this.current ? this.seconds : 0;
  }

  /**
   * Looks at the aircraft after a step of the simulation.
   * @param simTime simulated time at the end of that step, in seconds
   */
  step(state: Readonly<DroneState>, dt: number, simTime: number): void {
    if (!this.current) {
      if (motorsRunning(state.phase)) {
        this.begin(state, simTime);
      }
      return;
    }
    const recording = this.current;
    // Motors cut in the air: the fall belongs to the flight, which ends on the ground.
    if (state.phase === 'motorsOff' && (state.onGround || this.crashed)) {
      // After a crash the aircraft is put back at the start: that jump is not flown.
      if (!this.crashed) {
        this.addSample(state, this.seconds + dt);
      }
      this.close(this.crashed ? 'crashed' : 'landed');
      return;
    }
    this.seconds += dt;
    this.crashed ||= state.phase === 'crashed';
    this.flown ||= !state.onGround;

    const summary = recording.summary;
    summary.distance += Math.hypot(
      state.x - this.last.x,
      state.y - this.last.y,
      state.z - this.last.z,
    );
    this.last.x = state.x;
    this.last.y = state.y;
    this.last.z = state.z;
    summary.maxHeight = Math.max(summary.maxHeight, state.y - recording.home.y);
    summary.maxSpeed = Math.max(summary.maxSpeed, Math.hypot(state.vx, state.vz));
    summary.farthest = Math.max(
      summary.farthest,
      Math.hypot(state.x - recording.home.x, state.z - recording.home.z),
    );

    this.sinceSample += 1;
    if (this.sinceSample >= this.tuning.everySteps) {
      this.addSample(state, this.seconds);
    }
    if (this.seconds >= this.tuning.mostSeconds) {
      this.close('full');
    }
  }

  /**
   * Closes the flight that is being written down, if any: the aircraft was put back at
   * the start, or the place is left.
   */
  finish(end: FlightEnd = 'reset'): void {
    if (this.current) {
      this.close(this.crashed ? 'crashed' : end);
    }
  }

  private begin(state: Readonly<DroneState>, simTime: number): void {
    const context = this.context();
    const started = this.now();
    this.sequence += 1;
    this.current = {
      version: 1,
      summary: {
        id: `${started.getTime().toString(36)}-${this.sequence.toString(36)}`,
        startedAt: started.toISOString(),
        place: context.place,
        seed: context.seed,
        mission: null,
        seconds: 0,
        distance: 0,
        maxHeight: 0,
        maxSpeed: 0,
        farthest: 0,
        end: 'landed',
      },
      hour: round(context.hour, 3),
      weather: context.weather,
      home: state.homeSet
        ? { x: round(state.homeX, 2), y: round(state.homeY, 2), z: round(state.homeZ, 2) }
        : { x: round(state.x, 2), y: round(state.y, 2), z: round(state.z, 2) },
      startTime: round(simTime, 4),
      samples: [],
    };
    this.seconds = 0;
    this.flown = !state.onGround;
    this.crashed = false;
    this.last = { x: state.x, y: state.y, z: state.z };
    this.addSample(state, 0);
  }

  private addSample(state: Readonly<DroneState>, seconds: number): void {
    this.current?.samples.push(sampleOf(state, seconds));
    this.sinceSample = 0;
  }

  private close(end: FlightEnd): void {
    const recording = this.current;
    this.current = null;
    if (!recording) {
      return;
    }
    const summary = recording.summary;
    const lastSample = recording.samples[recording.samples.length - 1];
    summary.seconds = round(lastSample?.[T] ?? 0, 2);
    summary.distance = round(summary.distance, 1);
    summary.maxHeight = round(Math.max(0, summary.maxHeight), 1);
    summary.maxSpeed = round(summary.maxSpeed, 1);
    summary.farthest = round(summary.farthest, 1);
    summary.end = end;
    // Motors that only ran on the ground, or for a moment, are not a flight.
    if (this.flown && summary.seconds >= this.tuning.leastSeconds && recording.samples.length > 1) {
      this.finished(recording);
    }
  }
}

const NO_SAMPLES: readonly Sample[] = [];

/** How long a recording is, in seconds. */
export function durationOf(recording: FlightRecording): number {
  return recording.samples[recording.samples.length - 1]?.[T] ?? 0;
}

/** The aircraft at a moment of a recording. */
export interface ReplayFrame extends DronePose {
  /** Seconds since the flight began. */
  time: number;
  /** The simulated time of that moment: what floats and what waves is where it was. */
  simTime: number;
  phase: FlightPhase;
  /** Speed over the ground in m/s, and the charge in percent. */
  speed: number;
  battery: number;
  /** Metres above the home point, and level metres from it. */
  height: number;
  fromHome: number;
}

export function createReplayFrame(): ReplayFrame {
  return {
    time: 0,
    simTime: 0,
    phase: 'motorsOff',
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    pitch: 0,
    roll: 0,
    gimbalTilt: 0,
    speed: 0,
    battery: 0,
    height: 0,
    fromHome: 0,
  };
}

/**
 * The aircraft at `time` seconds into a recording, between the two points written down
 * round that moment. Before the first point it is the first, after the last the last.
 */
export function frameAt(recording: FlightRecording, time: number, out: ReplayFrame): ReplayFrame {
  const samples = recording.samples;
  const lastIndex = samples.length - 1;
  // The last point at or before the moment.
  let low = 0;
  let high = lastIndex;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if ((samples[middle]?.[T] ?? Infinity) <= time) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  const a = samples[low] ?? [];
  const b = samples[Math.min(low + 1, lastIndex)] ?? a;
  const ta = a[T] ?? 0;
  const tb = b[T] ?? ta;
  const share = tb > ta ? Math.min(1, Math.max(0, (time - ta) / (tb - ta))) : 0;
  const mix = (field: number): number => {
    const from = a[field] ?? 0;
    return from + ((b[field] ?? from) - from) * share;
  };
  out.time = Math.min(Math.max(time, samples[0]?.[T] ?? 0), samples[lastIndex]?.[T] ?? 0);
  out.simTime = recording.startTime + out.time;
  out.phase = FLIGHT_PHASES[a[PHASE] ?? 0] ?? 'motorsOff';
  out.x = mix(X);
  out.y = mix(Y);
  out.z = mix(Z);
  out.heading = mix(HEADING);
  out.pitch = mix(PITCH);
  out.roll = mix(ROLL);
  out.gimbalTilt = mix(GIMBAL);
  out.speed = mix(SPEED);
  out.battery = mix(BATTERY);
  out.height = out.y - recording.home.y;
  out.fromHome = Math.hypot(out.x - recording.home.x, out.z - recording.home.z);
  return out;
}

// ---- Files --------------------------------------------------------------------------------

/** What a saved flight file says about itself, so another file is not taken for one. */
const FILE_MARK = { app: 'air2s-sim', kind: 'flight' } as const;
/** A file with more points than this is not a flight of ours. */
const MOST_SAMPLES = Math.ceil((LOG_CHOSEN.mostSeconds * 120) / LOG_CHOSEN.everySteps) + 16;

/** The flight as the text of a file that `parseRecording` reads again. */
export function recordingToJson(recording: FlightRecording): string {
  return JSON.stringify({ ...FILE_MARK, ...recording });
}

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseSummary(value: unknown): FlightSummary | null {
  if (!isRecord(value)) {
    return null;
  }
  const { id, startedAt, place, seed, mission, seconds, distance, maxHeight, maxSpeed, farthest } =
    value;
  const end = value.end;
  if (
    typeof id !== 'string' ||
    id.length === 0 ||
    id.length > 64 ||
    typeof startedAt !== 'string' ||
    Number.isNaN(Date.parse(startedAt)) ||
    !ENV_IDS.includes(place as EnvId) ||
    !isNumber(seed) ||
    !(mission === null || (typeof mission === 'string' && mission.length <= 64)) ||
    !isNumber(seconds) ||
    !isNumber(distance) ||
    !isNumber(maxHeight) ||
    !isNumber(maxSpeed) ||
    !isNumber(farthest) ||
    !FLIGHT_ENDS.includes(end as FlightEnd)
  ) {
    return null;
  }
  return {
    id,
    startedAt,
    place: place as EnvId,
    seed,
    mission,
    seconds,
    distance,
    maxHeight,
    maxSpeed,
    farthest,
    end: end as FlightEnd,
  };
}

/** A summary read back from the browser's storage, or null if it is not one. */
export function parseFlightSummary(value: unknown): FlightSummary | null {
  return parseSummary(value);
}

/**
 * Reads a flight from what a file or the browser's storage held. Null when it is not a
 * flight of this simulator, or is damaged: nothing half-read is ever played back.
 */
export function parseRecording(value: unknown): FlightRecording | null {
  if (!isRecord(value) || value.version !== 1) {
    return null;
  }
  const summary = parseSummary(value.summary);
  const { hour, weather, home, startTime, samples } = value;
  if (
    !summary ||
    !isNumber(hour) ||
    !WEATHER_IDS.includes(weather as WeatherId) ||
    !isRecord(home) ||
    !isNumber(home.x) ||
    !isNumber(home.y) ||
    !isNumber(home.z) ||
    !isNumber(startTime) ||
    !Array.isArray(samples) ||
    samples.length < 2 ||
    samples.length > MOST_SAMPLES
  ) {
    return null;
  }
  const points: Sample[] = [];
  let before = -Infinity;
  for (const sample of samples as unknown[]) {
    if (!Array.isArray(sample) || sample.length !== FIELDS || !sample.every(isNumber)) {
      return null;
    }
    const point = sample;
    const time = point[T] ?? NaN;
    const phase = point[PHASE] ?? -1;
    if (
      !(time > before) ||
      !Number.isInteger(phase) ||
      phase < 0 ||
      phase >= FLIGHT_PHASES.length
    ) {
      return null;
    }
    before = time;
    points.push([...point]);
  }
  if ((points[0]?.[T] ?? -1) < 0) {
    return null;
  }
  return {
    version: 1,
    summary,
    hour: ((hour % 24) + 24) % 24,
    weather: weather as WeatherId,
    home: { x: home.x, y: home.y, z: home.z },
    startTime,
    samples: points,
  };
}

/** Reads the text of a flight file; null when it is not one. */
export function parseRecordingText(text: string): FlightRecording | null {
  try {
    const value: unknown = JSON.parse(text);
    if (!isRecord(value) || value.app !== FILE_MARK.app || value.kind !== FILE_MARK.kind) {
      return null;
    }
    return parseRecording(value);
  } catch {
    return null;
  }
}

const DEGREES = 180 / Math.PI;
const CSV_HEADER =
  'time_s,east_m,north_m,height_m,heading_deg,pitch_deg,roll_deg,camera_tilt_deg,' +
  'speed_m_s,battery_percent,phase';

/**
 * The flight as a table for a spreadsheet: one line for every point. East and north are
 * metres from the home point, the height is above it, the heading is 0 to 360° from north.
 */
export function recordingToCsv(recording: FlightRecording): string {
  const lines = [CSV_HEADER];
  const { home } = recording;
  for (const sample of recording.samples) {
    const heading = ((((sample[HEADING] ?? 0) * DEGREES) % 360) + 360) % 360;
    lines.push(
      [
        (sample[T] ?? 0).toFixed(2),
        ((sample[X] ?? 0) - home.x).toFixed(2),
        // North is −Z.
        (home.z - (sample[Z] ?? 0)).toFixed(2),
        ((sample[Y] ?? 0) - home.y).toFixed(2),
        heading.toFixed(1),
        ((sample[PITCH] ?? 0) * DEGREES).toFixed(1),
        ((sample[ROLL] ?? 0) * DEGREES).toFixed(1),
        ((sample[GIMBAL] ?? 0) * DEGREES).toFixed(1),
        (sample[SPEED] ?? 0).toFixed(2),
        (sample[BATTERY] ?? 0).toFixed(1),
        FLIGHT_PHASES[sample[PHASE] ?? 0] ?? '',
      ].join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

const two = (value: number): string => String(value).padStart(2, '0');

/** The name of a saved flight: `Air2S-flight-20261218-153012.json`. */
export function flightFileName(summary: FlightSummary, extension: 'json' | 'csv'): string {
  const began = new Date(summary.startedAt);
  const day = `${began.getFullYear()}${two(began.getMonth() + 1)}${two(began.getDate())}`;
  const time = `${two(began.getHours())}${two(began.getMinutes())}${two(began.getSeconds())}`;
  return `Air2S-flight-${day}-${time}.${extension}`;
}

/** Where the points of a track are, for whoever draws it: x and z of every point. */
export function trackPoint(
  sample: Sample,
  out: { x: number; z: number },
): { x: number; z: number } {
  out.x = sample[X] ?? 0;
  out.z = sample[Z] ?? 0;
  return out;
}

/** How many points of a recording lie at or before `time` seconds into it. */
export function pointsUntil(recording: FlightRecording, time: number): number {
  const samples = recording.samples;
  let low = 0;
  let high = samples.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((samples[middle]?.[T] ?? Infinity) <= time) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
}
