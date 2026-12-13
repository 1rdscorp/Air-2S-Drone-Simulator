import { describe, expect, it } from 'vitest';
import {
  AVOIDANCE_STORAGE_KEY,
  avoidanceLabelText,
  avoidanceMessage,
  DEFAULT_AVOIDANCE,
  loadAvoidance,
  nextAvoidance,
  parseAvoidance,
  saveAvoidance,
} from './avoidanceSetting';

function memory(initial: Record<string, string> = {}) {
  const kept = new Map(Object.entries(initial));
  return {
    kept,
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => {
      kept.set(key, value);
    },
  };
}

describe('the choice for the obstacle sensors', () => {
  it('is "brake" for a new pilot, and for anything not understood', () => {
    expect(DEFAULT_AVOIDANCE).toBe('brake');
    expect(loadAvoidance(memory())).toBe('brake');
    expect(loadAvoidance(null)).toBe('brake');
    expect(parseAvoidance('sideways')).toBe('brake');
    expect(parseAvoidance(3)).toBe('brake');
    expect(parseAvoidance('off')).toBe('off');
  });

  it('is kept in the browser', () => {
    const storage = memory();
    expect(saveAvoidance(storage, 'bypass')).toBe(true);
    expect(storage.kept.get(AVOIDANCE_STORAGE_KEY)).toBe('bypass');
    expect(loadAvoidance(storage)).toBe('bypass');
    expect(saveAvoidance(null, 'off')).toBe(false);
  });

  it('survives a browser that will not keep or give anything', () => {
    const broken = {
      getItem: (): string => {
        throw new Error('no storage');
      },
      setItem: (): void => {
        throw new Error('no storage');
      },
    };
    expect(loadAvoidance(broken)).toBe('brake');
    expect(saveAvoidance(broken, 'off')).toBe(false);
  });

  it('goes round: brake, bypass, off', () => {
    expect(nextAvoidance('brake')).toBe('bypass');
    expect(nextAvoidance('bypass')).toBe('off');
    expect(nextAvoidance('off')).toBe('brake');
  });

  it('is named in the corner, with the key that changes it', () => {
    expect(avoidanceLabelText('brake', 'N')).toBe('Obstacles: Brake · O to change');
    expect(avoidanceLabelText('bypass', 'C')).toBe('Obstacles: Bypass · O to change');
    expect(avoidanceLabelText('off', 'N')).toBe('Obstacles: Off · O to change');
  });

  it('says that the sensors do nothing in Sport mode', () => {
    expect(avoidanceLabelText('brake', 'S')).toBe('Obstacles: off in Sport mode · O to change');
    expect(avoidanceLabelText('bypass', 'S')).toBe('Obstacles: off in Sport mode · O to change');
    expect(avoidanceLabelText('off', 'S')).toBe('Obstacles: Off · O to change');
  });

  it('has words for every choice', () => {
    expect(avoidanceMessage('brake')).toMatch(/brake/);
    expect(avoidanceMessage('bypass')).toMatch(/round or over/);
    expect(avoidanceMessage('off')).toMatch(/off/);
  });
});
