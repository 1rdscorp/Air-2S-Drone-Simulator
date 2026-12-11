import { BackSide, type Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { LightingProfile } from '../world/environment';
import { MOON_DISC_DEG, SkyDome, STAR_GRID, STAR_SHARE, SUN_DISC_DEG } from './skyDome';
import { sceneLight } from './skyModel';
import { CLOUD_PERIOD, CLOUD_SCALE, WEATHERS } from './weather';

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

describe('SkyDome', () => {
  it('is drawn first, behind everything, wherever the camera is', () => {
    const { mesh } = new SkyDome();
    expect(mesh.name).toBe('sky');
    expect(mesh.renderOrder).toBeLessThan(0);
    expect(mesh.frustumCulled).toBe(false);
    expect(mesh.material.depthTest).toBe(false);
    expect(mesh.material.depthWrite).toBe(false);
    expect(mesh.material.side).toBe(BackSide);
    expect(mesh.castShadow).toBe(false);
  });

  it('is not hazed, and is made as bright or dark as the rest of the picture', () => {
    const { material } = new SkyDome().mesh;
    expect(material.fog).toBe(false);
    expect(material.toneMapped).toBe(true);
    expect(material.fragmentShader).toContain('#include <tonemapping_fragment>');
    expect(material.fragmentShader).toContain('#include <colorspace_fragment>');
  });

  it('turns with the camera but is never moved by it', () => {
    const { material } = new SkyDome().mesh;
    expect(material.vertexShader).toContain('viewMatrix * vec4(position, 0.0)');
  });

  it('takes its colours and the place of the sun from the light of the moment', () => {
    const dome = new SkyDome();
    const light = sceneLight({ elevation: 0.2, azimuth: 4.5 }, PROFILE);
    dome.setLight(light);
    const value = (name: string): number[] =>
      (dome.mesh.material.uniforms[name]?.value as Vector3).toArray();
    expect(value('uHorizon')).toEqual([...light.horizon]);
    expect(value('uZenith')).toEqual([...light.zenith]);
    expect(value('uGlow')).toEqual([...light.glow]);
    expect(value('uDisc')).toEqual([...light.disc]);
    expect(value('uSunDirection')).toEqual([
      light.sunDirection.x,
      light.sunDirection.y,
      light.sunDirection.z,
    ]);
  });

  it('shows the stars and the moon of the moment', () => {
    const dome = new SkyDome();
    const uniforms = dome.mesh.material.uniforms;
    const moon = { position: { elevation: 0.5, azimuth: 2 }, phase: 0.5 };
    const night = sceneLight({ elevation: -0.5, azimuth: 0.3 }, PROFILE, {
      moon,
      starsTurn: Math.PI / 2,
      pole: { x: 0, y: Math.SQRT1_2, z: -Math.SQRT1_2 },
    });
    dome.setLight(night);

    expect(uniforms.uStars?.value).toBe(1);
    expect((uniforms.uPole?.value as Vector3).toArray()).toEqual([0, Math.SQRT1_2, -Math.SQRT1_2]);
    // A quarter turn: cosine 0, and the sine with the sign the shader turns by.
    const turn = uniforms.uTurn?.value as { x: number; y: number };
    expect(turn.x).toBeCloseTo(0, 9);
    expect(Math.abs(turn.y)).toBeCloseTo(1, 9);
    expect((uniforms.uMoonDirection?.value as Vector3).toArray()).toEqual([
      night.moonDirection.x,
      night.moonDirection.y,
      night.moonDirection.z,
    ]);
    expect((uniforms.uMoonDisc?.value as Vector3).toArray()).toEqual([...night.moonDisc]);
    expect((uniforms.uMoonGlow?.value as Vector3).length()).toBeGreaterThan(0);

    dome.setLight(sceneLight({ elevation: 0.8, azimuth: 0.3 }, PROFILE, { moon }));
    expect(uniforms.uStars?.value).toBe(0);
    expect((uniforms.uMoonGlow?.value as Vector3).length()).toBe(0);
  });

  it('draws the moon about as big as the sun, and a sky with thousands of stars', () => {
    expect(MOON_DISC_DEG / SUN_DISC_DEG).toBeGreaterThan(0.5);
    expect(MOON_DISC_DEG / SUN_DISC_DEG).toBeLessThan(2);
    const stars = 6 * STAR_GRID * STAR_GRID * STAR_SHARE;
    expect(stars).toBeGreaterThan(1500);
    expect(stars).toBeLessThan(8000);
  });

  it('draws the sun as a small disc with a soft rim', () => {
    const edge = new SkyDome().mesh.material.uniforms.uDiscEdge?.value as number[];
    const middle = Math.cos((SUN_DISC_DEG / 2) * (Math.PI / 180));
    expect(edge[0]).toBeLessThan(middle);
    expect(edge[1]).toBeGreaterThan(middle);
    expect(edge[1]).toBeLessThan(1);
  });

  it('has no clouds on a clear day and those of the weather otherwise', () => {
    const dome = new SkyDome();
    const uniforms = dome.mesh.material.uniforms;
    const sun = { elevation: 0.7, azimuth: 2 };
    dome.setLight(sceneLight(sun, PROFILE));
    expect(uniforms.uCloudCover?.value).toBe(0);

    const windy = sceneLight(sun, PROFILE, {}, WEATHERS.windy);
    dome.setLight(windy);
    expect(uniforms.uCloudCover?.value).toBe(WEATHERS.windy.cloud.cover);
    expect((uniforms.uCloudLit?.value as Vector3).toArray()).toEqual([...windy.cloudLit]);
    expect((uniforms.uCloudShade?.value as Vector3).toArray()).toEqual([...windy.cloudShade]);

    dome.setLight(sceneLight(sun, PROFILE));
    expect(uniforms.uCloudCover?.value).toBe(0);
  });

  it('moves the clouds by what it is told, and draws the pattern the drift is counted in', () => {
    const dome = new SkyDome();
    const { material } = dome.mesh;
    dome.setCloudDrift(3.5, 60.25);
    expect((material.uniforms.uCloudDrift?.value as { x: number; y: number }).x).toBe(3.5);
    expect((material.uniforms.uCloudDrift?.value as { x: number; y: number }).y).toBe(60.25);
    expect(material.defines.CLOUD_PERIOD).toBe(CLOUD_PERIOD.toFixed(1));
    expect(Number(material.defines.CLOUD_SCALE)).toBe(CLOUD_SCALE);
    // Every layer of the pattern repeats after a whole number of periods.
    expect(material.fragmentShader).toContain('period *= 2.0');
    expect(material.fragmentShader).toContain('- uCloudDrift');
  });

  it('does no work for clouds when there are none', () => {
    const { fragmentShader } = new SkyDome().mesh.material;
    expect(fragmentShader).toContain('if (uCloudCover > 0.0 && height > 0.0)');
  });
});
