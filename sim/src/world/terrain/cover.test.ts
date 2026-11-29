import { describe, expect, it } from 'vitest';
import { type CoverRules, createCover } from './cover';
import { createRandom } from './noise';

const RULES: CoverRules = {
  line: 300,
  thinning: 90,
  lineWander: 35,
  steepFrom: 30,
  steepest: 42,
  clumpSize: 260,
  share: 0.6,
  clearings: [{ x: 0, z: 0, radius: 40 }],
  waters: [{ x: 500, z: 0, radius: 200, level: 20 }],
};

function spots(count: number): [number, number][] {
  const random = createRandom(17);
  return Array.from({ length: count }, () => [(random() - 0.5) * 9000, 2000 + random() * 5000]);
}

/** The share of spots that are covered at all, on level ground at a given height. */
function covered(rules: CoverRules, height = 100): number {
  const cover = createCover(rules, 1);
  const all = spots(4000);
  return all.filter(([x, z]) => cover.at(x, z, height, 5) > 0.5).length / all.length;
}

describe('ground cover', () => {
  const cover = createCover(RULES, 1);

  it('is a share from 0 to 1, the same every time, and different for another seed', () => {
    const other = createCover(RULES, 2);
    let differs = 0;
    for (const [x, z] of spots(500)) {
      const here = cover.at(x, z, 100, 5);
      expect(here).toBeGreaterThanOrEqual(0);
      expect(here).toBeLessThanOrEqual(1);
      expect(createCover(RULES, 1).at(x, z, 100, 5)).toBe(here);
      differs += Math.abs(other.at(x, z, 100, 5) - here) > 0.5 ? 1 : 0;
    }
    expect(differs).toBeGreaterThan(50);
  });

  it('comes in patches: thick here, none there, about the wanted share of the ground', () => {
    expect(covered(RULES)).toBeGreaterThan(0.45);
    expect(covered(RULES)).toBeLessThan(0.8);
    expect(covered({ ...RULES, share: 0.2 })).toBeLessThan(covered(RULES) - 0.2);
    expect(covered({ ...RULES, share: 0.95 })).toBeGreaterThan(0.9);
  });

  it('ends at the line, thinning out below it', () => {
    for (const [x, z] of spots(300)) {
      expect(cover.at(x, z, 340, 5)).toBe(0); // above the line wherever it wanders
      expect(cover.at(x, z, 260, 5)).toBeLessThanOrEqual(cover.at(x, z, 150, 5));
      expect(cover.nearLine(x, z, 150)).toBe(0);
      expect(cover.nearLine(x, z, 340)).toBe(1);
      const part = cover.nearLine(x, z, 262);
      expect(part).toBeGreaterThan(0);
      expect(part).toBeLessThan(1);
    }
  });

  it('keeps off steep ground', () => {
    for (const [x, z] of spots(300)) {
      expect(cover.at(x, z, 100, 45)).toBe(0);
      expect(cover.at(x, z, 100, 36)).toBeLessThanOrEqual(cover.at(x, z, 100, 20));
      expect(cover.at(x, z, 100, 20)).toBe(cover.at(x, z, 100, 0));
    }
  });

  it('leaves clearings bare, with a soft edge', () => {
    const thick = createCover({ ...RULES, share: 1 }, 1);

    expect(thick.at(10, -20, 100, 5)).toBe(0);
    expect(thick.at(0, 39, 100, 5)).toBe(0);
    const edge = thick.at(0, 47, 100, 5);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(1);
    expect(thick.at(0, 60, 100, 5)).toBe(1);
  });

  it('keeps out of the water and off its very edge', () => {
    const thick = createCover({ ...RULES, share: 1 }, 1);

    expect(thick.at(500, 0, 5, 5)).toBe(0); // the lake bed
    expect(thick.at(600, 50, 21, 5)).toBe(0); // the wet shore
    expect(thick.at(600, 50, 30, 5)).toBe(1); // a bank well above the water
    expect(thick.at(900, 0, 5, 5)).toBe(1); // low ground, but not at this water
  });
});
