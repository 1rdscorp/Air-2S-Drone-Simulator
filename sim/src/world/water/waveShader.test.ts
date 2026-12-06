import { describe, expect, it } from 'vitest';
import { createWaveUniforms, setWaveTime, WAVE_HEIGHT_GLSL, WAVE_SLOTS } from './waveShader';
import { makeWaves, MAX_SHAPE_WAVES, waveHeight } from './waves';

const waves = makeWaves(3, {
  headingDeg: 200,
  spreadDeg: 30,
  height: 0.8,
  longest: 40,
  shortest: 4,
  count: 5,
  ripple: 0.1,
  rippleLongest: 1,
  rippleShortest: 0.25,
});

/**
 * The sum as the shader text does it, with the numbers the graphics card is given and in
 * its precision (32-bit). The browser test `water.spec.ts` asks the real graphics card;
 * this one shows that the numbers handed over are the right ones.
 */
function asTheCardDoesIt(uniforms: ReturnType<typeof createWaveUniforms>, x: number, z: number) {
  const f = Math.fround;
  let height = 0;
  for (let i = 0; i < MAX_SHAPE_WAVES; i++) {
    const wave = uniforms.uWaves.value[i];
    if (!wave) continue;
    const swing = f(f(f(f(wave.x) * f(x)) + f(f(wave.y) * f(z))) + f(wave.w));
    height = f(height + f(f(wave.z) * f(Math.sin(swing))));
  }
  return height;
}

describe('wave uniforms', () => {
  it('has a place for every wave: the ones that move the surface first, then the ripples', () => {
    const uniforms = createWaveUniforms(waves);

    expect(uniforms.uWaves.value).toHaveLength(WAVE_SLOTS);
    expect(uniforms.uWaveLengths.value).toHaveLength(WAVE_SLOTS);
    expect(uniforms.uWaves.value[4]?.z).toBe(waves.shape[4]?.amplitude);
    // Only five waves move this water: the sixth place stays empty.
    expect(uniforms.uWaves.value[5]?.z).toBe(0);
    expect(uniforms.uWaves.value[MAX_SHAPE_WAVES]?.z).toBe(waves.ripples[0]?.amplitude);
    expect(uniforms.uWaveLengths.value[MAX_SHAPE_WAVES]).toBe(waves.ripples[0]?.length);
  });

  it('gives the graphics card the numbers for the same height as the simulation works out', () => {
    const uniforms = createWaveUniforms(waves);
    for (const time of [0, 1.7, 250.4, 7200]) {
      setWaveTime(uniforms, waves, time);
      for (const [x, z] of [
        [0, 0],
        [12.5, -3],
        [-480, 950],
        [3000, -2500],
      ] as const) {
        const exact = waveHeight(waves.shape, x, z, time);
        // 32-bit numbers lose a little far from the origin; a millimetre is plenty.
        expect(Math.abs(asTheCardDoesIt(uniforms, x, z) - exact)).toBeLessThan(0.001);
      }
    }
  });

  it('moves with time', () => {
    const uniforms = createWaveUniforms(waves);
    const before = uniforms.uWaves.value[0]?.w;
    setWaveTime(uniforms, waves, 0.4);

    expect(uniforms.uWaves.value[0]?.w).not.toBe(before);
  });

  it('shares one text for the height between the water and the probe that checks it', () => {
    expect(WAVE_HEIGHT_GLSL).toContain('float waveHeightAt(vec2 place, float distance');
    expect(WAVE_HEIGHT_GLSL).toContain(`uniform vec4 uWaves[${WAVE_SLOTS}]`);
  });
});
