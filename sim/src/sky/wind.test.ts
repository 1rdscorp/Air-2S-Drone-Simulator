import { describe, expect, it } from 'vitest';
import {
  bearingFromDeg,
  CALM,
  gustFactor,
  type Wind,
  windAt,
  windFromAt,
  windShareAt,
  windSpeedAt,
} from './wind';

const DEG = Math.PI / 180;

function wind(overrides: Partial<Wind> = {}): Wind {
  return { speed: 8, from: 270 * DEG, gusts: 0.3, seed: 1, ...overrides };
}

describe('the wind by height', () => {
  it('is the speed it is given at 10 m and grows with height', () => {
    expect(windShareAt(10)).toBeCloseTo(1, 12);
    expect(windShareAt(120)).toBeGreaterThan(1.4);
    expect(windShareAt(120)).toBeLessThan(1.6);
    let last = 0;
    for (const height of [0, 2, 5, 10, 30, 120, 500]) {
      expect(windShareAt(height)).toBeGreaterThanOrEqual(last);
      last = windShareAt(height);
    }
  });

  it('does not die away at the ground, nor grow without end', () => {
    expect(windShareAt(0)).toBe(windShareAt(2));
    expect(windShareAt(-5)).toBe(windShareAt(2));
    expect(windShareAt(0)).toBeGreaterThan(0.7);
    expect(windShareAt(5000)).toBe(windShareAt(600));
  });
});

describe('gusts', () => {
  it('raise and lower the speed by no more than their share', () => {
    const gusty = wind({ gusts: 0.3 });
    let lowest = Infinity;
    let highest = -Infinity;
    for (let time = 0; time < 600; time += 0.1) {
      const factor = gustFactor(gusty, time);
      lowest = Math.min(lowest, factor);
      highest = Math.max(highest, factor);
    }
    expect(lowest).toBeGreaterThanOrEqual(0.7 - 1e-9);
    expect(highest).toBeLessThanOrEqual(1.3 + 1e-9);
    // And they really do both: this is not a steady wind.
    expect(lowest).toBeLessThan(0.85);
    expect(highest).toBeGreaterThan(1.15);
  });

  it('change slowly: never by more than a small part from one step to the next', () => {
    const gusty = wind({ gusts: 0.4 });
    for (let time = 0; time < 120; time += 1 / 120) {
      const change = Math.abs(gustFactor(gusty, time + 1 / 120) - gustFactor(gusty, time));
      expect(change).toBeLessThan(0.004);
    }
  });

  it('are the same every time, and others for another seed', () => {
    expect(gustFactor(wind(), 12.5)).toBe(gustFactor(wind(), 12.5));
    expect(gustFactor(wind({ seed: 2 }), 12.5)).not.toBe(gustFactor(wind({ seed: 1 }), 12.5));
  });

  it('swing the wind from side to side, by less than 30° either way', () => {
    const gusty = wind({ gusts: 1 });
    let widest = 0;
    for (let time = 0; time < 600; time += 0.5) {
      widest = Math.max(widest, Math.abs(windFromAt(gusty, time) - gusty.from));
    }
    expect(widest).toBeGreaterThan(10 * DEG);
    expect(widest).toBeLessThan(30 * DEG);
  });

  it('are left out of a steady wind', () => {
    const steady = wind({ gusts: 0 });
    expect(gustFactor(steady, 33)).toBe(1);
    expect(windFromAt(steady, 33)).toBe(steady.from);
    expect(windSpeedAt(steady, 10, 33)).toBeCloseTo(8, 12);
  });
});

describe('how the air moves', () => {
  it('a north wind blows to the south, a west wind to the east', () => {
    const north = windAt(wind({ from: 0, gusts: 0 }), 10, 0);
    expect(north.x).toBeCloseTo(0, 12);
    expect(north.z).toBeCloseTo(8, 12);
    const west = windAt(wind({ from: 270 * DEG, gusts: 0 }), 10, 0);
    expect(west.x).toBeCloseTo(8, 12);
    expect(west.z).toBeCloseTo(0, 12);
  });

  it('is as fast as the wind speed at that height and moment', () => {
    const gusty = wind();
    for (const [height, time] of [
      [3, 1],
      [40, 17.3],
      [300, 250],
    ] as const) {
      const air = windAt(gusty, height, time);
      expect(Math.hypot(air.x, air.z)).toBeCloseTo(windSpeedAt(gusty, height, time), 10);
    }
  });

  it('stands still in still air', () => {
    expect(windAt(CALM, 100, 50)).toEqual({ x: 0, z: 0 });
    expect(windAt({ ...CALM, gusts: 0.5 }, 100, 50)).toEqual({ x: 0, z: 0 });
  });

  it('writes into what it is handed', () => {
    const out = { x: 5, z: 5 };
    expect(windAt(wind({ gusts: 0 }), 10, 0, out)).toBe(out);
    expect(out.x).toBeCloseTo(8, 12);
  });

  it('is named by where it comes from', () => {
    expect(bearingFromDeg(windAt(wind({ from: 0, gusts: 0 }), 10, 0))).toBeCloseTo(0, 9);
    expect(bearingFromDeg(windAt(wind({ from: 90 * DEG, gusts: 0 }), 10, 0))).toBeCloseTo(90, 9);
    expect(bearingFromDeg(windAt(wind({ from: 250 * DEG, gusts: 0 }), 10, 0))).toBeCloseTo(250, 9);
  });
});
