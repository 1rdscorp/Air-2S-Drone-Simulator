import { describe, expect, it } from 'vitest';
import { DYNAMIC_RESOLUTION, DynamicResolution } from './dynamicResolution';

/** Feeds pictures at a frame rate for some seconds; returns how often the scale changed. */
function run(dynamic: DynamicResolution, fps: number, seconds: number): number {
  let changes = 0;
  for (let i = 0; i < Math.round(fps * seconds); i++) {
    if (dynamic.frame(1 / fps)) {
      changes += 1;
    }
  }
  return changes;
}

describe('DynamicResolution', () => {
  it('starts at the full resolution and stays there while the pictures come fast enough', () => {
    const dynamic = new DynamicResolution();

    expect(dynamic.scale).toBe(1);
    expect(run(dynamic, 60, 30)).toBe(0);
    expect(run(dynamic, 144, 30)).toBe(0);
    expect(run(dynamic, 57, 30)).toBe(0); // close enough to 60
    expect(dynamic.scale).toBe(1);
  });

  it('draws fewer pixels when the pictures come too slowly', () => {
    const dynamic = new DynamicResolution();
    run(dynamic, 45, 1);

    expect(dynamic.scale).toBeLessThan(1);
    expect(dynamic.scale).toBeGreaterThanOrEqual(0.8);
  });

  it('goes down further at once when it is far too slow', () => {
    const dynamic = new DynamicResolution();
    run(dynamic, 20, 1);

    expect(dynamic.scale).toBeLessThanOrEqual(0.6);
  });

  it('never goes below half, however slow', () => {
    const dynamic = new DynamicResolution();
    run(dynamic, 8, 60);

    expect(dynamic.scale).toBe(DYNAMIC_RESOLUTION.lowest);
    // And it does not keep announcing changes that are none.
    expect(run(dynamic, 8, 10)).toBe(0);
  });

  it('waits for a whole stretch of pictures before it decides anything', () => {
    const dynamic = new DynamicResolution();

    expect(run(dynamic, 30, DYNAMIC_RESOLUTION.window * 0.8)).toBe(0);
    expect(dynamic.scale).toBe(1);
  });

  it('tries one step up after a while at full speed', () => {
    const dynamic = new DynamicResolution();
    // Exactly one stretch of slow pictures, so that the next one is measured afresh.
    run(dynamic, 30, DYNAMIC_RESOLUTION.window);
    const low = dynamic.scale;
    expect(low).toBeLessThan(1);

    run(dynamic, 60, DYNAMIC_RESOLUTION.tryUpAfter - 1);
    expect(dynamic.scale).toBe(low);
    run(dynamic, 60, 2);
    expect(dynamic.scale).toBeCloseTo(low + DYNAMIC_RESOLUTION.step, 9);
  });

  it('comes all the way back when the view has become easy to draw', () => {
    const dynamic = new DynamicResolution();
    run(dynamic, 25, 2);
    expect(dynamic.scale).toBeLessThan(0.8);

    run(dynamic, 60, 60);
    expect(dynamic.scale).toBe(1);
  });

  it('waits longer and longer before trying again a step that did not hold', () => {
    // A machine that reaches 60 at 0.8 and below, and 45 above.
    const dynamic = new DynamicResolution();
    const fpsAt = (): number => (dynamic.scale > 0.8 ? 45 : 60);
    const tries: number[] = [];
    let time = 0;
    let before = dynamic.scale;
    while (time < 120) {
      const dt = 1 / fpsAt();
      time += dt;
      if (dynamic.frame(dt)) {
        if (dynamic.scale > before) {
          tries.push(time);
        }
        before = dynamic.scale;
      }
    }

    expect(dynamic.scale).toBeLessThanOrEqual(0.9);
    expect(tries.length).toBeGreaterThanOrEqual(3);
    expect(tries.length).toBeLessThan(10);
    const gaps = tries.slice(1).map((at, index) => at - (tries[index] ?? 0));
    expect(gaps.at(-1)).toBeGreaterThan((gaps[0] ?? 0) * 1.5);
  });

  it('takes no notice of a picture that took far too long: the page was away', () => {
    const dynamic = new DynamicResolution();
    run(dynamic, 60, 0.5);

    expect(dynamic.frame(3)).toBe(false);
    expect(dynamic.frame(0)).toBe(false);
    expect(dynamic.frame(Number.NaN)).toBe(false);
    run(dynamic, 60, 5);
    expect(dynamic.scale).toBe(1);
  });

  it('is back at the full resolution after reset', () => {
    const dynamic = new DynamicResolution();
    run(dynamic, 20, 5);
    dynamic.reset();

    expect(dynamic.scale).toBe(1);
    expect(run(dynamic, 60, 10)).toBe(0);
  });

  it('gives scales in tidy steps', () => {
    const dynamic = new DynamicResolution();
    run(dynamic, 40, 20);

    expect(Math.round(dynamic.scale * 10)).toBeCloseTo(dynamic.scale * 10, 9);
  });
});
