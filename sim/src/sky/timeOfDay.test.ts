import { describe, expect, it } from 'vitest';
import type { LightingProfile } from '../world/environment';
import { sunPosition } from './sunPosition';
import {
  DayClock,
  DEFAULT_DAY,
  DEFAULT_HOUR,
  DEFAULT_LATITUDE_DEG,
  defaultLight,
  formatClock,
  lightAt,
  presetAt,
  presetHour,
  TIME_PRESET_IDS,
  TIME_PRESETS,
  TIME_SPEED_NAMES,
  TIME_SPEEDS,
  wrapHour,
} from './timeOfDay';

const DEG = Math.PI / 180;
const PROFILE: LightingProfile = {
  sky: [150, 190, 230],
  hazeStart: 300,
  hazeEnd: 2000,
  sunColor: 0xfff4e0,
  sunStrength: 2.5,
  skyLightColor: 0xcfe2ff,
  groundLightColor: 0x4a5a3a,
  skyLightStrength: 0.9,
};

const sunAt = (hour: number, day = DEFAULT_DAY, latitude = DEFAULT_LATITUDE_DEG): number =>
  sunPosition(hour, day, latitude).elevation / DEG;

describe('wrapHour and formatClock', () => {
  it('brings any hour into the day', () => {
    expect(wrapHour(25)).toBe(1);
    expect(wrapHour(-1)).toBe(23);
    expect(wrapHour(24)).toBe(0);
    expect(wrapHour(12.5)).toBe(12.5);
  });

  it('writes an hour as a clock shows it', () => {
    expect(formatClock(9.5)).toBe('09:30');
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(23.999)).toBe('00:00');
    expect(formatClock(18.75)).toBe('18:45');
    expect(formatClock(-0.5)).toBe('23:30');
  });
});

describe('the moments that are offered', () => {
  it('are in the order of the day', () => {
    const hours = TIME_PRESET_IDS.filter((id) => id !== 'night').map((id) =>
      presetHour(id, DEFAULT_DAY, DEFAULT_LATITUDE_DEG),
    );
    expect([...hours].sort((a, b) => a - b)).toEqual(hours);
  });

  it('put the sun where their names say', () => {
    const at = (id: (typeof TIME_PRESET_IDS)[number]): number =>
      sunAt(presetHour(id, DEFAULT_DAY, DEFAULT_LATITUDE_DEG));
    expect(at('sunrise')).toBeCloseTo(1.5, 5);
    expect(at('noon')).toBeGreaterThan(60);
    expect(at('golden')).toBeCloseTo(9, 5);
    expect(at('sunset')).toBeCloseTo(1, 5);
    expect(at('blue')).toBeCloseTo(-5, 5);
    expect(at('night')).toBeLessThan(-18);
  });

  it('have sunrise in the morning and the others after noon', () => {
    expect(presetHour('sunrise', DEFAULT_DAY, DEFAULT_LATITUDE_DEG)).toBeLessThan(12);
    for (const id of ['golden', 'sunset', 'blue'] as const) {
      expect(presetHour(id, DEFAULT_DAY, DEFAULT_LATITUDE_DEG)).toBeGreaterThan(12);
    }
  });

  it('move with the season', () => {
    const winter = 355;
    expect(presetHour('sunrise', winter, 45)).toBeGreaterThan(
      presetHour('sunrise', DEFAULT_DAY, 45) + 2,
    );
    expect(presetHour('sunset', winter, 45)).toBeLessThan(
      presetHour('sunset', DEFAULT_DAY, 45) - 2,
    );
    expect(presetHour('noon', winter, 45)).toBe(12);
  });

  it('fall back on a fixed hour where the sun never stands that low', () => {
    // Midsummer far north: the sun does not go five degrees below the horizon.
    expect(sunAt(0, DEFAULT_DAY, 60)).toBeGreaterThan(-7);
    expect(presetHour('blue', DEFAULT_DAY, 62)).toBe(TIME_PRESETS.blue.hour);
  });

  it('are recognised again from their hour, and only from it', () => {
    for (const id of TIME_PRESET_IDS) {
      const hour = presetHour(id, DEFAULT_DAY, DEFAULT_LATITUDE_DEG);
      expect(presetAt(hour, DEFAULT_DAY, DEFAULT_LATITUDE_DEG)).toBe(id);
      expect(presetAt(hour + 1 / 60, DEFAULT_DAY, DEFAULT_LATITUDE_DEG)).toBe(id);
    }
    expect(presetAt(DEFAULT_HOUR, DEFAULT_DAY, DEFAULT_LATITUDE_DEG)).toBeNull();
    expect(presetAt(23.99, DEFAULT_DAY, DEFAULT_LATITUDE_DEG)).toBe('night');
  });

  it('have a name for every speed', () => {
    for (const speed of TIME_SPEEDS) {
      expect(TIME_SPEED_NAMES[speed]).toBeTruthy();
    }
    expect(TIME_SPEEDS[0]).toBe(0);
  });
});

describe('DayClock', () => {
  it('starts on a summer morning and stands still', () => {
    const clock = new DayClock();
    expect(clock.hour).toBe(DEFAULT_HOUR);
    expect(clock.day).toBe(DEFAULT_DAY);
    expect(clock.latitudeDeg).toBe(DEFAULT_LATITUDE_DEG);
    clock.advance(3600);
    expect(clock.hour).toBe(DEFAULT_HOUR);
  });

  it('moves with the flight at the speed that is set', () => {
    const clock = new DayClock({ hour: 10, speed: 60 });
    clock.advance(30);
    expect(clock.hour).toBeCloseTo(10.5, 9);
    clock.speed = 1;
    clock.advance(1800);
    expect(clock.hour).toBeCloseTo(11, 9);
  });

  it('is the same after many small steps as after one big one', () => {
    const small = new DayClock({ hour: 6, speed: 600 });
    const big = new DayClock({ hour: 6, speed: 600 });
    for (let tick = 0; tick < 1200; tick++) {
      small.advance(1 / 120);
    }
    big.advance(10);
    expect(small.hour).toBeCloseTo(big.hour, 9);
  });

  it('goes on to the next day at midnight, and to the next year', () => {
    const clock = new DayClock({ hour: 23, day: 100, speed: 3600 });
    clock.advance(2);
    expect(clock.hour).toBeCloseTo(1, 9);
    expect(clock.day).toBe(101);
    const last = new DayClock({ hour: 23.5, day: 365, speed: 3600 });
    last.advance(1);
    expect(last.day).toBe(1);
    expect(last.hour).toBeCloseTo(0.5, 9);
  });

  it('takes the hour it is given into the day', () => {
    expect(new DayClock({ hour: 24 }).hour).toBe(0);
    expect(new DayClock({ hour: 30 }).hour).toBe(6);
  });

  it('can be set to a moment, and says which one it stands at', () => {
    const clock = new DayClock();
    expect(clock.preset).toBeNull();
    clock.setPreset('sunset');
    expect(clock.preset).toBe('sunset');
    expect(sunAt(clock.hour)).toBeCloseTo(1, 5);
    clock.setPreset('night');
    expect(clock.hour).toBe(0);
  });
});

describe('lightAt', () => {
  it('is the light of the place at that moment', () => {
    const noon = lightAt({ hour: 12, day: DEFAULT_DAY, latitudeDeg: 45 }, PROFILE);
    expect(noon.sunElevationDeg).toBeCloseTo(68.44, 1);
    expect(noon.sunStrength).toBe(PROFILE.sunStrength);
    const night = lightAt({ hour: 0, day: DEFAULT_DAY, latitudeDeg: 45 }, PROFILE);
    expect(night.sunStrength).toBe(0);
  });

  it('has the sun high in the south-east when nothing is asked for', () => {
    const light = defaultLight(PROFILE);
    expect(light.sunElevationDeg).toBeGreaterThan(50);
    expect(light.sunDirection.x).toBeGreaterThan(0.3);
    expect(light.sunDirection.z).toBeGreaterThan(0.2);
    expect(light.exposure).toBe(1);
  });
});
