import type { Rgb } from './skyModel';

/**
 * The colour a light ends up as in the picture: the renderer's own tone mapping ("ACES
 * filmic", as Three.js does it), worked out here in plain numbers.
 *
 * The renderer mixes the haze over the land in after tone mapping, so the haze's colour
 * is shown as it is, while the sky is drawn through tone mapping. Where the haze has to be
 * exactly the colour of the sky (fog, an overcast day) it is given the sky's colour as it
 * is shown, from this function. The numbers must stay those of the renderer's shader
 * (`tonemapping_pars_fragment`); a browser test compares fogged land with the sky.
 */
export function shownColour(colour: Rgb, exposure: number): [number, number, number] {
  const r = (colour[0] * exposure) / 0.6;
  const g = (colour[1] * exposure) / 0.6;
  const b = (colour[2] * exposure) / 0.6;
  const r1 = curve(0.59719 * r + 0.35458 * g + 0.04823 * b);
  const g1 = curve(0.076 * r + 0.90834 * g + 0.01566 * b);
  const b1 = curve(0.0284 * r + 0.13383 * g + 0.83777 * b);
  return [
    clamp01(1.60475 * r1 - 0.53108 * g1 - 0.07367 * b1),
    clamp01(-0.10208 * r1 + 1.10813 * g1 - 0.00605 * b1),
    clamp01(-0.00327 * r1 - 0.07276 * g1 + 1.07602 * b1),
  ];
}

function curve(v: number): number {
  const a = v * (v + 0.0245786) - 0.000090537;
  const b = v * (0.983729 * v + 0.432951) + 0.238081;
  return a / b;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}
