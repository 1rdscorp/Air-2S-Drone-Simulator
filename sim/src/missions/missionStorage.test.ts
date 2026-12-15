import { describe, expect, it } from 'vitest';
import type { MissionResult } from './missionRun';
import {
  type BestResults,
  isBetter,
  loadBestResults,
  MISSION_STORAGE_KEY,
  parseBestResults,
  recordResult,
  saveBestResults,
} from './missionStorage';

const result = (score: number, seconds: number): MissionResult => ({
  score,
  stars: score >= 85 ? 3 : score >= 65 ? 2 : 1,
  seconds,
  donePoints: 50,
  timePoints: 0,
  landingPoints: 0,
  landingMiss: 0,
});

function memory(start: Record<string, string> = {}) {
  const items = new Map(Object.entries(start));
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value);
    },
  };
}

describe('the best results of the missions', () => {
  it('reads what was stored and leaves out what it does not understand', () => {
    expect(parseBestResults(null)).toEqual({});
    expect(parseBestResults('nonsense')).toEqual({});
    expect(
      parseBestResults({
        first: { score: 91.4, seconds: 40 },
        gates: { score: 'many', seconds: 3 },
        pier: { score: 140, seconds: 3 },
        wind: { score: 70, seconds: -1 },
        moon: { score: 80, seconds: 10 },
      }),
    ).toEqual({ first: { score: 91, stars: 3, seconds: 40 } });
  });

  it('works the stars out again from the points', () => {
    expect(parseBestResults({ night: { score: 66, stars: 3, seconds: 100 } }).night?.stars).toBe(2);
  });

  it('keeps results in the browser and reads them again', () => {
    const storage = memory();
    const results: BestResults = {};
    recordResult(results, 'gates', result(78, 70));
    expect(saveBestResults(storage, results)).toBe(true);
    expect(storage.items.has(MISSION_STORAGE_KEY)).toBe(true);
    expect(loadBestResults(storage)).toEqual({ gates: { score: 78, stars: 2, seconds: 70 } });
  });

  it('copes with a browser that keeps nothing, or keeps rubbish', () => {
    expect(loadBestResults(null)).toEqual({});
    expect(saveBestResults(null, {})).toBe(false);
    expect(loadBestResults(memory({ [MISSION_STORAGE_KEY]: '{not json' }))).toEqual({});
    const refusing = {
      getItem: (): string | null => {
        throw new Error('no');
      },
      setItem: (): void => {
        throw new Error('no');
      },
    };
    expect(loadBestResults(refusing)).toEqual({});
    expect(saveBestResults(refusing, {})).toBe(false);
  });

  it('counts more points as better, and the same points in less time', () => {
    expect(isBetter(result(60, 50), undefined)).toBe(true);
    const best = { score: 80, stars: 2 as const, seconds: 60 };
    expect(isBetter(result(81, 90), best)).toBe(true);
    expect(isBetter(result(80, 59), best)).toBe(true);
    expect(isBetter(result(80, 60), best)).toBe(false);
    expect(isBetter(result(79, 10), best)).toBe(false);
  });

  it('takes a better flight in and leaves a worse one out', () => {
    const results: BestResults = {};
    expect(recordResult(results, 'pier', result(70, 80))).toBe(true);
    expect(recordResult(results, 'pier', result(65, 40))).toBe(false);
    expect(results.pier).toEqual({ score: 70, stars: 2, seconds: 80 });
    expect(recordResult(results, 'pier', result(90, 55))).toBe(true);
    expect(results.pier).toEqual({ score: 90, stars: 3, seconds: 55 });
    expect(results.first).toBeUndefined();
  });
});
