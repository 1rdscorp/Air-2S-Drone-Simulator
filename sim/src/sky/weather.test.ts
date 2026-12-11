import { describe, expect, it } from 'vitest';
import {
  CLOUD_PERIOD,
  cloudDrift,
  MAX_WIND_SPEED,
  WEATHER_IDS,
  WEATHERS,
  weatherWind,
} from './weather';
import type { Wind } from './wind';

const DEG = Math.PI / 180;

describe('the kinds of weather', () => {
  it('are five, each with a name, a line about it and sensible numbers', () => {
    expect(WEATHER_IDS).toEqual(['clear', 'hazy', 'overcast', 'windy', 'fog']);
    for (const id of WEATHER_IDS) {
      const weather = WEATHERS[id];
      expect(weather.id).toBe(id);
      expect(weather.name.length).toBeGreaterThan(2);
      expect(weather.summary.length).toBeGreaterThan(5);
      expect(weather.wind.speed).toBeGreaterThanOrEqual(0);
      expect(weather.wind.speed).toBeLessThanOrEqual(MAX_WIND_SPEED);
      expect(weather.wind.fromDeg).toBeGreaterThanOrEqual(0);
      expect(weather.wind.fromDeg).toBeLessThan(360);
      for (const share of [
        weather.wind.gusts,
        weather.visibility,
        weather.hazeNear,
        weather.sun,
        weather.disc,
        weather.glow,
        weather.stars,
        weather.veil,
        weather.veilUp,
        weather.cloud.cover,
        weather.cloud.heavy,
      ]) {
        expect(share).toBeGreaterThanOrEqual(0);
        expect(share).toBeLessThanOrEqual(1);
      }
      expect(weather.visibilityMost).toBeGreaterThan(0);
      expect(weather.skyLight).toBeGreaterThan(0);
      expect(weather.veilBright).toBeGreaterThan(0);
    }
  });

  it('have names that begin with different letters, for the keys of the panel', () => {
    const letters = WEATHER_IDS.map((id) => WEATHERS[id].name.charAt(0));
    expect(new Set(letters).size).toBe(WEATHER_IDS.length);
  });

  it('leave a clear day exactly as the place describes it', () => {
    const { clear } = WEATHERS;
    expect(clear.wind.speed).toBe(0);
    expect(clear.cloud.cover).toBe(0);
    expect(clear.visibility).toBe(1);
    expect(clear.visibilityMost).toBe(Number.POSITIVE_INFINITY);
    expect(clear.hazeNear).toBe(1);
    expect([clear.sun, clear.skyLight, clear.disc, clear.glow, clear.stars]).toEqual([
      1, 1, 1, 1, 1,
    ]);
    expect([clear.veil, clear.veilUp]).toEqual([0, 0]);
  });

  it('are what their names say', () => {
    // Windy has the strongest wind, yet one the aircraft is allowed to fly in.
    for (const id of WEATHER_IDS) {
      expect(WEATHERS[id].wind.speed).toBeLessThanOrEqual(WEATHERS.windy.wind.speed);
    }
    expect(WEATHERS.windy.wind.speed).toBeGreaterThanOrEqual(6);
    expect(WEATHERS.windy.wind.speed).toBeLessThan(10.7);
    expect(WEATHERS.windy.visibility).toBe(1);
    // Under an overcast sky there is no sunlight and no sun to be seen.
    expect(WEATHERS.overcast.sun).toBe(0);
    expect(WEATHERS.overcast.disc).toBe(0);
    expect(WEATHERS.overcast.cloud.cover).toBe(1);
    expect(WEATHERS.overcast.stars).toBe(0);
    // In fog one sees a few hundred metres, in haze a few kilometres.
    expect(WEATHERS.fog.visibilityMost).toBeLessThanOrEqual(500);
    expect(WEATHERS.fog.sun).toBe(0);
    expect(WEATHERS.hazy.visibilityMost).toBeGreaterThan(WEATHERS.fog.visibilityMost * 5);
    expect(WEATHERS.hazy.visibility).toBeLessThan(0.6);
    expect(WEATHERS.hazy.sun).toBeGreaterThan(0.4);
  });
});

describe('weatherWind', () => {
  it('is the wind of the weather, with the bearing in radians', () => {
    const wind = weatherWind(WEATHERS.windy, {}, 42);
    expect(wind.speed).toBe(WEATHERS.windy.wind.speed);
    expect(wind.from).toBeCloseTo(WEATHERS.windy.wind.fromDeg * DEG, 12);
    expect(wind.gusts).toBe(WEATHERS.windy.wind.gusts);
    expect(wind.seed).toBe(42);
  });

  it('is no wind at all on a clear day', () => {
    expect(weatherWind(WEATHERS.clear).speed).toBe(0);
  });

  it('takes what was asked for by hand in place of the weather’s own', () => {
    const wind = weatherWind(WEATHERS.clear, { speed: 12, fromDeg: 90, gusts: 0.5 });
    expect(wind.speed).toBe(12);
    expect(wind.from).toBeCloseTo(90 * DEG, 12);
    expect(wind.gusts).toBe(0.5);

    const onlySpeed = weatherWind(WEATHERS.windy, { speed: 3 });
    expect(onlySpeed.speed).toBe(3);
    expect(onlySpeed.gusts).toBe(WEATHERS.windy.wind.gusts);
    expect(onlySpeed.from).toBeCloseTo(WEATHERS.windy.wind.fromDeg * DEG, 12);
  });

  it('keeps what was asked for within limits', () => {
    expect(weatherWind(WEATHERS.clear, { speed: 500 }).speed).toBe(MAX_WIND_SPEED);
    expect(weatherWind(WEATHERS.clear, { speed: -4 }).speed).toBe(0);
    expect(weatherWind(WEATHERS.clear, { gusts: 7 }).gusts).toBe(1);
    expect(weatherWind(WEATHERS.clear, { gusts: -1 }).gusts).toBe(0);
    expect(weatherWind(WEATHERS.clear, { fromDeg: 450 }).from).toBeCloseTo(90 * DEG, 12);
    expect(weatherWind(WEATHERS.clear, { fromDeg: -90 }).from).toBeCloseTo(270 * DEG, 12);
  });
});

describe('cloudDrift', () => {
  const wind = (speed: number, fromDeg: number): Wind => ({
    speed,
    from: fromDeg * DEG,
    gusts: 0,
    seed: 1,
  });

  it('starts at nothing', () => {
    const drift = cloudDrift(wind(7, 250), 0);
    expect(drift.x).toBeCloseTo(0, 12);
    expect(drift.z).toBeCloseTo(0, 12);
  });

  it('moves the clouds with the wind: a north wind takes them south', () => {
    const north = cloudDrift(wind(6, 0), 60);
    expect(north.z).toBeGreaterThan(0);
    expect(north.x).toBeCloseTo(0, 9);
    // A west wind takes them east.
    const west = cloudDrift(wind(6, 270), 60);
    expect(west.x).toBeGreaterThan(0);
    expect(west.z).toBeCloseTo(0, 9);
  });

  it('moves them faster in more wind, and a little even in none', () => {
    const still = cloudDrift(wind(0, 0), 100).z;
    const breeze = cloudDrift(wind(3, 0), 100).z;
    const gale = cloudDrift(wind(12, 0), 100).z;
    expect(still).toBeGreaterThan(0);
    expect(breeze).toBeGreaterThan(still);
    expect(gale).toBeGreaterThan(breeze);
  });

  it('is the same at the same moment, whatever came before', () => {
    expect(cloudDrift(wind(7, 250), 1234.5)).toEqual(cloudDrift(wind(7, 250), 1234.5));
  });

  it('starts again after a whole pattern, so that it never grows without end', () => {
    for (const time of [10, 5000, 86_400, 3_000_000]) {
      for (const fromDeg of [0, 70, 180, 250]) {
        const drift = cloudDrift(wind(9, fromDeg), time);
        expect(drift.x).toBeGreaterThanOrEqual(0);
        expect(drift.x).toBeLessThan(CLOUD_PERIOD);
        expect(drift.z).toBeGreaterThanOrEqual(0);
        expect(drift.z).toBeLessThan(CLOUD_PERIOD);
      }
    }
    // Just before and just after a wrap the clouds are in the same place of their pattern.
    const northWind = wind(10, 0);
    const perSecond = cloudDrift(northWind, 1).z;
    const wrapAt = CLOUD_PERIOD / perSecond;
    const before = cloudDrift(northWind, wrapAt - 0.5).z;
    const after = cloudDrift(northWind, wrapAt + 0.5).z;
    expect(before).toBeGreaterThan(CLOUD_PERIOD - 1);
    expect(after).toBeLessThan(1);
    expect(after + CLOUD_PERIOD - before).toBeCloseTo(perSecond, 6);
  });
});
