import { Vector4 } from 'three';
import { MAX_RIPPLES, MAX_SHAPE_WAVES, phaseAt, type WaveSet } from './waves';

/**
 * The waves as the graphics card is told them.
 *
 * Every wave is four numbers: its two wave numbers (radians per metre along x and z),
 * its amplitude, and where it is in its swing right now. The swing is worked out here,
 * in full precision, and wrapped to one turn; the card only adds the part that depends
 * on the place. That keeps the picture exact however long the simulation has run.
 */

/** Places in the list: the waves that move the surface first, then the ripples. */
export const WAVE_SLOTS = MAX_SHAPE_WAVES + MAX_RIPPLES;

export interface WaveUniforms {
  /** kx, kz, amplitude, phase now. Unused places have amplitude 0. */
  uWaves: { value: Vector4[] };
  /** Length of each wave in metres; 1 for unused places. */
  uWaveLengths: { value: number[] };
}

export function createWaveUniforms(waves: WaveSet): WaveUniforms {
  const values: Vector4[] = [];
  const waveLengths: number[] = [];
  for (let i = 0; i < WAVE_SLOTS; i++) {
    values.push(new Vector4(0, 0, 0, 0));
    waveLengths.push(1);
  }
  const uniforms: WaveUniforms = {
    uWaves: { value: values },
    uWaveLengths: { value: waveLengths },
  };
  setWaveTime(uniforms, waves, 0);
  return uniforms;
}

/** Sets every wave to where it is at `time`, in seconds of simulated time. */
export function setWaveTime(uniforms: WaveUniforms, waves: WaveSet, time: number): void {
  const all = [...waves.shape.slice(0, MAX_SHAPE_WAVES), ...waves.ripples.slice(0, MAX_RIPPLES)];
  const shapeCount = Math.min(waves.shape.length, MAX_SHAPE_WAVES);
  all.forEach((wave, index) => {
    // Ripples always sit behind the places kept for the waves that move the surface.
    const slot = index < shapeCount ? index : MAX_SHAPE_WAVES + (index - shapeCount);
    uniforms.uWaves.value[slot]?.set(wave.kx, wave.kz, wave.amplitude, phaseAt(wave, time));
    uniforms.uWaveLengths.value[slot] = wave.length;
  });
}

/**
 * The height of the waves at a spot, as the graphics card works it out. This text is
 * used by the water's own shader and by the probe that tests compare with the numbers
 * of `waveHeight`; they cannot drift apart.
 *
 * `reachScale` thins the waves out with distance from the viewer: far away the surface
 * is drawn with few points, and a wave shorter than their spacing would only flicker.
 * With `distance` 0 nothing is thinned out: that is the true height.
 */
export const WAVE_HEIGHT_GLSL = /* glsl */ `
uniform vec4 uWaves[${WAVE_SLOTS}];
uniform float uWaveLengths[${WAVE_SLOTS}];

float waveSwing(int i, vec2 place) {
  return dot(uWaves[i].xy, place) + uWaves[i].w;
}

float waveHeightAt(vec2 place, float distance, float reachScale) {
  float height = 0.0;
  for (int i = 0; i < ${MAX_SHAPE_WAVES}; i++) {
    float reach = uWaveLengths[i] * reachScale;
    float keep = 1.0 - smoothstep(0.5 * reach, reach, distance);
    height += keep * uWaves[i].z * sin(waveSwing(i, place));
  }
  return height;
}
`;
