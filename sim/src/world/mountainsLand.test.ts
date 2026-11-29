import { describe, expect, it } from 'vitest';
import {
  MEADOW_RADIUS_M,
  mountainRanges,
  mountainSite,
  SNOW_LINE_M,
  TREE_LINE_M,
} from './mountainsLand';
import { basinWaterRadius, createHeightField } from './terrain/heightField';
import { createRandom } from './terrain/noise';

const SEEDS = [1, 2, 7, 12345];

describe('the mountain ranges', () => {
  const field = createHeightField(mountainRanges(1));
  const random = createRandom(3);
  const heights: number[] = [];
  const slopes: number[] = [];
  for (let n = 0; n < 20000; n++) {
    const x = (random() - 0.5) * 14000;
    const z = (random() - 0.5) * 14000;
    heights.push(field.sample(x, z));
    const rise = Math.hypot(
      field.sample(x + 1, z) - field.sample(x - 1, z),
      field.sample(x, z + 1) - field.sample(x, z - 1),
    );
    slopes.push((Math.atan(rise / 2) * 180) / Math.PI);
  }
  heights.sort((a, b) => a - b);
  slopes.sort((a, b) => a - b);
  const share = (list: number[], part: number): number =>
    list[Math.floor(part * (list.length - 1))] ?? 0;

  it('rise the better part of a kilometre above their valleys', () => {
    expect(share(heights, 0)).toBeGreaterThan(0);
    expect(share(heights, 0.05)).toBeLessThan(120);
    expect(share(heights, 1) - share(heights, 0.05)).toBeGreaterThan(700);
  });

  it('have woods low down, bare ground above the trees, and snow on the heights', () => {
    const below = (height: number): number =>
      heights.filter((value) => value < height).length / heights.length;

    expect(below(TREE_LINE_M)).toBeGreaterThan(0.15);
    expect(below(TREE_LINE_M)).toBeLessThan(0.5);
    expect(1 - below(SNOW_LINE_M)).toBeGreaterThan(0.1);
    expect(1 - below(SNOW_LINE_M)).toBeLessThan(0.5);
  });

  it('are steep, with gentle ground to land on here and there', () => {
    expect(share(slopes, 0.5)).toBeGreaterThan(15);
    expect(share(slopes, 0.5)).toBeLessThan(35);
    expect(slopes.filter((slope) => slope < 10).length / slopes.length).toBeGreaterThan(0.08);
    expect(share(slopes, 1)).toBeLessThan(80);
  });
});

describe('the lake and the start', () => {
  it('are the same for the same seed, and elsewhere for another', () => {
    expect(mountainSite(5)).toEqual(mountainSite(5));
    expect(mountainSite(6).shape.offsetX).not.toBe(mountainSite(5).shape.offsetX);
  });

  for (const seed of SEEDS) {
    describe(`with seed ${seed}`, () => {
      const site = mountainSite(seed);
      const field = createHeightField(site.shape);
      const { lake } = site;
      const start = field.sample(0, 0);

      it('puts the start on a level meadow above the water, clear of the lake', () => {
        const rise = Math.hypot(
          field.sample(6, 0) - field.sample(-6, 0),
          field.sample(0, 6) - field.sample(0, -6),
        );
        const away = Math.hypot(lake.x, lake.z);

        expect(start - lake.level).toBeGreaterThan(5);
        expect(start - lake.level).toBeLessThan(90);
        expect(start).toBeLessThan(TREE_LINE_M); // among the woods, not on a bare height
        expect(rise).toBe(0); // levelled for the pad
        expect(away).toBeGreaterThan(lake.radius + lake.shore + MEADOW_RADIUS_M);
        expect(away).toBeLessThan(900);
      });

      it('faces the aircraft towards the lake', () => {
        const heading = (site.headingDeg * Math.PI) / 180;
        const ahead = { x: Math.sin(heading), z: -Math.cos(heading) };
        const toLake = Math.hypot(lake.x, lake.z);

        expect(site.headingDeg).toBeGreaterThanOrEqual(0);
        expect(site.headingDeg).toBeLessThan(360);
        expect((ahead.x * lake.x + ahead.z * lake.z) / toLake).toBeCloseTo(1, 6);
      });

      it('holds its water: deep in the middle, with a shore all the way round', () => {
        expect(field.sample(lake.x, lake.z)).toBeLessThan(lake.level - 10);
        for (let k = 0; k < 90; k++) {
          const angle = (k / 90) * Math.PI * 2;
          const x = lake.x + Math.sin(angle) * basinWaterRadius(lake);
          const z = lake.z + Math.cos(angle) * basinWaterRadius(lake);
          expect(field.sample(x, z)).toBeGreaterThan(lake.level + 3);
        }
      });

      it('has woods round the meadow, none on the pad, and mountains to look at', () => {
        const cover = site.shape.cover;
        let highest = -Infinity;
        for (let k = 0; k < 72; k++) {
          const angle = (k / 72) * Math.PI * 2;
          for (const distance of [1500, 3000, 5000]) {
            highest = Math.max(
              highest,
              field.sample(Math.sin(angle) * distance, Math.cos(angle) * distance),
            );
          }
        }

        expect(cover?.clearings).toEqual([{ x: 0, z: 0, radius: MEADOW_RADIUS_M }]);
        expect(cover?.waters[0]).toMatchObject({ x: lake.x, z: lake.z, level: lake.level });
        expect(highest - start).toBeGreaterThan(350);
      });
    });
  }
});
