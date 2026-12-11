import { describe, expect, it } from 'vitest';
import { nextQualityChoice, QUALITY_CHOICES } from './qualityMenu';

describe('the graphics panel', () => {
  it('lists Automatic first, then the four qualities from low to ultra', () => {
    expect(QUALITY_CHOICES).toEqual(['auto', 'low', 'medium', 'high', 'ultra']);
  });

  it('moves the highlight up and down, and round at the ends', () => {
    expect(nextQualityChoice(0, 1)).toBe(1);
    expect(nextQualityChoice(3, -1)).toBe(2);
    expect(nextQualityChoice(4, 1)).toBe(0);
    expect(nextQualityChoice(0, -1)).toBe(4);
  });
});
