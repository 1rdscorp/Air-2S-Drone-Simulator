import { describe, expect, it } from 'vitest';
import {
  FLIGHT_STORAGE_PREFIX,
  FlightLog,
  formatDistance,
  formatDuration,
  formatWhen,
  LOG_STORAGE_KEY,
  summaryText,
} from './flightLog';
import { LOG_CHOSEN } from './flightRecording';
import { madeUpFlight, memoryStorage } from './logTestKit';

const ids = (log: FlightLog): string[] => log.entries.map((entry) => entry.summary.id);
const kept = (log: FlightLog): boolean[] => log.entries.map((entry) => entry.kept);

describe('the flight log', () => {
  it('is empty at first', () => {
    const log = new FlightLog(memoryStorage());
    expect(log.count).toBe(0);
    expect(log.entries).toEqual([]);
    expect(log.recording('a')).toBeNull();
  });

  it('has the newest flight first', () => {
    const log = new FlightLog(memoryStorage());
    log.add(madeUpFlight('a'));
    log.add(madeUpFlight('b'));
    log.add(madeUpFlight('c'));
    expect(ids(log)).toEqual(['c', 'b', 'a']);
    expect(kept(log)).toEqual([true, true, true]);
    expect(log.recording('b')).toEqual(madeUpFlight('b'));
  });

  it('is there again when the page is opened again, tracks included', () => {
    const storage = memoryStorage();
    const first = new FlightLog(storage);
    first.add(madeUpFlight('a', 5));
    first.add(madeUpFlight('b', 8));

    const again = new FlightLog(storage);
    expect(ids(again)).toEqual(['b', 'a']);
    expect(kept(again)).toEqual([true, true]);
    expect(again.entries[0]?.summary).toEqual(madeUpFlight('b', 8).summary);
    // The points are read only when they are asked for.
    expect(again.recording('a')).toEqual(madeUpFlight('a', 5));
  });

  it('lasts as long as the page in a browser that keeps nothing', () => {
    const log = new FlightLog(null);
    log.add(madeUpFlight('a'));
    expect(kept(log)).toEqual([true]);
    expect(log.recording('a')?.summary.id).toBe('a');
    expect(new FlightLog(null).count).toBe(0);
  });

  it('holds only so many flights; the oldest goes, with its track', () => {
    const storage = memoryStorage();
    const log = new FlightLog(storage, { ...LOG_CHOSEN, mostFlights: 3 });
    for (const id of ['a', 'b', 'c', 'd']) {
      log.add(madeUpFlight(id, 3));
    }
    expect(ids(log)).toEqual(['d', 'c', 'b']);
    expect(storage.items.has(`${FLIGHT_STORAGE_PREFIX}a`)).toBe(false);
    expect(storage.items.has(`${FLIGHT_STORAGE_PREFIX}b`)).toBe(true);
    expect(ids(new FlightLog(storage))).toEqual(['d', 'c', 'b']);
  });

  it('gives up the oldest tracks, not their numbers, when the tracks no longer fit', () => {
    const storage = memoryStorage();
    const one = JSON.stringify(madeUpFlight('a', 20)).length;
    const log = new FlightLog(storage, { ...LOG_CHOSEN, storageBudget: one * 2.5 });
    for (const id of ['a', 'b', 'c']) {
      log.add(madeUpFlight(id, 20));
    }
    expect(ids(log)).toEqual(['c', 'b', 'a']);
    // In this visit all three can still be played; the browser holds the two newest.
    expect(kept(log)).toEqual([true, true, true]);
    expect(storage.items.has(`${FLIGHT_STORAGE_PREFIX}a`)).toBe(false);

    const again = new FlightLog(storage);
    expect(ids(again)).toEqual(['c', 'b', 'a']);
    expect(kept(again)).toEqual([true, true, false]);
    expect(again.recording('a')).toBeNull();
    expect(again.entries[2]?.summary.seconds).toBe(20);
  });

  it('does not put a flight into the browser that is bigger than all its room', () => {
    const storage = memoryStorage();
    const log = new FlightLog(storage, { ...LOG_CHOSEN, storageBudget: 500 });
    log.add(madeUpFlight('a', 60));
    expect(kept(log)).toEqual([true]);
    expect(storage.items.has(`${FLIGHT_STORAGE_PREFIX}a`)).toBe(false);
    expect(kept(new FlightLog(storage))).toEqual([false]);
  });

  it('makes room when the browser has less of it than expected', () => {
    const one = JSON.stringify(madeUpFlight('a', 20)).length;
    // Room for two tracks and the list, though the budget says there is plenty.
    const storage = memoryStorage(one * 2 + 1200);
    const log = new FlightLog(storage);
    for (const id of ['a', 'b', 'c']) {
      log.add(madeUpFlight(id, 20));
    }
    expect(storage.items.has(`${FLIGHT_STORAGE_PREFIX}c`)).toBe(true);
    expect(storage.items.has(`${FLIGHT_STORAGE_PREFIX}a`)).toBe(false);
    expect(kept(new FlightLog(storage))).toEqual([true, true, false]);
  });

  it('goes on in a browser whose storage is full or broken', () => {
    const log = new FlightLog(memoryStorage(0));
    log.add(madeUpFlight('a'));
    log.add(madeUpFlight('b'));
    expect(ids(log)).toEqual(['b', 'a']);
    expect(log.recording('a')?.summary.id).toBe('a');
  });

  it('takes a flight out, track and all', () => {
    const storage = memoryStorage();
    const log = new FlightLog(storage);
    log.add(madeUpFlight('a'));
    log.add(madeUpFlight('b'));
    log.remove('a');
    expect(ids(log)).toEqual(['b']);
    expect(log.recording('a')).toBeNull();
    expect(storage.items.has(`${FLIGHT_STORAGE_PREFIX}a`)).toBe(false);
    expect(ids(new FlightLog(storage))).toEqual(['b']);
    log.remove('nothing');
    expect(ids(log)).toEqual(['b']);
  });

  it('has a flight once, however often its file is opened', () => {
    const log = new FlightLog(memoryStorage());
    log.add(madeUpFlight('a', 5));
    log.add(madeUpFlight('b', 5));
    log.add(madeUpFlight('a', 9));
    expect(ids(log)).toEqual(['a', 'b']);
    expect(log.recording('a')?.summary.seconds).toBe(9);
  });

  it('is empty when what the browser kept cannot be read', () => {
    for (const text of ['not json', '{"a":1}', '[1, null, {"summary": {"id": 5}}]']) {
      const storage = memoryStorage();
      storage.items.set(LOG_STORAGE_KEY, text);
      expect(new FlightLog(storage).count).toBe(0);
    }
  });

  it('does not play a track that was damaged in the browser', () => {
    const storage = memoryStorage();
    new FlightLog(storage).add(madeUpFlight('a'));
    storage.items.set(`${FLIGHT_STORAGE_PREFIX}a`, '{"version":1}');
    const again = new FlightLog(storage);
    expect(again.count).toBe(1);
    expect(again.recording('a')).toBeNull();
  });
});

describe('a flight in words', () => {
  it('says how long it was', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(59.6)).toBe('1:00');
    expect(formatDuration(187)).toBe('3:07');
    expect(formatDuration(3765)).toBe('1:02:45');
  });

  it('says how far it went', () => {
    expect(formatDistance(0)).toBe('0 m');
    expect(formatDistance(839.6)).toBe('840 m');
    expect(formatDistance(2440)).toBe('2.4 km');
  });

  it('says when it began, by the clock of whoever reads it', () => {
    const began = new Date(2026, 11, 18, 9, 5, 7);
    expect(formatWhen(began.toISOString())).toBe('18 Dec 09:05');
  });

  it('puts its numbers into one line', () => {
    expect(
      summaryText({
        ...madeUpFlight('a').summary,
        seconds: 192,
        distance: 1430,
        maxHeight: 86.4,
        farthest: 612,
        maxSpeed: 14.23,
        end: 'crashed',
      }),
    ).toBe('3:12 · 1.4 km flown · up to 86 m high · 612 m from home · 14.2 m/s at most · crashed');
  });
});
