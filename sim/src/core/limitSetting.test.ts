import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HEIGHT_LIMIT,
  HEIGHT_LIMIT_STORAGE_KEY,
  HEIGHT_LIMITS,
  heightLimitLabelText,
  heightLimitMessage,
  loadHeightLimit,
  nextHeightLimit,
  parseHeightLimit,
  saveHeightLimit,
} from './limitSetting';

function memory(initial: Record<string, string> = {}): {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

describe('the height limit the pilot has chosen', () => {
  it('is 120 m for a new pilot, and one of three steps', () => {
    expect(DEFAULT_HEIGHT_LIMIT).toBe(120);
    expect(HEIGHT_LIMITS).toEqual([120, 250, 500]);
    expect(loadHeightLimit(null)).toBe(120);
    expect(loadHeightLimit(memory())).toBe(120);
  });

  it('is kept in the browser', () => {
    const storage = memory();
    expect(saveHeightLimit(storage, 500)).toBe(true);
    expect(storage.data[HEIGHT_LIMIT_STORAGE_KEY]).toBe('500');
    expect(loadHeightLimit(storage)).toBe(500);
    expect(saveHeightLimit(null, 250)).toBe(false);
  });

  it('takes anything it does not understand as the default', () => {
    for (const stored of ['', 'high', '121', '-250', null, undefined, 250]) {
      expect(parseHeightLimit(stored)).toBe(120);
    }
    expect(parseHeightLimit('250')).toBe(250);
    const broken = {
      getItem: (): string => {
        throw new Error('no storage');
      },
      setItem: (): void => {
        throw new Error('no storage');
      },
    };
    expect(loadHeightLimit(broken)).toBe(120);
    expect(saveHeightLimit(broken, 250)).toBe(false);
  });

  it('goes up step by step and round again', () => {
    expect(nextHeightLimit(120)).toBe(250);
    expect(nextHeightLimit(250)).toBe(500);
    expect(nextHeightLimit(500)).toBe(120);
    // A limit from the address that is none of the steps: the next higher one.
    expect(nextHeightLimit(60)).toBe(120);
    expect(nextHeightLimit(300)).toBe(500);
  });

  it('has its words', () => {
    expect(heightLimitLabelText(120)).toBe('Height limit: 120 m · Q to change');
    expect(heightLimitMessage(500)).toBe('Height limit: 500 m above the home point');
  });
});
