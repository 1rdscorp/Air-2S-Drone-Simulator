import { BackSide, type Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { LightingProfile } from '../world/environment';
import { SkyDome, SUN_DISC_DEG } from './skyDome';
import { sceneLight } from './skyModel';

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

  it('draws the sun as a small disc with a soft rim', () => {
    const edge = new SkyDome().mesh.material.uniforms.uDiscEdge?.value as number[];
    const middle = Math.cos((SUN_DISC_DEG / 2) * (Math.PI / 180));
    expect(edge[0]).toBeLessThan(middle);
    expect(edge[1]).toBeGreaterThan(middle);
    expect(edge[1]).toBeLessThan(1);
  });
});
