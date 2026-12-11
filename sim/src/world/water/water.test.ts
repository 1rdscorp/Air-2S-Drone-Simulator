import { Group, type Mesh, type ShaderMaterial, type Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { defaultLight, lightAt } from '../../sky/timeOfDay';
import type { LightingProfile } from '../environment';
import { measureDepths, Water } from './water';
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

  it('lets everything drift without a jump, however long the flight', () => {
    const { water, uniforms } = makePond();
    const viewer = { x: 90, y: 30, z: -210 };
    const read = (time: number): number[] => {
      water.update(time, viewer);
      const drift = uniforms.uDrift?.value as { x: number; y: number; z: number; w: number };
      const caps = uniforms.uCapDrift?.value as { x: number; y: number };
      return [drift.x, drift.y, drift.z, drift.w, caps.x, caps.y];
    };
    // The pattern repeats once per turn, so how far it moved is what is left of a turn.
    const moved = (from: number, to: number): number => {
      const part = Math.abs(to - from) % 1;
      return Math.min(part, 1 - part);
    };

    // Ten minutes in steps of a twentieth of a second: every drift wraps several times.
    const stepS = 0.05;
    const wraps = [0, 0, 0, 0, 0, 0];
    let before = read(0);
    for (let tick = 1; tick <= 12000; tick++) {
      const now = read(tick * stepS);
      now.forEach((turn, i) => {
        const was = before[i] ?? NaN;
        expect(Math.abs(turn)).toBeLessThan(1);
        // Never further in one step than the fastest drift goes in that time.
        expect(moved(was, turn)).toBeLessThan(0.017 * stepS + 1e-9);
        expect(moved(was, turn)).toBeGreaterThan(0);
        if (Math.abs(turn - was) > 0.5) wraps[i] = (wraps[i] ?? 0) + 1;
      });
      before = now;
    }
    expect(wraps.every((count) => count >= 2)).toBe(true);

    // The patches of whitecaps drift slower than the foam, and do not notice its wrap:
    // the foam's first turn is over after 1 / 0.017 s.
    const justBefore = read(58.8);
    const justAfter = read(58.85);
    expect(Math.abs((justAfter[2] ?? NaN) - (justBefore[2] ?? NaN))).toBeGreaterThan(0.9);
    expect((justAfter[4] ?? NaN) - (justBefore[4] ?? NaN)).toBeCloseTo(0.0051 * 0.05, 9);
  });

  it('adds a drift to the pattern whole or in whole multiples only', () => {
    const { mesh } = makePond();
    const shader = (mesh.material as ShaderMaterial).fragmentShader;
    const number = String.raw`(\d+\.?\d*|\.\d+)`;
    const drift = String.raw`u(?:Cap)?Drift(?:\.[xyzw]+)?`;
    const uses = shader.match(new RegExp(String.raw`[+\-*/]\s*${drift}[^,;)]*`, 'g')) ?? [];
    const after = new RegExp(String.raw`^[+-]\s*${drift}\s*(?:\*\s*${number})?\s*$`);

    // Grain, foam, surf and streaks (twice each) and the patches of whitecaps.
    expect(uses).toHaveLength(9);
    for (const use of uses) {
      const factor = after.exec(use);
      expect(factor, use).not.toBeNull();
      expect(Number.isInteger(Number(factor?.[1] ?? 1)), use).toBe(true);
    }
    // And no number in front of one either.
    expect(shader).not.toMatch(new RegExp(String.raw`${number}\s*[*/]\s*${drift}`));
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

describe('the depth of a sea', () => {
  /** A cone of an island at (0, 0): its top 20 m above the sea, falling by one metre in five. */
  const island = (x: number, z: number): number => 20 - Math.hypot(x, z) / 5;
  const area = { x0: -1000, z0: -1000, side: 2000 };

  it('is measured pixel by pixel where it is shallow, and is as good as that where it is deep', () => {
    const exact = measureDepths(area, 512, 0, island, false);
    const quick = measureDepths(area, 512, 0, island, true);

    let shallow = 0;
    for (let i = 0; i < exact.length; i++) {
      const depth = exact[i] ?? 0;
      if (depth < 20) {
        shallow++;
        expect(quick[i]).toBe(depth);
      } else {
        // Filled in from the corners of its block: right to within a few metres.
        expect(Math.abs((quick[i] ?? 0) - depth)).toBeLessThan(4);
      }
    }
    expect(shallow).toBeGreaterThan(500);
  });

  it('asks for far fewer depths than there are pixels', () => {
    let asked = 0;
    measureDepths(
      area,
      256,
      0,
      (x, z) => {
        asked++;
        return island(x, z);
      },
      true,
    );

    expect(asked).toBeLessThan((256 * 256) / 4);
  });

  it('is kept between a little above the water and 80 m', () => {
    const depths = measureDepths(area, 64, 0, (x) => (x < 0 ? -500 : 100), false);

    expect(Math.min(...depths)).toBe(-6);
    expect(Math.max(...depths)).toBe(80);
  });

  it('is handed to the picture for the square it was asked for; beyond it the sea is simply deep', () => {
    const root = new Group();
    const water = new Water({
      root,
      level: 0,
      waves,
      look: { ...LOOK, whitecaps: 0.6 },
      lighting: LIGHTING,
      seed: 3,
      bed: island,
      depthArea: { x: 0, z: 0, side: 2000 },
      depth: 60,
    });
    const uniforms = ((root.getObjectByName('water') as Mesh).material as ShaderMaterial).uniforms;
    const map = uniforms.uDepthMap?.value as { image: { width: number } };

    expect(uniforms.uDepthArea?.value).toMatchObject({ x: -1000, y: -1000, z: 1 / 2000, w: 1 });
    expect(map.image.width).toBe(667); // one depth to every 3 m
    expect(uniforms.uOpenDepth?.value).toBe(60);
    expect(uniforms.uBody?.value).toMatchObject({ z: 0 }); // no rim
    expect(uniforms.uCaps?.value).toMatchObject({ x: 0.6, y: water.crest });
    expect(water.heightAt(5000, 5000, 0)).not.toBeNull();
    water.dispose();
  });

  it('has no whitecaps unless its look asks for them', () => {
    const { uniforms } = makePond();

    expect(uniforms.uCaps?.value).toMatchObject({ x: 0 });
  });
});

describe('the sea off a straight coast', () => {
  // Land to the north, falling evenly into the sea: 1 m deeper for every 20 m south.
  const shore = (_x: number, z: number): number => -z / 20;
  const make = (look: WaterLook = LOOK) => {
    const root = new Group();
    const water = new Water({
      root,
      level: 0,
      waves,
      look,
      lighting: LIGHTING,
      seed: 3,
      bed: shore,
      depthArea: { x: 0, z: 400, side: 1024, beyond: 'edge' },
      depthMapPx: 512,
    });
    const uniforms = ((root.getObjectByName('water') as Mesh).material as ShaderMaterial).uniforms;
    return { water, uniforms };
  };

  it('is measured as finely as asked, and carries on beyond its square as at the edge', () => {
    const { water, uniforms } = make();
    const map = uniforms.uDepthMap?.value as { image: { width: number } };

    expect(map.image.width).toBe(512);
    expect(uniforms.uDepthArea?.value).toMatchObject({ x: -512, y: -112, z: 1 / 1024, w: 2 });
    water.dispose();
  });

  it('does not measure land that stands high and dry, pixel by pixel', () => {
    let asked = 0;
    const depths = measureDepths(
      { x0: -512, z0: -1000, side: 1024 },
      256,
      0,
      (x, z) => {
        asked++;
        return shore(x, z);
      },
      true,
    );

    // Everything north of z = -120 is more than 6 m above the sea: most of this square.
    expect(asked).toBeLessThan((256 * 256) / 4);
    expect(Math.min(...depths)).toBe(-6);
    expect(depths.at(-1)).toBeCloseTo(-shore(0, -1000 + 1024 - 2), 6); // the last pixel: in the sea
  });

  it('has lines of surf only when its look asks for them, timed in simulated seconds', () => {
    const plain = make();
    const surfed = make({ ...LOOK, surf: { depth: 2, lines: 3, period: 8 } });

    expect(plain.uniforms.uSurf?.value).toMatchObject({ x: 0 });
    expect(surfed.uniforms.uSurf?.value).toMatchObject({ x: 2, y: 3 });
    surfed.water.update(2, { x: 0, y: 10, z: 0 });
    expect(surfed.uniforms.uSurfTurn?.value).toBeCloseTo(0.25, 9);
    surfed.water.update(10, { x: 0, y: 10, z: 0 });
    expect(surfed.uniforms.uSurfTurn?.value).toBeCloseTo(0.25, 9);
    plain.water.dispose();
    surfed.water.dispose();
  });
  it('mirrors a clear morning until it is told the time of day', () => {
    const { water, uniforms } = makePond();
    const morning = defaultLight(LIGHTING);
    const value = (name: string): number[] => (uniforms[name]?.value as Vector3).toArray();

    expect(value('uSky')).toEqual([...morning.horizon]);
    expect(value('uZenith')).toEqual([...morning.zenith]);
    expect(value('uSunDirection')[1]).toBeCloseTo(morning.sunDirection.y, 9);
    expect(value('uSunLight')[0]).toBeCloseTo(morning.sunColor[0] * morning.sunStrength, 9);
    expect(value('uBodyLight')[1]).toBeGreaterThan(0.5);
    water.dispose();
  });

  it('takes its sky, its sun and the light on it from the light of the moment', () => {
    const { water, uniforms } = makePond();
    const value = (name: string): number[] => (uniforms[name]?.value as Vector3).toArray();
    const noon = value('uBodyLight');

    const sunset = lightAt({ hour: 19.6, day: 172, latitudeDeg: 45 }, LIGHTING);
    water.update(0, { x: 0, y: 10, z: 0 }, sunset);
    expect(value('uSky')).toEqual([...sunset.horizon]);
    expect(value('uZenith')).toEqual([...sunset.zenith]);
    expect(value('uSunDirection')).toEqual([
      sunset.sunDirection.x,
      sunset.sunDirection.y,
      sunset.sunDirection.z,
    ]);
    // A low, red sun: far less light on the water, and less blue in it than red.
    expect(value('uBodyLight')[1]).toBeLessThan((noon[1] ?? 0) * 0.5);
    expect(value('uSunLight')[2]).toBeLessThan((value('uSunLight')[0] ?? 0) * 0.5);

    // A night with the moon up: the moon is what glitters, coolly and far weaker.
    const night = lightAt({ hour: 0, day: 172, latitudeDeg: 45 }, LIGHTING);
    expect(night.lightFrom).toBe('moon');
    water.update(0, { x: 0, y: 10, z: 0 }, night);
    expect(value('uSunDirection')).toEqual([
      night.moonDirection.x,
      night.moonDirection.y,
      night.moonDirection.z,
    ]);
    const moonlight = value('uSunLight');
    expect(moonlight[2]).toBeGreaterThan(moonlight[0] ?? 0);
    expect(moonlight[2]).toBeLessThan(LIGHTING.sunStrength * 0.15);
    expect(value('uBodyLight')[2]).toBeGreaterThan(0);
    expect(value('uBodyLight')[2]).toBeLessThan((noon[2] ?? 0) * 0.3);

    // A night without a moon (it is new, and down with the sun): light from the sky only.
    const dark = lightAt({ hour: 0, day: 6, latitudeDeg: 45 }, LIGHTING);
    expect(dark.lightFrom).toBe('none');
    water.update(0, { x: 0, y: 10, z: 0 }, dark);
    expect(value('uSunLight')).toEqual([0, 0, 0]);
    expect(value('uBodyLight')[2]).toBeGreaterThan(0);

    // Without a light, it keeps the last one.
    water.update(1, { x: 0, y: 10, z: 0 });
    expect(value('uSunLight')).toEqual([0, 0, 0]);
    water.dispose();
  });
});
