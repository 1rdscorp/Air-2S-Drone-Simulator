import { describe, expect, it } from 'vitest';
import {
  AUTO_EXPOSURE,
  easeCorrection,
  exposureCorrection,
  METER_PX,
  meterPixels,
} from './exposure';

const picture = (rgb: [number, number, number], pixels = 16): Uint8Array => {
  const data = new Uint8Array(pixels * 4);
  for (let i = 0; i < pixels; i++) {
    data.set([...rgb, 255], i * 4);
  }
  return data;
};

describe('measuring a picture', () => {
  it('gives 0 for black, 1 for white and counts green most', () => {
    expect(meterPixels(picture([0, 0, 0]))).toBe(0);
    expect(meterPixels(picture([255, 255, 255]))).toBeCloseTo(1, 9);
    expect(meterPixels(picture([0, 255, 0]))).toBeGreaterThan(meterPixels(picture([255, 0, 0])));
    expect(meterPixels(picture([255, 0, 0]))).toBeGreaterThan(meterPixels(picture([0, 0, 255])));
  });

  it('is the mean over the picture', () => {
    const half = new Uint8Array([...picture([255, 255, 255], 8), ...picture([0, 0, 0], 8)]);

    expect(meterPixels(half)).toBeCloseTo(0.5, 9);
    expect(meterPixels(new Uint8Array(0))).toBe(0);
  });

  it('uses a small picture', () => {
    expect(METER_PX.width * METER_PX.height).toBeLessThan(5000);
  });
});

describe('the correction of the exposure', () => {
  it('leaves an ordinary picture alone', () => {
    for (
      let metered = AUTO_EXPOSURE.darkBelow;
      metered <= AUTO_EXPOSURE.brightAbove;
      metered += 0.01
    ) {
      expect(exposureCorrection(metered)).toBe(1);
    }
  });

  it('makes a dark picture brighter and a glaring one darker, more the further off it is', () => {
    expect(exposureCorrection(0.1)).toBeGreaterThan(1);
    expect(exposureCorrection(0.1)).toBeGreaterThan(exposureCorrection(0.12));
    expect(exposureCorrection(0.06)).toBeGreaterThanOrEqual(exposureCorrection(0.1));
    expect(exposureCorrection(0.88)).toBeLessThan(1);
    expect(exposureCorrection(0.97)).toBeLessThan(exposureCorrection(0.88));
  });

  it('keeps within its limits, for a black picture too', () => {
    for (const metered of [0, 0.001, 0.02, 0.5, 0.99, 1]) {
      const correction = exposureCorrection(metered);
      expect(correction).toBeLessThanOrEqual(AUTO_EXPOSURE.most);
      expect(correction).toBeGreaterThanOrEqual(AUTO_EXPOSURE.least);
      expect(Number.isFinite(correction)).toBe(true);
    }
  });

  it('moves in steps, so that a view that hardly changes keeps its exposure', () => {
    const steps = new Set<number>();
    for (let metered = 0.02; metered < 1; metered += 0.0005) {
      const stops = Math.log2(exposureCorrection(metered)) / AUTO_EXPOSURE.stepStops;
      expect(stops).toBeCloseTo(Math.round(stops), 9);
      steps.add(Math.round(stops));
    }
    expect(steps.size).toBeGreaterThan(5);
    expect(steps.size).toBeLessThan(20);
  });
});

describe('following the correction while flying', () => {
  it('goes towards the target and arrives, without overshooting', () => {
    let correction = 1;
    let previous = 1;
    for (let i = 0; i < 600; i++) {
      correction = easeCorrection(correction, 1.5, 1 / 60);
      expect(correction).toBeGreaterThanOrEqual(previous);
      expect(correction).toBeLessThanOrEqual(1.5);
      previous = correction;
    }
    expect(correction).toBe(1.5);
  });

  it('takes about its delay to get most of the way', () => {
    let correction = 1;
    for (let i = 0; i < Math.round(AUTO_EXPOSURE.seconds * 60); i++) {
      correction = easeCorrection(correction, 2, 1 / 60);
    }
    expect(correction).toBeGreaterThan(1.55);
    expect(correction).toBeLessThan(1.75);
  });

  it('does the same in few long steps as in many short ones, and nothing in no time', () => {
    let fine = 1;
    for (let i = 0; i < 120; i++) {
      fine = easeCorrection(fine, 0.6, 1 / 240);
    }
    let coarse = 1;
    for (let i = 0; i < 5; i++) {
      coarse = easeCorrection(coarse, 0.6, 0.1);
    }
    expect(coarse).toBeCloseTo(fine, 6);
    expect(easeCorrection(1.2, 0.6, 0)).toBe(1.2);
  });
});
