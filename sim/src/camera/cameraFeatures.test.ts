import { describe, expect, it } from 'vitest';
import { AIR_2S_SPECS, CAMERA_CHOSEN } from '../drone/air2s.config';
import {
  captureFileName,
  EV_LIMIT_STEPS,
  evFactor,
  evSteps,
  formatEv,
  formatFileSize,
  formatRecordingTime,
  formatZoom,
  gridLines,
  GRIDS,
  nearestZoom,
  nextEv,
  nextGrid,
  nextZoom,
  photoSize,
  pickVideoType,
  videoBitrate,
  ZOOM_STEPS,
  zoomedFovDeg,
} from './cameraFeatures';

describe('digital zoom', () => {
  it('starts without zoom and ends at the published 8×', () => {
    expect(ZOOM_STEPS[0]).toBe(1);
    expect(Math.max(...ZOOM_STEPS)).toBe(AIR_2S_SPECS.camera.maxDigitalZoom);
    expect([...ZOOM_STEPS]).toEqual([...ZOOM_STEPS].sort((a, b) => a - b));
  });

  it('steps in and out and stays at either end', () => {
    expect(nextZoom(1, 1)).toBe(2);
    expect(nextZoom(4, 1)).toBe(6);
    expect(nextZoom(8, 1)).toBe(8);
    expect(nextZoom(6, -1)).toBe(4);
    expect(nextZoom(1, -1)).toBe(1);
  });

  it('takes the nearest step for any number', () => {
    expect(nearestZoom(2.4)).toBe(2);
    expect(nearestZoom(5.2)).toBe(6);
    expect(nearestZoom(100)).toBe(8);
    expect(nearestZoom(0)).toBe(1);
    expect(nearestZoom(Number.NaN)).toBe(1);
  });

  it('halves what is seen, not the angle', () => {
    expect(zoomedFovDeg(60, 1)).toBeCloseTo(60, 9);
    const zoomed = zoomedFovDeg(60, 2);
    expect(Math.tan((zoomed * Math.PI) / 360)).toBeCloseTo(Math.tan(Math.PI / 6) / 2, 9);
    expect(zoomed).toBeGreaterThan(30);
    expect(zoomedFovDeg(60, 8)).toBeLessThan(zoomedFovDeg(60, 6));
    // Less than no zoom is no zoom.
    expect(zoomedFovDeg(60, 0.5)).toBeCloseTo(60, 9);
  });

  it('is written with a times sign', () => {
    expect(formatZoom(1)).toBe('1×');
    expect(formatZoom(6)).toBe('6×');
    expect(formatZoom(1.5)).toBe('1.5×');
  });
});

describe('exposure compensation', () => {
  it('goes three EV either way in thirds', () => {
    expect(EV_LIMIT_STEPS).toBe(9);
    let steps = 0;
    for (let i = 0; i < 20; i++) {
      steps = nextEv(steps, 1);
    }
    expect(steps).toBe(9);
    for (let i = 0; i < 40; i++) {
      steps = nextEv(steps, -1);
    }
    expect(steps).toBe(-9);
  });

  it('doubles the brightness for every EV', () => {
    expect(evFactor(0)).toBe(1);
    expect(evFactor(3)).toBeCloseTo(2, 12);
    expect(evFactor(-3)).toBeCloseTo(0.5, 12);
    expect(evFactor(9)).toBeCloseTo(8, 12);
    expect(evFactor(1) * evFactor(1) * evFactor(1)).toBeCloseTo(2, 12);
  });

  it('takes the nearest step for a number of EV', () => {
    expect(evSteps(0.7)).toBe(2);
    expect(evSteps(-1.3)).toBe(-4);
    expect(evSteps(1)).toBe(3);
    expect(evSteps(7)).toBe(9);
    expect(evSteps(-7)).toBe(-9);
    expect(evSteps(Number.NaN)).toBe(0);
    expect(Object.is(evSteps(-0.1), 0)).toBe(true);
  });

  it('is written as cameras write it', () => {
    expect(formatEv(0)).toBe('EV 0');
    expect(formatEv(1)).toBe('EV +0.3');
    expect(formatEv(2)).toBe('EV +0.7');
    expect(formatEv(3)).toBe('EV +1.0');
    expect(formatEv(-4)).toBe('EV −1.3');
    expect(formatEv(-9)).toBe('EV −3.0');
  });
});

describe('grid lines', () => {
  it('go round: off, thirds, thirds with diagonals, off', () => {
    expect(nextGrid('off')).toBe('thirds');
    expect(nextGrid('thirds')).toBe('diagonals');
    expect(nextGrid('diagonals')).toBe('off');
    expect(GRIDS).toHaveLength(3);
  });

  it('are four lines at the thirds, and two diagonals more', () => {
    expect(gridLines('off')).toEqual([]);
    const thirds = gridLines('thirds');
    expect(thirds).toHaveLength(4);
    expect(thirds.filter((line) => line.x1 === line.x2).map((line) => line.x1)).toEqual([
      1 / 3,
      2 / 3,
    ]);
    expect(thirds.filter((line) => line.y1 === line.y2).map((line) => line.y1)).toEqual([
      1 / 3,
      2 / 3,
    ]);
    const full = gridLines('diagonals');
    expect(full).toHaveLength(6);
    expect(full).toContainEqual({ x1: 0, y1: 0, x2: 1, y2: 1 });
    expect(full).toContainEqual({ x1: 0, y1: 1, x2: 1, y2: 0 });
  });
});

describe('the size of a photo', () => {
  const card = 16384;

  it('is as wide as asked and has the shape of the screen', () => {
    expect(photoSize(5472, { width: 1920, height: 1080 }, card)).toEqual({
      width: 5472,
      height: 3078,
    });
    expect(photoSize(2736, { width: 1280, height: 720 }, card)).toEqual({
      width: 2736,
      height: 1540,
    });
    expect(photoSize(5472, { width: 1500, height: 1000 }, card)).toEqual({
      width: 5472,
      height: AIR_2S_SPECS.camera.photoHeightPx,
    });
  });

  it('is never smaller than the picture on the screen', () => {
    expect(photoSize(1920, { width: 3840, height: 2160 }, card)).toEqual({
      width: 3840,
      height: 2160,
    });
  });

  it('stays within what the graphics card can draw', () => {
    expect(photoSize(5472, { width: 1920, height: 1080 }, 4096)).toEqual({
      width: 4096,
      height: 2304,
    });
    // A tall window: the height is what meets the limit.
    const tall = photoSize(5472, { width: 800, height: 1600 }, 4096);
    expect(tall.height).toBeLessThanOrEqual(4096);
    expect(tall.width / tall.height).toBeCloseTo(0.5, 2);
  });

  it('has even sides whatever the window', () => {
    for (const screen of [
      { width: 1281, height: 719 },
      { width: 1001, height: 777 },
      { width: 333, height: 1111 },
    ]) {
      const size = photoSize(2736, screen, 4000);
      expect(size.width % 2).toBe(0);
      expect(size.height % 2).toBe(0);
      expect(size.width).toBeLessThanOrEqual(4000);
      expect(size.height).toBeLessThanOrEqual(4000);
      expect(size.width / size.height).toBeCloseTo(screen.width / screen.height, 2);
    }
  });
});

describe('file names and sizes', () => {
  it('carry the day, the time and a number', () => {
    const taken = new Date(2026, 11, 14, 15, 30, 12);
    expect(captureFileName(taken, 3, 'jpg')).toBe('Air2S-20261214-153012-003.jpg');
    expect(captureFileName(new Date(2027, 0, 2, 3, 4, 5), 12, 'webm')).toBe(
      'Air2S-20270102-030405-012.webm',
    );
    expect(captureFileName(taken, 1234, 'mp4')).toBe('Air2S-20261214-153012-1234.mp4');
  });

  it('never carry the maker’s name', () => {
    expect(captureFileName(new Date(), 1, 'jpg')).not.toMatch(/dji/i);
  });

  it('write a size in words', () => {
    expect(formatFileSize(300)).toBe('1 KB');
    expect(formatFileSize(640_000)).toBe('640 KB');
    expect(formatFileSize(3_440_000)).toBe('3.4 MB');
    expect(formatFileSize(250_000_000)).toBe('250 MB');
  });
});

describe('video', () => {
  it('prefers MP4 and falls back to WebM', () => {
    expect(pickVideoType(() => true)?.extension).toBe('mp4');
    expect(pickVideoType((type) => type.startsWith('video/webm'))).toEqual({
      mimeType: 'video/webm;codecs=vp9',
      extension: 'webm',
    });
    expect(pickVideoType((type) => type === 'video/webm')?.mimeType).toBe('video/webm');
    expect(pickVideoType(() => false)).toBeNull();
  });

  it('gets more bits for more pixels, within limits', () => {
    expect(videoBitrate(640, 360)).toBe(CAMERA_CHOSEN.videoMinBitrate);
    const hd = videoBitrate(1920, 1080);
    const uhd = videoBitrate(3840, 2160);
    expect(hd).toBeGreaterThan(CAMERA_CHOSEN.videoMinBitrate);
    expect(hd).toBeLessThan(uhd);
    expect(uhd).toBe(CAMERA_CHOSEN.videoMaxBitrate);
  });

  it('shows its time as minutes and seconds', () => {
    expect(formatRecordingTime(0)).toBe('00:00');
    expect(formatRecordingTime(7.9)).toBe('00:07');
    expect(formatRecordingTime(754)).toBe('12:34');
    expect(formatRecordingTime(-3)).toBe('00:00');
  });
});
