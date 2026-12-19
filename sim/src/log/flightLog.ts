import type { MappingStorage } from '../input/joystickStorage';
import {
  type FlightRecording,
  type FlightSummary,
  LOG_CHOSEN,
  type LogTuning,
  parseFlightSummary,
  parseRecording,
} from './flightRecording';

/** Where the list of flights is kept in the browser, and before what every flight's key begins. */
export const LOG_STORAGE_KEY = 'air2s-sim.flightlog';
export const FLIGHT_STORAGE_PREFIX = 'air2s-sim.flight.';

/** A flight in the log: its numbers, and whether its points are still there to play back. */
export interface LogEntry {
  summary: FlightSummary;
  kept: boolean;
}

/**
 * The flight log: the latest flights, newest first. Their numbers are always kept; their
 * points, which are what a replay needs, are kept in the browser as long as they fit
 * (`storageBudget`), the oldest going first. In a browser that keeps nothing the log
 * lasts as long as the page.
 */
export class FlightLog {
  private readonly list: FlightSummary[] = [];
  /** The points of flights, as read or made in this visit. */
  private readonly loaded = new Map<string, FlightRecording>();
  /** How many characters each flight fills in the browser's storage. */
  private readonly sizes = new Map<string, number>();

  constructor(
    private readonly storage: MappingStorage | null,
    private readonly tuning: LogTuning = LOG_CHOSEN,
  ) {
    this.read();
  }

  /** The flights, newest first. */
  get entries(): LogEntry[] {
    return this.list.map((summary) => ({ summary, kept: this.has(summary.id) }));
  }

  get count(): number {
    return this.list.length;
  }

  /**
   * Puts a flight into the log, in front of the others. One with the same id (a file
   * read a second time) takes the place of the one that is there.
   */
  add(recording: FlightRecording): void {
    const { id } = recording.summary;
    this.drop(id);
    this.list.unshift(recording.summary);
    this.loaded.set(id, recording);
    while (this.list.length > this.tuning.mostFlights) {
      const oldest = this.list[this.list.length - 1];
      if (oldest) {
        this.drop(oldest.id);
      }
    }
    this.keep(recording);
    this.writeList();
  }

  /** The points of a flight, or null when they were not kept. */
  recording(id: string): FlightRecording | null {
    const known = this.loaded.get(id);
    if (known) {
      return known;
    }
    if (!this.list.some((summary) => summary.id === id)) {
      return null;
    }
    try {
      const text = this.storage?.getItem(FLIGHT_STORAGE_PREFIX + id);
      const recording = text ? parseRecording(JSON.parse(text)) : null;
      if (recording) {
        this.loaded.set(id, recording);
      }
      return recording;
    } catch {
      return null;
    }
  }

  /** Takes a flight out of the log. */
  remove(id: string): void {
    this.drop(id);
    this.writeList();
  }

  private has(id: string): boolean {
    return this.loaded.has(id) || this.sizes.has(id);
  }

  private drop(id: string): void {
    const index = this.list.findIndex((summary) => summary.id === id);
    if (index >= 0) {
      this.list.splice(index, 1);
    }
    this.loaded.delete(id);
    this.forget(id);
  }

  /** Takes a flight's points out of the browser's storage. */
  private forget(id: string): void {
    if (this.sizes.delete(id)) {
      try {
        this.storage?.removeItem(FLIGHT_STORAGE_PREFIX + id);
      } catch {
        // Nothing to do: the storage is gone or locked.
      }
    }
  }

  private stored(): number {
    let total = 0;
    for (const size of this.sizes.values()) {
      total += size;
    }
    return total;
  }

  /** Writes a flight's points into the browser's storage, making room for them first. */
  private keep(recording: FlightRecording): void {
    if (!this.storage) {
      return;
    }
    const { id } = recording.summary;
    const text = JSON.stringify(recording);
    if (text.length > this.tuning.storageBudget) {
      return;
    }
    // Oldest first: the list is newest first.
    const older = (): string | undefined =>
      [...this.list].reverse().find((summary) => summary.id !== id && this.sizes.has(summary.id))
        ?.id;
    while (this.stored() + text.length > this.tuning.storageBudget) {
      const oldest = older();
      if (oldest === undefined) {
        return;
      }
      this.forget(oldest);
    }
    for (;;) {
      try {
        this.storage.setItem(FLIGHT_STORAGE_PREFIX + id, text);
        this.sizes.set(id, text.length);
        return;
      } catch {
        // The browser has less room than we thought: give up the oldest and try again.
        const oldest = older();
        if (oldest === undefined) {
          return;
        }
        this.forget(oldest);
      }
    }
  }

  private writeList(): void {
    try {
      this.storage?.setItem(
        LOG_STORAGE_KEY,
        JSON.stringify(
          this.list.map((summary) => ({ summary, size: this.sizes.get(summary.id) ?? 0 })),
        ),
      );
    } catch {
      // The log then lasts as long as the page.
    }
  }

  private read(): void {
    try {
      const text = this.storage?.getItem(LOG_STORAGE_KEY);
      const rows: unknown = text ? JSON.parse(text) : [];
      if (!Array.isArray(rows)) {
        return;
      }
      for (const row of rows as unknown[]) {
        if (typeof row !== 'object' || row === null) {
          continue;
        }
        const { summary, size } = row as { summary?: unknown; size?: unknown };
        const parsed = parseFlightSummary(summary);
        if (!parsed || this.list.length >= this.tuning.mostFlights) {
          continue;
        }
        this.list.push(parsed);
        if (typeof size === 'number' && size > 0) {
          this.sizes.set(parsed.id, size);
        }
      }
    } catch {
      // A log that cannot be read is an empty one.
    }
  }
}

const two = (value: number): string => String(value).padStart(2, '0');

/** "3:07" or "1:02:45": how long a flight was. */
export function formatDuration(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;
  return hours > 0 ? `${hours}:${two(minutes)}:${two(rest)}` : `${minutes}:${two(rest)}`;
}

/** "840 m" or "2.4 km". */
export function formatDistance(metres: number): string {
  return metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(1)} km`;
}

const END_WORDS: Record<FlightSummary['end'], string> = {
  landed: 'landed',
  crashed: 'crashed',
  reset: 'put back at the start',
  full: 'longer than the log holds',
};

/** "18 Dec 15:30": when a flight began, by the pilot's own clock. */
export function formatWhen(startedAt: string): string {
  const began = new Date(startedAt);
  const month = began.toLocaleString('en-GB', { month: 'short' });
  return `${began.getDate()} ${month} ${two(began.getHours())}:${two(began.getMinutes())}`;
}

/** One line of numbers about a flight, for the list. */
export function summaryText(summary: FlightSummary): string {
  return [
    formatDuration(summary.seconds),
    `${formatDistance(summary.distance)} flown`,
    `up to ${Math.round(summary.maxHeight)} m high`,
    `${formatDistance(summary.farthest)} from home`,
    `${summary.maxSpeed.toFixed(1)} m/s at most`,
    END_WORDS[summary.end],
  ].join(' · ');
}
