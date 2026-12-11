import { describe, expect, it } from 'vitest';
import { BLOOM, bloomSizes, GRADE, PostProcess } from './postProcess';
import { QUALITIES } from './quality';

describe('the smaller pictures of the glow', () => {
  it('halve in size from one to the next', () => {
    expect(bloomSizes(1920, 1080, 4)).toEqual([
      [960, 540],
      [480, 270],
      [240, 135],
      [120, 68],
    ]);
  });

  it('never shrink to nothing, however small the view', () => {
    const sizes = bloomSizes(20, 6, BLOOM.levels);

    expect(sizes).toHaveLength(BLOOM.levels);
    expect(sizes.at(-1)).toEqual([1, 1]);
    expect(sizes.every(([width, height]) => width >= 1 && height >= 1)).toBe(true);
  });
});

describe('the glow and the grade', () => {
  it('lets only what outshines a sunlit sky glow by day, and every lit window in the dark', () => {
    expect(BLOOM.threshold.day).toBeGreaterThan(1);
    expect(BLOOM.threshold.night).toBeLessThan(BLOOM.threshold.day);
    expect(BLOOM.threshold.night).toBeGreaterThan(0.2);
    expect(BLOOM.strength.night).toBeGreaterThan(BLOOM.strength.day);
  });

  it('grades lightly: the places keep their look', () => {
    expect(GRADE.saturation).toBeLessThanOrEqual(0.15);
    expect(GRADE.contrast).toBeLessThanOrEqual(0.2);
    expect(GRADE.vignette).toBeLessThanOrEqual(0.1);
  });
});

describe('PostProcess', () => {
  const settings = QUALITIES.high.post;
  if (!settings) {
    throw new Error('High has no post-processing');
  }

  it('is made, sized and freed without a graphics card to draw with', () => {
    const post = new PostProcess(settings);
    post.setSize(1280, 720);
    post.setSize(1280, 720);
    post.setSize(641.5, 360.2);

    expect(post.settings).toBe(settings);
    expect(() => {
      post.dispose();
    }).not.toThrow();
  });
});
