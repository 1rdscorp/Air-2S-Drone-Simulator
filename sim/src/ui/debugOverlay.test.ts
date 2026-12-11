import { describe, expect, it } from 'vitest';
import { DEFAULT_PARAMS } from '../core/params';
import {
  type DebugInfo,
  formatDebugText,
  formatDrone,
  formatTimeScale,
  formatWorld,
} from './debugOverlay';

const INFO: DebugInfo = {
  fps: 59.94,
  frameMs: 16.683,
  maxFrameMs: 21.04,
  drawCalls: 5,
  triangles: 1234567,
  tick: 1200,
  simTime: 10,
  timeScale: 1,
  paused: false,
  inputSource: 'Keyboard',
  camera: 'Chase camera',
  world: { name: 'Test Field', stats: {} },
  sky: { clock: '10:00', sunElevationDeg: 57.5, timeSpeed: 0 },
  weather: { name: 'Clear', windSpeed: 0, windFromDeg: 0 },
  djiRc: null,
  drone: {
    phase: 'flying',
    height: 12.04,
    speed: 14.96,
    climbRate: 0,
    headingDeg: 45.2,
    onGround: false,
    gimbalDeg: -45.4,
  },
  params: DEFAULT_PARAMS,
};

describe('formatDebugText', () => {
  it('shows frame rate, frame time, draw calls and triangles', () => {
    const text = formatDebugText(INFO);

    expect(text).toMatch(/FPS\s+60/);
    expect(text).toMatch(/Frame\s+16\.7 ms \(max 21\.0\)/);
    expect(text).toMatch(/Draw calls\s+5/);
    expect(text).toMatch(/Triangles\s+1,234,567/);
  });

  it('shows the simulation clock and speed', () => {
    const text = formatDebugText(INFO);

    expect(text).toContain('120 Hz · tick 1200 · 10.00 s');
    expect(text).toMatch(/Speed\s+1×/);
    expect(text).not.toContain('paused');
  });

  it('shows which control device is in use and the stick mode', () => {
    expect(formatDebugText(INFO)).toMatch(/Input\s+Keyboard · stick mode 2/);
  });

  it('shows which camera view is in use, and the gimbal tilt', () => {
    expect(formatDebugText(INFO)).toMatch(/Camera\s+Chase camera · gimbal −45°/);
  });

  it('names the place that is loaded', () => {
    expect(formatDebugText(INFO)).toMatch(/Place\s+Test Field/);
  });

  it('shows the cable link to a DJI controller only when it is in use', () => {
    expect(formatDebugText(INFO)).not.toContain('DJI cable');
    expect(formatDebugText({ ...INFO, djiRc: 'receiving · 62/s' })).toMatch(
      /DJI cable\s+receiving · 62\/s/,
    );
  });

  it('says when the simulation is paused', () => {
    const text = formatDebugText({ ...INFO, paused: true, timeScale: 0.25 });

    expect(text).toMatch(/Speed\s+0\.25× · paused/);
  });

  it('shows the address settings, with a dash for the ones not given', () => {
    const withDefaults = formatDebugText(INFO);
    expect(withDefaults).toMatch(/Quality\s+–/);
    expect(withDefaults).toMatch(/Seed\s+1/);

    const withValues = formatDebugText({
      ...INFO,
      params: { ...DEFAULT_PARAMS, env: 'city', seed: 7, quality: 'low' },
    });
    expect(withValues).toMatch(/Seed\s+7/);
    expect(withValues).toMatch(/Quality\s+low/);
  });

  it('shows the time of day, where the sun stands and how fast the time passes', () => {
    expect(formatDebugText(INFO)).toMatch(/Time of day\s+10:00 · sun 58° up\n/);
    const evening = formatDebugText({
      ...INFO,
      sky: { clock: '20:18', sunElevationDeg: -5, timeSpeed: 600 },
    });
    expect(evening).toMatch(/Time of day\s+20:18 · sun 5° down · passing 600×\n/);
  });

  it('names the weather and the wind where the aircraft is', () => {
    expect(formatDebugText(INFO)).toMatch(/Weather\s+Clear · no wind\n/);
    const windy = formatDebugText({
      ...INFO,
      weather: { name: 'Windy', windSpeed: 8.43, windFromDeg: 249.6 },
    });
    expect(windy).toMatch(/Weather\s+Windy · wind 8\.4 m\/s from 250° at the aircraft\n/);
  });

  it('lines the values up in one column', () => {
    const valueColumns = formatDebugText(INFO)
      .split('\n')
      .slice(0, 4)
      .map((line) => line.search(/\s{2}\S/));

    expect(new Set(valueColumns).size).toBe(1);
  });
});

describe('formatDrone', () => {
  it('shows what the aircraft is doing, its height, speed, climb rate and heading', () => {
    expect(formatDrone(INFO.drone)).toBe('flying · 12.0 m · 15.0 m/s · climb +0.0 m/s · 045°');
    expect(formatDebugText(INFO)).toMatch(/Drone\s+flying · 12\.0 m · 15\.0 m\/s/);
  });

  it('marks climbing and descending clearly, and never shows minus zero', () => {
    const base = INFO.drone;

    expect(formatDrone({ ...base, climbRate: 6 })).toContain('climb +6.0 m/s');
    expect(formatDrone({ ...base, climbRate: -6 })).toContain('climb −6.0 m/s');
    expect(formatDrone({ ...base, climbRate: -0.001 })).toContain('climb +0.0 m/s');
  });

  it('shows the heading as three digits from 000 to 359', () => {
    const base = INFO.drone;

    expect(formatDrone({ ...base, headingDeg: 0 })).toContain('000°');
    expect(formatDrone({ ...base, headingDeg: 7.4 })).toContain('007°');
    expect(formatDrone({ ...base, headingDeg: 359.7 })).toContain('000°');
    expect(formatDrone({ ...base, headingDeg: 270 })).toContain('270°');
  });

  it('names every flight phase', () => {
    const onGround = {
      height: 0,
      speed: 0,
      climbRate: 0,
      headingDeg: 0,
      onGround: true,
      gimbalDeg: 0,
    };

    expect(formatDrone({ ...onGround, phase: 'motorsOff' })).toMatch(/^motors off · 0\.0 m/);
    expect(formatDrone({ ...onGround, phase: 'idle' })).toMatch(/^motors on · /);
    expect(formatDrone({ ...INFO.drone, phase: 'takingOff' })).toMatch(/^taking off · /);
    expect(formatDrone({ ...INFO.drone, phase: 'landing' })).toMatch(/^landing · /);
  });

  it('says "falling" when the motors are off in the air', () => {
    const falling = { ...INFO.drone, phase: 'motorsOff' as const, climbRate: -18 };

    expect(formatDrone(falling)).toMatch(/^falling · 12\.0 m · .* climb −18\.0 m\/s/);
  });
});

describe('formatTimeScale', () => {
  it('drops needless zeros', () => {
    expect(formatTimeScale(1)).toBe('1×');
    expect(formatTimeScale(0.5)).toBe('0.5×');
    expect(formatTimeScale(0.25)).toBe('0.25×');
    expect(formatTimeScale(8)).toBe('8×');
  });
});

describe('formatWorld', () => {
  it('is a dash while no place is loaded', () => {
    expect(formatWorld({ name: null, stats: {} })).toBe('–');
  });

  it('is just the name for a place that reports nothing', () => {
    expect(formatWorld({ name: 'Test Field', stats: {} })).toBe('Test Field');
  });

  it('says how many tiles of land are drawn and how many are still being made', () => {
    const stats = { tiles: 204, waiting: 3, builder: 'worker' };
    expect(formatWorld({ name: 'Hills', stats })).toBe('Hills · 204 tiles · 3 on their way');
    expect(formatWorld({ name: 'Hills', stats: { ...stats, waiting: 0 } })).toBe(
      'Hills · 204 tiles · all there',
    );
  });

  it('says so when land is built without a background worker', () => {
    const stats = { tiles: 9, waiting: 0, builder: 'inline' };
    expect(formatWorld({ name: 'Hills', stats })).toBe(
      'Hills · 9 tiles · all there · built without a background worker',
    );
  });
});
