import type { FlightRecording, Sample } from './flightRecording';

/** The browser's storage as a test wants it: in memory, and able to run full. */
export interface MemoryStorage extends Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  items: Map<string, string>;
  /** Writing fails once the storage would hold more characters than this. */
  room: number;
}

export function memoryStorage(room = Infinity): MemoryStorage {
  const items = new Map<string, string>();
  const storage: MemoryStorage = {
    items,
    room,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      let held = value.length;
      for (const [other, text] of items) {
        if (other !== key) {
          held += text.length;
        }
      }
      if (held > storage.room) {
        throw new Error('QuotaExceededError');
      }
      items.set(key, value);
    },
    removeItem: (key) => {
      items.delete(key);
    },
  };
  return storage;
}

/**
 * A made-up flight for tests: straight north from the home point at 5 m/s, climbing a
 * metre every second, one point every tenth of a second.
 */
export function madeUpFlight(
  id: string,
  seconds = 10,
  startedAt = '2026-12-18T15:30:12.000Z',
): FlightRecording {
  const samples: Sample[] = [];
  const points = Math.round(seconds * 10);
  for (let i = 0; i <= points; i += 1) {
    const t = i / 10;
    samples.push([t, 0, t, i === 0 ? 0 : -5 * t, 0, 0.1, 0, -0.5, 5, 100 - t / 10, 3]);
  }
  return {
    version: 1,
    summary: {
      id,
      startedAt,
      place: 'test',
      seed: 1,
      mission: null,
      seconds,
      distance: Math.round(seconds * Math.hypot(5, 1) * 10) / 10,
      maxHeight: seconds,
      maxSpeed: 5,
      farthest: 5 * seconds,
      end: 'landed',
    },
    hour: 10,
    weather: 'clear',
    home: { x: 0, y: 0, z: 0 },
    startTime: 4,
    samples,
  };
}
