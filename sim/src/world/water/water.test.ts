import { Group, type Mesh, type ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import type { LightingProfile } from '../environment';
import { Water } from './water';
import type { WaterLook } from './waterMaterial';
import { makeWaves, waveHeight } from './waves';

const LIGHTING: LightingProfile = {
  sky: [126, 174, 228],
  hazeStart: 1500,
  hazeEnd: 13000,
  sunColor: 0xfff4e2,
  sunStrength: 2.9,
  skyLightColor: 0xcfe0ff,
  groundLightColor: 0x5a6048,
  skyLightStrength: 1.25,
};
const LOOK: WaterLook = {
  shallow: 0x4fa79a,
  deep: 0x0d3a4c,
  foam: 0xffffff,
  depthFade: 5,
  clarity: 2,
  foamDepth: 0.2,
};
const waves = makeWaves(1, {
  headingDeg: 40,
  spreadDeg: 30,
  height: 0.3,
  longest: 9,
  shortest: 2,
  count: 4,
  ripple: 0.1,
  rippleLongest: 1,
  rippleShortest: 0.25,
});

/** A pond 50 m across at (100, -200), 2 m above zero, in a bowl 6 m deep at the middle. */
const pond = { x: 100, z: -200, radius: 25 };
const bowl = (x: number, z: number): number =>
  2 - 6 * (1 - Math.hypot(x - pond.x, z - pond.z) / pond.radius);

function makePond() {
  const root = new Group();
  const water = new Water({
    root,
    level: 2,
    waves,
    look: LOOK,
    lighting: LIGHTING,
    seed: 1,
    bounds: pond,
    bed: bowl,
    reach: 500,
    segments: 32,
  });
  const mesh = root.getObjectByName('water') as Mesh;
  const uniforms = (mesh.material as ShaderMaterial).uniforms;
  return { root, water, mesh, uniforms };
}

describe('Water', () => {
  it('is its level plus the waves, inside its rim only', () => {
    const { water } = makePond();

    expect(water.heightAt(100, -200, 3)).toBe(2 + waveHeight(waves.shape, 100, -200, 3));
    expect(water.heightAt(110, -190, 0)).toBeCloseTo(2, 0);
    expect(water.heightAt(100 + 25.1, -200, 0)).toBeNull();
    expect(water.covers(100 + 24.9, -200)).toBe(true);
    expect(water.crest).toBeCloseTo(0.3, 9);
  });

  it('has no rim when it is not given one', () => {
    const water = new Water({
      root: new Group(),
      level: 0,
      waves,
      look: LOOK,
      lighting: LIGHTING,
      seed: 1,
      reach: 500,
      segments: 32,
    });

    expect(water.heightAt(5000, -9000, 0)).not.toBeNull();
  });

  it('measures the depth over its bed once, for colour and foam', () => {
    const { uniforms } = makePond();
    const map = uniforms.uDepthMap?.value as { image: { data: Uint16Array; width: number } };
    const area = uniforms.uDepthArea?.value as { x: number; y: number; z: number; w: number };

    expect(area.w).toBe(1);
    // The square reaches a little beyond the rim on every side.
    expect(area.x).toBeLessThan(pond.x - pond.radius);
    expect(1 / area.z).toBeGreaterThan(pond.radius * 2);
    expect(map.image.width).toBeGreaterThanOrEqual(16);
    expect(map.image.data.length).toBe(map.image.width ** 2);
    // Not all the same: deep in the middle, none at the rim.
    expect(new Set(map.image.data).size).toBeGreaterThan(20);
  });

  it('travels with the viewer and moves with simulated time', () => {
    const { water, uniforms, mesh } = makePond();
    const swing = (): number => (uniforms.uWaves?.value as { w: number }[])[0]?.w ?? NaN;

    water.update(0, { x: 90, y: 30, z: -210 });
    const before = swing();
    water.update(2.5, { x: 95, y: 30, z: -180 });

    expect((uniforms.uCentre?.value as { x: number; y: number }).x).toBe(95);
    expect((uniforms.uCentre?.value as { x: number; y: number }).y).toBe(-180);
    expect(swing()).not.toBe(before);
    expect(mesh.visible).toBe(true);
    expect(mesh.frustumCulled).toBe(false);
    // The same time gives the same picture.
    water.update(0, { x: 90, y: 30, z: -210 });
    expect(swing()).toBe(before);
  });

  it('is not drawn from further away than it reaches', () => {
    const { water, mesh } = makePond();

    water.update(0, { x: 100 + 600, y: 30, z: -200 });

    expect(mesh.visible).toBe(false);
  });

  it('takes itself out of the scene when it is given back', () => {
    const { water, root } = makePond();

    water.dispose();

    expect(root.children).toHaveLength(0);
  });
});
