import { DirectionalLight, Fog, HemisphereLight, type Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { sceneLight } from '../sky/skyModel';
import { shownColour } from '../sky/toneMap';
import { WEATHERS } from '../sky/weather';
import type { LightingProfile } from '../world/environment';
import { aimSun, applyHaze, applyLight, type BaseScene, createBaseScene } from './baseScene';
import { CASCADES } from './sunShadows';

const DEG = Math.PI / 180;
const PROFILE: LightingProfile = {
  sky: [150, 190, 230],
  hazeStart: 420,
  hazeEnd: 2600,
  sunColor: 0xfff4e0,
  sunStrength: 2.5,
  skyLightColor: 0xcfe2ff,
  groundLightColor: 0x4a5a3a,
  skyLightStrength: 0.9,
};

const horizonOf = (base: BaseScene): number[] =>
  (base.sky.mesh.material.uniforms.uHorizon?.value as Vector3).toArray();

const lightAt = (degrees: number) =>
  sceneLight({ elevation: degrees * DEG, azimuth: 120 * DEG }, PROFILE);

describe('createBaseScene', () => {
  it('is an empty stage: a sky, haze and lights, and nothing of any place', () => {
    const { scene, sky, skyLight, sun } = createBaseScene(64);
    expect(scene.fog).toBeInstanceOf(Fog);
    // The sky is drawn, not a flat colour behind the picture.
    expect(scene.background).toBeNull();
    expect(scene.children).toContain(sky.mesh);
    expect(scene.children).toContain(skyLight);
    expect(skyLight).toBeInstanceOf(HemisphereLight);
    expect(sun.lights).toHaveLength(CASCADES.length);
    for (const child of scene.children) {
      const known =
        child === sky.mesh ||
        child === skyLight ||
        sun.lights.some((light) => child === light || child === light.target);
      expect(known).toBe(true);
    }
  });

  it('has no directional light but the sun', () => {
    const { scene, sun } = createBaseScene(64);
    const found: DirectionalLight[] = [];
    scene.traverse((object) => {
      if (object instanceof DirectionalLight) {
        found.push(object);
      }
    });
    expect(found).toEqual(sun.lights);
  });
});

describe('applyLight', () => {
  it('gives the stage the light of a moment', () => {
    const base = createBaseScene(64);
    const light = lightAt(57);
    applyLight(base, light);

    const fog = base.scene.fog as Fog;
    expect(fog.color.toArray()).toEqual([...light.horizon]);
    expect(fog.near).toBe(420);
    expect(fog.far).toBe(2600);
    for (const lamp of base.sun.lights) {
      expect(lamp.intensity).toBe(2.5);
      expect(lamp.color.toArray()).toEqual([...light.sunColor]);
    }
    expect(base.skyLight.intensity).toBe(0.9);
    expect(base.skyLight.color.toArray()).toEqual([...light.skyLightColor]);
    expect(base.skyLight.groundColor.toArray()).toEqual([...light.groundLightColor]);
    expect(horizonOf(base)).toEqual([...light.horizon]);
  });

  it('fades far things into the very colour the sky has at the horizon', () => {
    const base = createBaseScene(64);
    for (const degrees of [57, 3, -5, -30]) {
      applyLight(base, lightAt(degrees));
      expect((base.scene.fog as Fog).color.toArray()).toEqual(horizonOf(base));
    }
  });

  it('switches the sun off at night', () => {
    const base = createBaseScene(64);
    applyLight(base, lightAt(-20));
    expect(base.sun.lights.every((lamp) => lamp.intensity === 0)).toBe(true);
    expect(base.skyLight.intensity).toBeGreaterThan(0);
  });
});

describe('aimSun', () => {
  it('points every light of the sun the way the sunlight comes', () => {
    const base = createBaseScene(64);
    const light = lightAt(40);
    applyLight(base, light);
    aimSun(base, {
      sunDirection: light.sunDirection,
      aircraft: { x: 30, y: 12, z: -8 },
      ground: 0,
      camera: { x: 30, y: 14, z: -2 },
      view: { x: 0, y: -0.3, z: -0.954 },
      moment: 0,
    });
    for (const lamp of base.sun.lights) {
      const beam = lamp.position.clone().sub(lamp.target.position).normalize();
      expect(beam.x).toBeCloseTo(light.sunDirection.x, 9);
      expect(beam.y).toBeCloseTo(light.sunDirection.y, 9);
      expect(beam.z).toBeCloseTo(light.sunDirection.z, 9);
    }
  });
});

describe('applyHaze', () => {
  const sun = { elevation: 50 * DEG, azimuth: 120 * DEG };
  const hazeOf = (base: BaseScene): number[] => (base.scene.fog as Fog).color.toArray();

  it('leaves the haze of a clear day the colour of the horizon, whatever the exposure', () => {
    const base = createBaseScene(64);
    const light = sceneLight(sun, PROFILE);
    applyLight(base, light);
    const before = hazeOf(base);
    applyHaze(base, light, 1);
    expect(hazeOf(base)).toEqual(before);
    applyHaze(base, light, 2.5);
    expect(hazeOf(base)).toEqual(before);
    expect(before[2]).toBeCloseTo(light.horizon[2], 6);
  });

  it('gives fog the colour the sky is shown in, at the exposure of the picture', () => {
    const base = createBaseScene(64);
    const light = sceneLight(sun, PROFILE, {}, WEATHERS.fog);
    applyLight(base, light);
    for (const exposure of [1, 1.6]) {
      applyHaze(base, light, exposure);
      const shown = shownColour(light.horizon, exposure);
      const haze = hazeOf(base);
      for (let i = 0; i < 3; i++) {
        expect(haze[i]).toBeCloseTo(shown[i] ?? Number.NaN, 6);
      }
    }
  });

  it('goes part of the way in haze', () => {
    const base = createBaseScene(64);
    const light = sceneLight(sun, PROFILE, {}, WEATHERS.hazy);
    applyLight(base, light);
    applyHaze(base, light, 1);
    const shown = shownColour(light.horizon, 1);
    const haze = hazeOf(base);
    for (let i = 0; i < 3; i++) {
      const raw = light.horizon[i] ?? Number.NaN;
      const want = raw + ((shown[i] ?? Number.NaN) - raw) * WEATHERS.hazy.veil;
      expect(haze[i]).toBeCloseTo(want, 6);
    }
  });
});

describe('applyHaze for a post-processed picture', () => {
  const sun = { elevation: 50 * DEG, azimuth: 120 * DEG };

  it('leaves fog the colour of the horizon: sky and haze are shown through the same curve', () => {
    const base = createBaseScene(64);
    const light = sceneLight(sun, PROFILE, {}, WEATHERS.fog);
    applyLight(base, light);
    applyHaze(base, light, 1.6, true);

    const haze = (base.scene.fog as Fog).color.toArray();
    for (let i = 0; i < 3; i++) {
      expect(haze[i]).toBeCloseTo(light.horizon[i] ?? Number.NaN, 6);
    }
    // Drawn straight to the screen, the same fog is given the colour as it is shown.
    applyHaze(base, light, 1.6);
    expect((base.scene.fog as Fog).color.toArray()[0]).not.toBeCloseTo(light.horizon[0], 3);
  });
});
