import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GRAPHICS_SETTINGS,
  GRAPHICS_STORAGE_KEY,
  loadGraphicsSettings,
  parseGraphicsSettings,
  saveGraphicsSettings,
  type SettingsStorage,
} from './graphicsSettings';

function memory(
  start: Record<string, string> = {},
): SettingsStorage & { kept: Record<string, string> } {
  const kept = { ...start };
  return {
    kept,
    getItem: (key) => kept[key] ?? null,
    setItem: (key, value) => {
      kept[key] = value;
    },
  };
}

describe('graphics settings', () => {
  it('leave the choice to the simulator until the pilot has made one', () => {
    expect(DEFAULT_GRAPHICS_SETTINGS).toEqual({ quality: 'auto', dynamicResolution: true });
    expect(loadGraphicsSettings(memory())).toEqual(DEFAULT_GRAPHICS_SETTINGS);
    expect(loadGraphicsSettings(null)).toEqual(DEFAULT_GRAPHICS_SETTINGS);
  });

  it('are kept in the browser and read back', () => {
    const storage = memory();

    expect(saveGraphicsSettings(storage, { quality: 'ultra', dynamicResolution: false })).toBe(
      true,
    );
    expect(Object.keys(storage.kept)).toEqual([GRAPHICS_STORAGE_KEY]);
    expect(loadGraphicsSettings(storage)).toEqual({ quality: 'ultra', dynamicResolution: false });
  });

  it('take a default for whatever is not understood', () => {
    expect(parseGraphicsSettings({ quality: 'best', dynamicResolution: 'yes' })).toEqual(
      DEFAULT_GRAPHICS_SETTINGS,
    );
    expect(parseGraphicsSettings({ quality: 'low' })).toEqual({
      quality: 'low',
      dynamicResolution: true,
    });
    expect(parseGraphicsSettings('high')).toEqual(DEFAULT_GRAPHICS_SETTINGS);
    expect(parseGraphicsSettings(null)).toEqual(DEFAULT_GRAPHICS_SETTINGS);
    expect(loadGraphicsSettings(memory({ [GRAPHICS_STORAGE_KEY]: '{not json' }))).toEqual(
      DEFAULT_GRAPHICS_SETTINGS,
    );
  });

  it('never hand out the defaults themselves: a change must not change them', () => {
    const settings = loadGraphicsSettings(null);
    settings.quality = 'low';

    expect(DEFAULT_GRAPHICS_SETTINGS.quality).toBe('auto');
  });

  it('say so when the browser will not keep them', () => {
    const full: SettingsStorage = {
      getItem: () => {
        throw new Error('no storage');
      },
      setItem: () => {
        throw new Error('no room');
      },
    };

    expect(saveGraphicsSettings(full, DEFAULT_GRAPHICS_SETTINGS)).toBe(false);
    expect(saveGraphicsSettings(null, DEFAULT_GRAPHICS_SETTINGS)).toBe(false);
    expect(loadGraphicsSettings(full)).toEqual(DEFAULT_GRAPHICS_SETTINGS);
  });
});
