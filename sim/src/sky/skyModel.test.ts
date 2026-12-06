import { describe, expect, it } from 'vitest';
import type { LightingProfile } from '../world/environment';
import { hexToLinear, type Rgb, sceneLight } from './skyModel';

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

/** The light with the sun `degrees` above the horizon, in the west. */
const lightWithSunAt = (degrees: number, profile = PROFILE) =>
  sceneLight({ elevation: degrees * DEG, azimuth: 270 * DEG }, profile);

const brightness = (colour: Rgb): number =>
  colour[0] * 0.2126 + colour[1] * 0.7152 + colour[2] * 0.0722;
const linear = (part: number): number =>
  part / 255 <= 0.04045 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4;

describe('hexToLinear', () => {
  it('takes a written colour into the working space', () => {
    expect(hexToLinear(0xffffff)).toEqual([1, 1, 1]);
    expect(hexToLinear(0x000000)).toEqual([0, 0, 0]);
    const [red, green, blue] = hexToLinear(0x804020);
    expect(red).toBeCloseTo(linear(0x80), 9);
    expect(green).toBeCloseTo(linear(0x40), 9);
    expect(blue).toBeCloseTo(linear(0x20), 9);
  });
});

describe('sceneLight by day', () => {
  it('is the clear day of the place once the sun is well up', () => {
    for (const degrees of [25, 45, 68, 90]) {
      const light = lightWithSunAt(degrees);
      expect(light.sunStrength).toBe(PROFILE.sunStrength);
      expect(light.sunColor).toEqual(hexToLinear(PROFILE.sunColor));
      expect(light.skyLightStrength).toBe(PROFILE.skyLightStrength);
      expect(light.skyLightColor).toEqual(hexToLinear(PROFILE.skyLightColor));
      expect(light.groundLightColor).toEqual(hexToLinear(PROFILE.groundLightColor));
      expect(light.exposure).toBe(1);
      expect(light.horizon[0]).toBeCloseTo(linear(150), 9);
      expect(light.horizon[1]).toBeCloseTo(linear(190), 9);
      expect(light.horizon[2]).toBeCloseTo(linear(230), 9);
    }
  });

  it('has a deeper sky straight up than at the horizon', () => {
    const light = lightWithSunAt(60);
    expect(brightness(light.zenith)).toBeLessThan(brightness(light.horizon));
    expect(light.zenith[2]).toBeGreaterThan(light.zenith[0]);
  });

  it('keeps the haze of the place', () => {
    for (const degrees of [60, 2, -20]) {
      const light = lightWithSunAt(degrees);
      expect(light.hazeStart).toBe(PROFILE.hazeStart);
      expect(light.hazeEnd).toBe(PROFILE.hazeEnd);
    }
  });

  it('follows the place', () => {
    const other: LightingProfile = { ...PROFILE, sky: [200, 120, 90], sunStrength: 1.5 };
    const light = lightWithSunAt(60, other);
    expect(light.horizon[0]).toBeCloseTo(linear(200), 9);
    expect(light.sunStrength).toBe(1.5);
  });

  it('says where the sun stands', () => {
    const light = lightWithSunAt(30);
    expect(light.sunElevationDeg).toBeCloseTo(30, 9);
    expect(light.sunDirection.y).toBeCloseTo(0.5, 9);
    expect(light.sunDirection.x).toBeCloseTo(-Math.cos(30 * DEG), 9);
  });
});

describe('sceneLight with a low sun', () => {
  it('weakens the sunlight steadily as the sun goes down, to nothing below the horizon', () => {
    let before = lightWithSunAt(30).sunStrength;
    for (let degrees = 29; degrees >= -3; degrees--) {
      const now = lightWithSunAt(degrees).sunStrength;
      expect(now).toBeLessThanOrEqual(before);
      before = now;
    }
    expect(lightWithSunAt(5).sunStrength).toBeGreaterThan(0);
    expect(lightWithSunAt(-1).sunStrength).toBe(0);
    expect(lightWithSunAt(-30).sunStrength).toBe(0);
  });

  it('reddens the sunlight', () => {
    const low = lightWithSunAt(2).sunColor;
    const high = lightWithSunAt(60).sunColor;
    expect(low[2] / low[0]).toBeLessThan((high[2] / high[0]) * 0.5);
    expect(low[1] / low[0]).toBeLessThan(high[1] / high[0]);
  });

  it('makes the horizon warm at sunset and the sky above it darker', () => {
    const sunset = lightWithSunAt(1);
    expect(sunset.horizon[0]).toBeGreaterThan(sunset.horizon[2] * 1.5);
    expect(brightness(sunset.zenith)).toBeLessThan(brightness(sunset.horizon));
    expect(brightness(sunset.glow)).toBeGreaterThan(brightness(lightWithSunAt(60).glow) * 3);
  });

  it('changes without a jump as the sun passes the horizon and the heights where the day takes over', () => {
    const step = 0.05;
    for (let degrees = -20; degrees < 30; degrees += step) {
      const a = lightWithSunAt(degrees);
      const b = lightWithSunAt(degrees + step);
      for (const key of ['horizon', 'zenith', 'skyLightColor', 'glow'] as const) {
        for (let part = 0; part < 3; part++) {
          expect(Math.abs((a[key][part] ?? 0) - (b[key][part] ?? 0))).toBeLessThan(0.02);
        }
      }
      expect(Math.abs(a.sunStrength - b.sunStrength)).toBeLessThan(0.05);
      expect(Math.abs(a.exposure - b.exposure)).toBeLessThan(0.01);
      expect(Math.abs(a.skyLightStrength - b.skyLightStrength)).toBeLessThan(0.01);
    }
  });
});

describe('sceneLight after dark', () => {
  it('has a blue hour: no sun, a dark blue sky', () => {
    const blue = lightWithSunAt(-5);
    expect(blue.sunStrength).toBe(0);
    expect(blue.zenith[2]).toBeGreaterThan(blue.zenith[0] * 2);
    expect(brightness(blue.horizon)).toBeLessThan(brightness(lightWithSunAt(1).horizon));
  });

  it('is dark at night, but not black', () => {
    const night = lightWithSunAt(-25);
    const day = lightWithSunAt(60);
    expect(brightness(night.horizon)).toBeLessThan(brightness(day.horizon) * 0.06);
    expect(brightness(night.zenith)).toBeLessThan(brightness(night.horizon));
    expect(night.skyLightStrength).toBeLessThan(day.skyLightStrength * 0.5);
    expect(night.skyLightStrength).toBeGreaterThan(0);
    expect(brightness(night.glow)).toBe(0);
    expect(night.skyLightColor[2]).toBeGreaterThan(night.skyLightColor[0]);
  });

  it('makes the picture brighter the darker it gets', () => {
    let before = lightWithSunAt(30).exposure;
    for (let degrees = 29; degrees >= -25; degrees--) {
      const now = lightWithSunAt(degrees).exposure;
      expect(now).toBeGreaterThanOrEqual(before);
      before = now;
    }
    expect(lightWithSunAt(-25).exposure).toBeGreaterThan(1.3);
  });

  it('does not change any more once the night is full', () => {
    const a = lightWithSunAt(-20);
    const b = lightWithSunAt(-60);
    expect(a.horizon).toEqual(b.horizon);
    expect(a.skyLightStrength).toBe(b.skyLightStrength);
  });
});
