import { describe, expect, it } from 'vitest';
import { shownColour } from './toneMap';

describe('the colour a light is shown as', () => {
  it('keeps black black and never leaves the range of the screen', () => {
    expect(shownColour([0, 0, 0], 1)).toEqual([0, 0, 0]);
    for (const value of [0.01, 0.2, 1, 5, 400]) {
      for (const part of shownColour([value, value * 0.5, value * 2], 1)) {
        expect(part).toBeGreaterThanOrEqual(0);
        expect(part).toBeLessThanOrEqual(1);
      }
    }
  });

  it('keeps grey grey, and brighter light brighter', () => {
    let before = 0;
    for (const value of [0.05, 0.1, 0.2, 0.4, 0.8, 1.6]) {
      const [r, g, b] = shownColour([value, value, value], 1);
      expect(g).toBeCloseTo(r, 2);
      expect(b).toBeCloseTo(r, 2);
      expect(r).toBeGreaterThan(before);
      before = r;
    }
  });

  it('makes of exposure what more light would make', () => {
    const twiceTheLight = shownColour([0.4, 0.5, 0.6], 1);
    const twiceTheExposure = shownColour([0.2, 0.25, 0.3], 2);
    for (let i = 0; i < 3; i++) {
      expect(twiceTheExposure[i]).toBeCloseTo(twiceTheLight[i] ?? Number.NaN, 12);
    }
  });

  it('gives the numbers of the renderer for a middle grey and a sky blue', () => {
    // Worked out by hand from the renderer's shader text.
    const grey = shownColour([0.18, 0.18, 0.18], 1);
    expect(grey[0]).toBeCloseTo(0.2131, 3);
    const blue = shownColour([0.33, 0.55, 0.81], 1);
    expect(blue[0]).toBeLessThan(blue[1]);
    expect(blue[1]).toBeLessThan(blue[2]);
    // Bright colours lose some of their colour, as on film.
    expect(blue[2] / blue[0]).toBeLessThan(0.81 / 0.33);
  });
});
