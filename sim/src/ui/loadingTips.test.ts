import { describe, expect, it } from 'vitest';
import { LOADING_TIPS, loadingTip } from './loadingTips';

describe('loadingTip', () => {
  it('goes through the tips in their order and round again', () => {
    expect(loadingTip(0)).toBe(LOADING_TIPS[0]);
    expect(loadingTip(1)).toBe(LOADING_TIPS[1]);
    expect(loadingTip(LOADING_TIPS.length)).toBe(LOADING_TIPS[0]);
  });

  it('has a tip for any count', () => {
    expect(loadingTip(-1)).toBe(LOADING_TIPS[LOADING_TIPS.length - 1]);
    expect(loadingTip(2.7)).toBe(LOADING_TIPS[2]);
  });

  it('keeps every tip short enough for two lines', () => {
    for (const tip of LOADING_TIPS) {
      expect(tip.length).toBeLessThanOrEqual(100);
    }
  });
});
