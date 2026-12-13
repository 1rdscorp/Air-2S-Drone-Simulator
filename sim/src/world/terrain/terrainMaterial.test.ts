import { MeshStandardMaterial, RepeatWrapping } from 'three';
import { describe, expect, it } from 'vitest';
import {
  createDetailTexture,
  createTerrainMaterial,
  DETAIL_TEXTURE_PX,
  type TerrainLook,
} from './terrainMaterial';

const LOOK: TerrainLook = {
  low: 0x224422,
  mid: 0x448844,
  high: 0xcccc88,
  steep: 0x777777,
  lowBelow: -30,
  lowBlend: 20,
  highAbove: 22,
  highBlend: 25,
  steepFrom: 25,
  steepTo: 35,
  borderWander: 8,
  grain: 0.3,
};

/** The grey value of each pixel, 0 to 255. */
function greys(seed: number): Uint8Array {
  const data = createDetailTexture(seed).image.data as Uint8Array;
  return data.filter((_, index) => index % 4 === 0);
}

describe('the speckle texture', () => {
  it('is a square of grey pixels that repeats', () => {
    const texture = createDetailTexture(1);
    const data = texture.image.data as Uint8Array;

    expect(texture.image.width).toBe(DETAIL_TEXTURE_PX);
    expect(texture.image.height).toBe(DETAIL_TEXTURE_PX);
    expect(texture.wrapS).toBe(RepeatWrapping);
    expect(texture.wrapT).toBe(RepeatWrapping);
    for (let i = 0; i < data.length; i += 4) {
      expect(data[i + 1]).toBe(data[i]);
      expect(data[i + 2]).toBe(data[i]);
      expect(data[i + 3]).toBe(255);
    }
  });

  it('is the same for the same seed and different for another', () => {
    expect(greys(4)).toEqual(greys(4));
    expect(greys(5)).not.toEqual(greys(4));
  });

  it('is light and dark in about equal measure, so it does not change the colour on average', () => {
    const values = greys(1);
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;

    expect(mean).toBeGreaterThan(110);
    expect(mean).toBeLessThan(145);
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(80);
  });

  it('has no seam: the last column runs into the first as smoothly as any two neighbours', () => {
    const values = greys(1);
    const size = DETAIL_TEXTURE_PX;
    const at = (x: number, y: number): number => values[y * size + x] ?? 0;
    let acrossTheSeam = 0;
    let inside = 0;
    for (let y = 0; y < size; y++) {
      acrossTheSeam += Math.abs(at(size - 1, y) - at(0, y)) + Math.abs(at(y, size - 1) - at(y, 0));
      inside += Math.abs(at(40, y) - at(41, y)) + Math.abs(at(y, 40) - at(y, 41));
    }

    expect(acrossTheSeam).toBeLessThan(inside * 2);
  });
});

describe('the land material', () => {
  /** What the renderer hands a material to change: the shader texts and the values. */
  const shader = () => ({
    uniforms: {} as Record<string, unknown>,
    vertexShader: 'A\n#include <common>\nB\n#include <begin_vertex>\nC',
    fragmentShader: 'D\n#include <common>\nE\n#include <map_fragment>\nF',
  });
  type Compile = (target: ReturnType<typeof shader>, renderer: null) => void;

  it('is the standard lit material, rough and not metallic', () => {
    const material = createTerrainMaterial(LOOK, createDetailTexture(1));

    expect(material).toBeInstanceOf(MeshStandardMaterial);
    expect(material.roughness).toBe(1);
    expect(material.metalness).toBe(0);
  });

  it('passes the look on as numbers: colours, heights, and slopes as cosines', () => {
    const detail = createDetailTexture(1);
    const { uniforms } = createTerrainMaterial(LOOK, detail).userData;

    expect(uniforms.uTerrainMid.value.getHexString()).toBe('448844');
    expect(uniforms.uTerrainSteep.value.getHexString()).toBe('777777');
    expect(uniforms.uTerrainHeights.value.toArray()).toEqual([-30, 20, 22, 25]);
    const [complete, begins] = uniforms.uTerrainSteepness.value.toArray();
    expect(complete).toBeCloseTo(Math.cos((35 * Math.PI) / 180), 9);
    expect(begins).toBeCloseTo(Math.cos((25 * Math.PI) / 180), 9);
    expect(complete).toBeLessThan(begins ?? 0); // steeper ground points less upward
    expect(uniforms.uTerrainDetail.value.z).toBe(0.3);
    expect(uniforms.uTerrainWander.value).toBe(8);
    expect(uniforms.uTerrainDetailMap.value).toBe(detail);
  });

  it('adds its colouring to the renderer’s shader and keeps everything that was there', () => {
    const material = createTerrainMaterial(LOOK, createDetailTexture(1));
    const target = shader();

    (material.onBeforeCompile as unknown as Compile)(target, null);

    expect(target.uniforms).toMatchObject(material.userData.uniforms);
    expect(target.vertexShader).toMatch(
      /^A\n#include <common>\n[\s\S]*varying vec3 vTerrainPosition/,
    );
    expect(target.vertexShader).toMatch(
      /#include <begin_vertex>\n[\s\S]*vTerrainPosition = [\s\S]*\nC$/,
    );
    expect(target.fragmentShader).toMatch(
      /#include <map_fragment>\n[\s\S]*diffuseColor\.rgb = [\s\S]*\nF$/,
    );
    expect(target.fragmentShader).toContain('uniform sampler2D uTerrainDetailMap;');
    expect(target.fragmentShader.startsWith('D\n#include <common>')).toBe(true);
  });

  it('fails loudly if the renderer’s shader has changed and there is nothing to build on', () => {
    const material = createTerrainMaterial(LOOK, createDetailTexture(1));
    const target = { ...shader(), fragmentShader: 'no markers here' };

    expect(() => {
      (material.onBeforeCompile as unknown as Compile)(target, null);
    }).toThrow(/Terrain material/);
  });

  it('shows ground cover only for a look that has a colour for it', () => {
    const plain = createTerrainMaterial(LOOK, createDetailTexture(1));
    const wooded = createTerrainMaterial({ ...LOOK, cover: 0x112211 }, createDetailTexture(1));

    expect(plain.defines?.TERRAIN_COVER).toBeUndefined();
    expect(wooded.defines?.TERRAIN_COVER).toBe('');
    expect(wooded.userData.uniforms.uTerrainCover.value.getHexString()).toBe('112211');
    expect(wooded.customProgramCacheKey()).not.toBe(plain.customProgramCacheKey());
  });

  it('is compiled once for all land, apart from other standard materials', () => {
    const a = createTerrainMaterial(LOOK, createDetailTexture(1));

    expect(a.customProgramCacheKey()).toBe('terrain');
    expect(new MeshStandardMaterial().customProgramCacheKey()).not.toBe('terrain');
  });

  it('makes ground wet and shining below a height, only for a look that asks for it', () => {
    const dry = createTerrainMaterial(LOOK, createDetailTexture(1));
    const wet = createTerrainMaterial(
      { ...LOOK, wet: { color: 0x998866, below: 0.5, blend: 0.6 } },
      createDetailTexture(1),
    );
    const target = {
      ...shader(),
      fragmentShader:
        'D\n#include <common>\nE\n#include <map_fragment>\nF\n#include <roughnessmap_fragment>\nG',
    };

    (wet.onBeforeCompile as unknown as Compile)(target, null);

    expect(dry.defines?.TERRAIN_WET).toBeUndefined();
    expect(wet.defines?.TERRAIN_WET).toBe('');
    expect(wet.userData.uniforms.uTerrainWet.value.getHexString()).toBe('998866');
    expect(wet.userData.uniforms.uTerrainWetHeights.value.toArray()).toEqual([0.5, 0.6]);
    expect(target.fragmentShader).toMatch(
      /#include <roughnessmap_fragment>\n[\s\S]*roughnessFactor = mix\([\s\S]*\nG$/,
    );
    expect(wet.customProgramCacheKey()).not.toBe(dry.customProgramCacheKey());
    // Dry land does not need the renderer to have anything about roughness to build on.
    expect(() => {
      (dry.onBeforeCompile as unknown as Compile)(shader(), null);
    }).not.toThrow();
    expect(() => {
      (wet.onBeforeCompile as unknown as Compile)(shader(), null);
    }).toThrow(/roughnessmap_fragment/);
  });

  it('shows the rock of a cliff on very steep ground, only for a look that asks for it', () => {
    const plain = createTerrainMaterial(LOOK, createDetailTexture(1));
    const rocky = createTerrainMaterial(
      { ...LOOK, cliff: { color: 0x996644, from: 36, to: 50, above: 9 } },
      createDetailTexture(1),
    );
    const target = shader();

    (rocky.onBeforeCompile as unknown as Compile)(target, null);

    expect(plain.defines?.TERRAIN_CLIFF).toBeUndefined();
    expect(rocky.defines?.TERRAIN_CLIFF).toBe('');
    expect(rocky.userData.uniforms.uTerrainCliff.value.getHexString()).toBe('996644');
    const [complete, begins, above] = rocky.userData.uniforms.uTerrainCliffness.value.toArray();
    expect(complete).toBeCloseTo(Math.cos((50 * Math.PI) / 180), 9);
    expect(begins).toBeCloseTo(Math.cos((36 * Math.PI) / 180), 9);
    expect(above).toBe(9);
    expect(target.fragmentShader).toContain('uTerrainCliff');
    // The two are different programs for the graphics card.
    expect(rocky.customProgramCacheKey()).not.toBe(plain.customProgramCacheKey());
  });
});
