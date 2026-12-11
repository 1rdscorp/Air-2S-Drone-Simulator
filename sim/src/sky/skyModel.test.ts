import { describe, expect, it } from 'vitest';
import type { LightingProfile } from '../world/environment';
import { hexToLinear, type Rgb, sceneLight } from './skyModel';
import { WEATHER_IDS, WEATHERS, type WeatherId } from './weather';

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

/** The light with the sun `sunDegrees` up in the west and the moon `moonDegrees` up in the south. */
const lightWithMoon = (sunDegrees: number, moonDegrees: number, phase: number) =>
  sceneLight({ elevation: sunDegrees * DEG, azimuth: 270 * DEG }, PROFILE, {
    moon: { position: { elevation: moonDegrees * DEG, azimuth: 180 * DEG }, phase },
  });

describe('sceneLight at night', () => {
  it('has the sun cast the shadows by day, whatever the moon does', () => {
    const day = lightWithMoon(40, 30, 0.5);
    expect(day.lightFrom).toBe('sun');
    expect(day.lightStrength).toBe(day.sunStrength);
    expect(day.lightDirection).toEqual(day.sunDirection);
    expect(day.lightColor).toEqual(day.sunColor);
  });

  it('has the moon cast them once the sun is well down: weakly, coolly, from where it stands', () => {
    const night = lightWithMoon(-30, 40, 0.5);
    expect(night.lightFrom).toBe('moon');
    expect(night.lightDirection).toEqual(night.moonDirection);
    expect(night.moonDirection.y).toBeCloseTo(Math.sin(40 * DEG), 9);
    expect(night.moonDirection.z).toBeCloseTo(Math.cos(40 * DEG), 9); // south is +Z
    expect(night.lightStrength).toBeGreaterThan(0);
    expect(night.lightStrength).toBeLessThan(PROFILE.sunStrength * 0.15);
    expect(night.lightColor[2]).toBeGreaterThan(night.lightColor[0]);
    expect(night.sunStrength).toBe(0);
  });

  it('gets less light from less of a moon, and none from a new one', () => {
    const full = lightWithMoon(-30, 40, 0.5);
    const half = lightWithMoon(-30, 40, 0.25);
    const none = lightWithMoon(-30, 40, 0);
    expect(full.moonLit).toBeCloseTo(1, 9);
    expect(half.moonLit).toBeCloseTo(0.5, 9);
    expect(half.lightStrength).toBeCloseTo(full.lightStrength / 2, 9);
    expect(none.lightStrength).toBe(0);
    expect(none.lightFrom).toBe('none');
  });

  it('gets less light from a low moon, and none from one that is down', () => {
    const high = lightWithMoon(-30, 40, 0.5);
    const low = lightWithMoon(-30, 3, 0.5);
    const down = lightWithMoon(-30, -5, 0.5);
    expect(low.lightStrength).toBeLessThan(high.lightStrength * 0.6);
    expect(low.lightStrength).toBeGreaterThan(0);
    expect(down.lightStrength).toBe(0);
    expect(down.lightFrom).toBe('none');
  });

  it('never has sun and moon shine at once, and changes over in the dark', () => {
    for (let degrees = 10; degrees >= -20; degrees -= 0.25) {
      const light = lightWithMoon(degrees, 40, 0.5);
      if (light.sunStrength > 0) {
        expect(light.lightFrom).toBe('sun');
      }
      // Around the change from one to the other there is next to no light to change.
      if (degrees <= -0.8 && degrees >= -4) {
        expect(light.lightStrength).toBe(0);
      }
    }
    // The moonlight comes steadily.
    let before = 0;
    for (let degrees = -4; degrees >= -12; degrees -= 0.5) {
      const now = lightWithMoon(degrees, 40, 0.5).lightStrength;
      expect(now).toBeGreaterThanOrEqual(before);
      expect(now - before).toBeLessThan(PROFILE.sunStrength * 0.03);
      before = now;
    }
  });

  it('works without a moon', () => {
    const night = lightWithSunAt(-30);
    expect(night.lightFrom).toBe('none');
    expect(night.lightStrength).toBe(0);
    expect(night.moonLit).toBe(0);
  });

  it('lets the stars come out as the sky gets dark', () => {
    expect(lightWithSunAt(20).stars).toBe(0);
    expect(lightWithSunAt(-3).stars).toBe(0);
    expect(lightWithSunAt(-9).stars).toBeGreaterThan(0.2);
    expect(lightWithSunAt(-9).stars).toBeLessThan(0.8);
    expect(lightWithSunAt(-15).stars).toBe(1);
  });

  it('switches the lamps on at dusk', () => {
    expect(lightWithSunAt(10).lamps).toBe(0);
    expect(lightWithSunAt(2).lamps).toBe(0);
    expect(lightWithSunAt(-1).lamps).toBeGreaterThan(0.2);
    expect(lightWithSunAt(-1).lamps).toBeLessThan(0.8);
    expect(lightWithSunAt(-5).lamps).toBe(1);
    expect(lightWithSunAt(-40).lamps).toBe(1);
  });

  it('passes on how the sky has turned', () => {
    const light = sceneLight({ elevation: -0.5, azimuth: 0 }, PROFILE, {
      starsTurn: 1.25,
      pole: { x: 0, y: 0.6, z: -0.8 },
    });
    expect(light.starsTurn).toBe(1.25);
    expect(light.pole).toEqual({ x: 0, y: 0.6, z: -0.8 });
  });
});

describe('sceneLight in weather', () => {
  const moon = { position: { elevation: 50 * DEG, azimuth: 150 * DEG }, phase: 0.5 };
  const lightIn = (weather: WeatherId, degrees: number) =>
    sceneLight(
      { elevation: degrees * DEG, azimuth: 270 * DEG },
      PROFILE,
      { moon },
      WEATHERS[weather],
    );

  it('is exactly the light without weather on a clear day, at every hour', () => {
    for (const degrees of [-40, -12, -5, -1, 0, 3, 12, 30, 68]) {
      const sun = { elevation: degrees * DEG, azimuth: 270 * DEG };
      const plain = sceneLight(sun, PROFILE, { moon });
      const clear = sceneLight(sun, PROFILE, { moon }, WEATHERS.clear);
      expect(clear).toEqual(plain);
      expect(clear.cloudCover).toBe(0);
      expect(clear.hazeAsSky).toBe(0);
    }
  });

  it('has no sunlight and no shadows under an overcast sky or in fog', () => {
    for (const weather of ['overcast', 'fog'] as const) {
      const light = lightIn(weather, 45);
      expect(light.sunStrength).toBe(0);
      expect(light.lightStrength).toBe(0);
      // The light comes from the whole sky instead, and there is more of it.
      expect(light.skyLightStrength).toBeGreaterThan(lightIn('clear', 45).skyLightStrength * 1.4);
    }
    expect(brightness(lightIn('overcast', 45).disc)).toBe(0);
  });

  it('gives the land less light on a veiled night than on a clear one, not more', () => {
    const clear = lightIn('clear', -30).skyLightStrength;
    for (const weather of ['hazy', 'overcast', 'fog'] as const) {
      expect(lightIn(weather, -30).skyLightStrength).toBeLessThan(clear);
      expect(lightIn(weather, -30).skyLightStrength).toBeGreaterThan(clear * 0.2);
    }
    expect(lightIn('windy', -30).skyLightStrength).toBe(clear);
  });

  it('has no moonlight and no stars under an overcast sky', () => {
    const clear = lightIn('clear', -30);
    expect(clear.lightFrom).toBe('moon');
    expect(clear.lightStrength).toBeGreaterThan(0);
    expect(clear.stars).toBeGreaterThan(0.9);
    const overcast = lightIn('overcast', -30);
    expect(overcast.lightStrength).toBe(0);
    expect(overcast.stars).toBe(0);
    expect(lightIn('fog', -30).stars).toBe(0);
    expect(lightIn('hazy', -30).stars).toBeGreaterThan(0);
    expect(lightIn('hazy', -30).stars).toBeLessThan(clear.stars);
  });

  it('dims the sun in haze and nearly leaves it alone in wind', () => {
    const clear = lightIn('clear', 45).sunStrength;
    expect(lightIn('hazy', 45).sunStrength).toBeCloseTo(clear * WEATHERS.hazy.sun, 9);
    expect(lightIn('hazy', 45).sunStrength).toBeLessThan(clear);
    expect(lightIn('windy', 45).sunStrength).toBeGreaterThan(clear * 0.9);
  });

  it('shortens the view: a little under cloud, much in haze, to 300 m in fog', () => {
    const clear = lightIn('clear', 45);
    expect(lightIn('windy', 45).hazeEnd).toBe(clear.hazeEnd);
    expect(lightIn('windy', 45).hazeStart).toBe(clear.hazeStart);
    expect(lightIn('overcast', 45).hazeEnd).toBeLessThan(clear.hazeEnd);
    expect(lightIn('hazy', 45).hazeEnd).toBeLessThan(lightIn('overcast', 45).hazeEnd);
    const fog = lightIn('fog', 45);
    expect(fog.hazeEnd).toBe(300);
    // Fog begins right in front of the camera.
    expect(fog.hazeStart).toBeLessThan(10);
    for (const id of WEATHER_IDS) {
      const light = lightIn(id, 45);
      expect(light.hazeStart).toBeLessThan(light.hazeEnd);
    }
  });

  it('never lets one see further than the weather allows, however clear the place', () => {
    const farPlace = { ...PROFILE, hazeStart: 3000, hazeEnd: 13000 };
    const at = (weather: WeatherId) =>
      sceneLight({ elevation: 0.8, azimuth: 2 }, farPlace, {}, WEATHERS[weather]);
    expect(at('clear').hazeEnd).toBe(13000);
    expect(at('hazy').hazeEnd).toBe(WEATHERS.hazy.visibilityMost);
    expect(at('overcast').hazeEnd).toBe(WEATHERS.overcast.visibilityMost);
    expect(at('fog').hazeEnd).toBe(300);
  });

  it('takes the blue out of the sky: all of it in fog and under cloud, some in haze', () => {
    const blueness = (colour: Rgb): number => colour[2] / Math.max(colour[0], 1e-9);
    const clear = lightIn('clear', 45);
    for (const weather of ['overcast', 'fog'] as const) {
      const light = lightIn(weather, 45);
      // One colour from the horizon to straight up.
      for (let i = 0; i < 3; i++) {
        expect(light.zenith[i]).toBeCloseTo(light.horizon[i] ?? Number.NaN, 12);
      }
      expect(blueness(light.horizon)).toBeLessThan(blueness(clear.zenith));
      expect(light.hazeAsSky).toBe(1);
    }
    const hazy = lightIn('hazy', 45);
    expect(blueness(hazy.zenith)).toBeLessThan(blueness(clear.zenith));
    expect(blueness(hazy.zenith)).toBeGreaterThan(blueness(lightIn('fog', 45).zenith));
    expect(lightIn('windy', 45).zenith).toEqual(clear.zenith);
    expect(lightIn('windy', 45).hazeAsSky).toBe(0);
  });

  it('is darker under an overcast sky than in fog, and both darker at night than by day', () => {
    expect(brightness(lightIn('overcast', 45).horizon)).toBeLessThan(
      brightness(lightIn('fog', 45).horizon),
    );
    for (const weather of ['hazy', 'overcast', 'fog'] as const) {
      expect(brightness(lightIn(weather, -30).horizon)).toBeLessThan(
        brightness(lightIn(weather, 45).horizon) * 0.1,
      );
    }
  });

  it('gives the clouds a bright and a dark colour, grey and heavy when overcast', () => {
    for (const weather of ['hazy', 'overcast', 'windy'] as const) {
      const light = lightIn(weather, 45);
      expect(light.cloudCover).toBe(WEATHERS[weather].cloud.cover);
      expect(brightness(light.cloudLit)).toBeGreaterThan(brightness(light.cloudShade));
    }
    expect(brightness(lightIn('overcast', 45).cloudLit)).toBeLessThan(
      brightness(lightIn('windy', 45).cloudLit),
    );
    // At night clouds are dark shapes, by sunset they take the colour of the low sun.
    expect(brightness(lightIn('windy', -30).cloudLit)).toBeLessThan(
      brightness(lightIn('windy', 45).cloudLit) * 0.05,
    );
    const sunset = lightIn('windy', 2).cloudLit;
    expect(sunset[0]).toBeGreaterThan(sunset[2]);
  });

  it('does not change when lamps come on or how bright the picture is made', () => {
    for (const degrees of [-30, -2, 10, 45]) {
      for (const id of WEATHER_IDS) {
        expect(lightIn(id, degrees).lamps).toBe(lightIn('clear', degrees).lamps);
        expect(lightIn(id, degrees).exposure).toBe(lightIn('clear', degrees).exposure);
      }
    }
  });
});
