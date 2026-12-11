import { describe, expect, it } from 'vitest';
import { TIME_SPEEDS } from '../sky/timeOfDay';
import { WEATHER_IDS, WEATHERS } from '../sky/weather';
import {
  nextTimeSpeed,
  steppedHour,
  TIME_STEP_MIN,
  timeLabelText,
  WEATHER_KEYS,
  weatherForKey,
} from './timeMenu';

describe('steppedHour', () => {
  it('moves the time by whole steps', () => {
    expect(steppedHour(10, 1)).toBeCloseTo(10 + TIME_STEP_MIN / 60, 9);
    expect(steppedHour(10, -1)).toBeCloseTo(10 - TIME_STEP_MIN / 60, 9);
    expect(steppedHour(10, 12)).toBeCloseTo(11, 9);
  });

  it('lands on a whole step from a time between two', () => {
    // 19:36 and a bit, as a moment named after the sun has it.
    expect(steppedHour(19.61, 1)).toBeCloseTo(19 + 40 / 60, 9);
    expect(steppedHour(19.61, -1)).toBeCloseTo(19.5, 9);
  });

  it('goes round midnight', () => {
    expect(steppedHour(23 + 55 / 60, 1)).toBeCloseTo(0, 9);
    expect(steppedHour(0, -1)).toBeCloseTo(23 + 55 / 60, 9);
    expect(steppedHour(23.5, 12)).toBeCloseTo(0.5, 9);
  });
});

describe('nextTimeSpeed', () => {
  it('steps through the speeds and stops at the ends', () => {
    const speeds: readonly number[] = TIME_SPEEDS;
    let speed = 0;
    const up = [speed];
    for (let i = 1; i < speeds.length; i++) {
      speed = nextTimeSpeed(speed, 1);
      up.push(speed);
    }
    expect(up).toEqual([...speeds]);
    expect(nextTimeSpeed(speed, 1)).toBe(speed);
    expect(nextTimeSpeed(0, -1)).toBe(0);
    expect(nextTimeSpeed(60, -1)).toBe(1);
  });

  it('moves to the nearest one from a speed that is not in the list', () => {
    expect(nextTimeSpeed(30, 1)).toBe(60);
    expect(nextTimeSpeed(30, -1)).toBe(1);
    expect(nextTimeSpeed(7200, 1)).toBe(3600);
  });
});

describe('timeLabelText', () => {
  it('shows the time and the key', () => {
    expect(timeLabelText(10)).toBe('10:00 · L to change');
    expect(timeLabelText(19.6)).toBe('19:36 · L to change');
  });

  it('names the weather when it is not a clear day', () => {
    expect(timeLabelText(10, 'clear')).toBe('10:00 · L to change');
    expect(timeLabelText(10, 'fog')).toBe('10:00 · Fog · L to change');
    expect(timeLabelText(7.5, 'overcast')).toBe('07:30 · Overcast · L to change');
  });
});

describe('weatherForKey', () => {
  it('chooses each kind of weather by the first letter of its name', () => {
    expect(weatherForKey('KeyC')).toBe('clear');
    expect(weatherForKey('KeyH')).toBe('hazy');
    expect(weatherForKey('KeyO')).toBe('overcast');
    expect(weatherForKey('KeyW')).toBe('windy');
    expect(weatherForKey('KeyF')).toBe('fog');
    for (const id of WEATHER_IDS) {
      expect(WEATHER_KEYS[id]).toBe(WEATHERS[id].name.charAt(0));
      expect(weatherForKey(`Key${WEATHER_KEYS[id]}`)).toBe(id);
    }
  });

  it('knows no other key', () => {
    for (const code of ['KeyL', 'KeyX', 'Digit1', 'Escape', 'ArrowLeft', 'c', '']) {
      expect(weatherForKey(code)).toBeNull();
    }
  });
});
