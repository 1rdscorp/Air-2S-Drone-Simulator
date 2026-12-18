import {
  createReplayFrame,
  durationOf,
  type FlightRecording,
  frameAt,
  type ReplayFrame,
} from './flightRecording';

/** How fast a flight can be played back; 1 is as it was flown. */
export const REPLAY_SPEEDS = [0.25, 0.5, 1, 2, 4, 8] as const;

/** A flight is skipped back and forth in steps of this many seconds. */
export const REPLAY_SKIP_SECONDS = 5;

/**
 * Plays a written-down flight back. It is told how much real time has passed and says
 * where the aircraft was at the moment that has been reached; nothing here flies.
 */
export class Replay {
  private flight: FlightRecording | null = null;
  private at = 0;
  private readonly shown = createReplayFrame();
  playing = false;
  speed = 1;

  /** The flight that is played back, or null. */
  get recording(): FlightRecording | null {
    return this.flight;
  }

  get active(): boolean {
    return this.flight !== null;
  }

  /** Seconds into the flight. */
  get time(): number {
    return this.at;
  }

  get duration(): number {
    return this.flight ? durationOf(this.flight) : 0;
  }

  get atEnd(): boolean {
    return this.active && this.at >= this.duration;
  }

  /** Begins to play a flight from its start. */
  start(recording: FlightRecording): void {
    this.flight = recording;
    this.at = 0;
    this.speed = 1;
    this.playing = true;
  }

  stop(): void {
    this.flight = null;
    this.at = 0;
    this.playing = false;
  }

  /** Goes on by `realSeconds` of real time; at the end of the flight it stands still. */
  advance(realSeconds: number): void {
    if (!this.flight || !this.playing) {
      return;
    }
    this.at = Math.min(this.duration, this.at + Math.max(0, realSeconds) * this.speed);
    if (this.at >= this.duration) {
      this.playing = false;
    }
  }

  /** Jumps to a moment of the flight, in seconds from its start. */
  seek(time: number): void {
    this.at = Math.min(this.duration, Math.max(0, Number.isFinite(time) ? time : 0));
  }

  /** Play or stand still. Asked to play at the end, the flight begins again. */
  toggle(): void {
    if (!this.flight) {
      return;
    }
    if (!this.playing && this.atEnd) {
      this.at = 0;
    }
    this.playing = !this.playing;
  }

  /** The next slower (-1) or faster (1) speed. */
  changeSpeed(direction: 1 | -1): void {
    const index = REPLAY_SPEEDS.findIndex((speed) => speed >= this.speed);
    const next = (index < 0 ? REPLAY_SPEEDS.length - 1 : index) + direction;
    this.speed = REPLAY_SPEEDS[Math.min(REPLAY_SPEEDS.length - 1, Math.max(0, next))] ?? 1;
  }

  /**
   * The aircraft at the moment that has been reached, or null when nothing is played.
   * The object is used again for the next call: read it, do not keep it.
   */
  frame(): ReplayFrame | null {
    return this.flight ? frameAt(this.flight, this.at, this.shown) : null;
  }
}

/** "1×", "0.5×": a speed of the replay in words. */
export function formatReplaySpeed(speed: number): string {
  return `${speed}×`;
}
