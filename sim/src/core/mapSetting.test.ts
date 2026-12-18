import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MAP_MODE,
  loadMapMode,
  MAP_STORAGE_KEY,
  mapLabelText,
  parseMapMode,
  saveMapMode,
} from './mapSetting';

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> & {
  items: Map<string, string>;
} {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
    removeItem: (key) => {
      items.delete(key);
    },
  };
}

describe('how the map is shown', () => {
  it('is small for a new pilot', () => {
    expect(DEFAULT_MAP_MODE).toBe('small');
    expect(loadMapMode(memoryStorage())).toBe('small');
    expect(loadMapMode(null)).toBe('small');
  });

  it('takes only what the map can be', () => {
    expect(parseMapMode('large')).toBe('large');
    expect(parseMapMode('off')).toBe('off');
    expect(parseMapMode('huge')).toBe('small');
    expect(parseMapMode(null)).toBe('small');
  });

  it('is kept in the browser and read again', () => {
    const storage = memoryStorage();
    expect(saveMapMode(storage, 'off')).toBe(true);
    expect(storage.items.get(MAP_STORAGE_KEY)).toBe('off');
    expect(loadMapMode(storage)).toBe('off');
    expect(saveMapMode(null, 'large')).toBe(false);
  });

  it('survives a browser that will not keep anything', () => {
    const broken = {
      getItem: (): string => {
        throw new Error('no storage');
      },
      setItem: (): void => {
        throw new Error('no storage');
      },
      removeItem: (): void => undefined,
    };
    expect(loadMapMode(broken)).toBe('small');
    expect(saveMapMode(broken, 'large')).toBe(false);
  });

  it('names the map, the log and their keys in the corner', () => {
    expect(mapLabelText('small', 0)).toBe(
      'Map: small · Tab to change · Log: 0 flights · / to open',
    );
    expect(mapLabelText('off', 1)).toBe('Map: off · Tab to change · Log: 1 flight · / to open');
  });
});
