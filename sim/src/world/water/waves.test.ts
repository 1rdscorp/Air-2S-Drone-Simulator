import { describe, expect, it } from 'vitest';
import {
  crestHeight,
  makeWaves,
  MAX_RIPPLES,
  MAX_SHAPE_WAVES,
  phaseAt,
  type Wave,
  waveHeight,
  type WaveRules,
  waveSlope,
} from './waves';

const BREEZE: WaveRules = {
  headingDeg: 90,
  spreadDeg: 20,
  height: 0.4,
  longest: 12,
  shortest: 3,
  count: 4,
  ripple: 0.1,
  rippleLongest: 1,
  rippleShortest: 0.25,
};

/** One wave, 10 m long and 0.5 m high, running east. */
const single: Wave = {
  kx: (2 * Math.PI) / 10,
  kz: 0,
  length: 10,
  amplitude: 0.5,
  speed: Math.sqrt((9.81 * 2 * Math.PI) / 10),
  phase: 0,
};

describe('waveHeight', () => {
  it('is a sine across the water: zero, crest, zero, trough along one length', () => {
    expect(waveHeight([single], 0, 0, 0)).toBeCloseTo(0, 12);
    expect(waveHeight([single], 2.5, 0, 0)).toBeCloseTo(0.5, 12);
    expect(waveHeight([single], 5, 0, 0)).toBeCloseTo(0, 12);
    expect(waveHeight([single], 7.5, 0, 0)).toBeCloseTo(-0.5, 12);
    expect(waveHeight([single], 12.5, 0, 0)).toBeCloseTo(0.5, 12);
  });

  it('does not change along the crest', () => {
    expect(waveHeight([single], 2.5, 80, 0)).toBeCloseTo(0.5, 12);
  });

  it('runs the way it points, at the speed of a wave on deep water', () => {
    // 10 m waves run at about 3.95 m/s.
    const metresPerSecond = single.speed / single.kx;
    expect(metresPerSecond).toBeCloseTo(3.95, 2);
    // One second on, the crest that was at 2.5 m is that much further east.
    expect(waveHeight([single], 2.5 + metresPerSecond, 0, 1)).toBeCloseTo(0.5, 9);
  });

  it('is the sum of its waves', () => {
    const other: Wave = { ...single, kx: 0, kz: 1.1, amplitude: 0.2, phase: 0.7 };
    const both = waveHeight([single, other], 3, 4, 2);

    expect(both).toBeCloseTo(waveHeight([single], 3, 4, 2) + waveHeight([other], 3, 4, 2), 12);
  });

  it('is level without waves', () => {
    expect(waveHeight([], 3, 4, 5)).toBe(0);
  });
});

describe('phaseAt', () => {
  it('stays within one turn however long the simulation has run', () => {
    for (const time of [0, 0.5, 77, 3600, 86400 * 3]) {
      const phase = phaseAt(single, time);
      expect(phase).toBeGreaterThanOrEqual(0);
      expect(phase).toBeLessThan(2 * Math.PI);
    }
  });

  it('gives the same height as the unwrapped sum', () => {
    const time = 5000.25;
    const plain = single.amplitude * Math.sin(single.kx * 7 - single.speed * time + single.phase);

    expect(waveHeight([single], 7, 0, time)).toBeCloseTo(plain, 9);
  });
});

describe('makeWaves', () => {
  const waves = makeWaves(1, BREEZE);

  it('makes the asked number of waves, and ripples on top', () => {
    expect(waves.shape).toHaveLength(4);
    expect(waves.ripples).toHaveLength(MAX_RIPPLES);
    expect(makeWaves(1, { ...BREEZE, count: 99 }).shape).toHaveLength(MAX_SHAPE_WAVES);
    expect(makeWaves(1, { ...BREEZE, ripple: 0 }).ripples).toHaveLength(0);
  });

  it('never lifts the surface higher than asked', () => {
    expect(crestHeight(waves.shape)).toBeCloseTo(BREEZE.height, 9);
    let highest = 0;
    for (let i = 0; i < 4000; i++) {
      highest = Math.max(highest, Math.abs(waveHeight(waves.shape, i * 0.37, i * -0.21, i * 0.11)));
    }
    expect(highest).toBeLessThanOrEqual(BREEZE.height);
    expect(highest).toBeGreaterThan(BREEZE.height * 0.6);
  });

  it('keeps the lengths between the longest and the shortest, the long ones the high ones', () => {
    const lengths = waves.shape.map((wave) => wave.length);
    expect(Math.max(...lengths)).toBeLessThan(BREEZE.longest * 1.1);
    expect(Math.min(...lengths)).toBeGreaterThan(BREEZE.shortest * 0.9);
    const byLength = [...waves.shape].sort((a, b) => b.length - a.length);
    expect(byLength.map((wave) => wave.amplitude)).toEqual(
      [...byLength.map((wave) => wave.amplitude)].sort((a, b) => b - a),
    );
  });

  it('sends the waves the way the wind blows, each a little to one side', () => {
    for (const wave of waves.shape) {
      const degrees = (Math.atan2(wave.kx, -wave.kz) * 180) / Math.PI;
      expect(Math.abs(degrees - 90)).toBeLessThanOrEqual(BREEZE.spreadDeg);
      expect(Math.hypot(wave.kx, wave.kz)).toBeCloseTo((2 * Math.PI) / wave.length, 9);
    }
    const north = makeWaves(1, { ...BREEZE, headingDeg: 0, spreadDeg: 0 }).shape[0];
    expect(north?.kx).toBeCloseTo(0, 9);
    expect(north?.kz).toBeLessThan(0); // north is -z
  });

  it('keeps ripples small: they only tilt the light', () => {
    for (const ripple of waves.ripples) {
      expect(ripple.length).toBeLessThan(1.2);
      expect(ripple.amplitude).toBeLessThan(0.01);
    }
  });

  it('is the same for the same seed and different for another', () => {
    expect(makeWaves(1, BREEZE)).toEqual(waves);
    expect(makeWaves(2, BREEZE)).not.toEqual(waves);
  });
});

describe('waveSlope', () => {
  const waves = makeWaves(1, BREEZE);

  it('is how fast the surface rises towards the east and towards the south', () => {
    const step = 0.001;
    for (const [x, z, time] of [
      [0, 0, 0],
      [12.5, -40, 3.3],
      [-300, 77, 120],
    ] as const) {
      const slope = waveSlope(waves.shape, x, z, time);
      const here = waveHeight(waves.shape, x, z, time);

      expect(slope.x).toBeCloseTo((waveHeight(waves.shape, x + step, z, time) - here) / step, 3);
      expect(slope.z).toBeCloseTo((waveHeight(waves.shape, x, z + step, time) - here) / step, 3);
    }
  });

  it('is level where there are no waves', () => {
    expect(waveSlope([], 5, 5, 1)).toEqual({ x: 0, z: 0 });
  });
});
