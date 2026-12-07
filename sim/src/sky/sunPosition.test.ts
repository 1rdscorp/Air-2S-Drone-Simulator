import { describe, expect, it } from 'vitest';
import {
  dateOfDay,
  dayOfYear,
  daysInMonth,
  hourOfSunAt,
  moonPhase,
  moonPosition,
  skyDirection,
  sunDeclination,
  sunPosition,
} from './sunPosition';

const DEG = Math.PI / 180;
const JUNE_21 = dayOfYear(6, 21);
const DECEMBER_21 = dayOfYear(12, 21);
const MARCH_20 = dayOfYear(3, 20);

const elevationDeg = (hour: number, day: number, latitude: number): number =>
  sunPosition(hour, day, latitude).elevation / DEG;
const bearingDeg = (hour: number, day: number, latitude: number): number =>
  sunPosition(hour, day, latitude).azimuth / DEG;

describe('dates', () => {
  it('counts the days of the year', () => {
    expect(dayOfYear(1, 1)).toBe(1);
    expect(dayOfYear(3, 1)).toBe(60);
    expect(JUNE_21).toBe(172);
    expect(dayOfYear(12, 31)).toBe(365);
    expect(daysInMonth(2)).toBe(28);
    expect(daysInMonth(13)).toBe(0);
  });

  it('turns a day of the year back into its date', () => {
    for (const [month, day] of [
      [1, 1],
      [2, 28],
      [3, 1],
      [6, 21],
      [12, 31],
    ] as const) {
      expect(dateOfDay(dayOfYear(month, day))).toEqual({ month, day });
    }
  });
});

describe('sunDeclination', () => {
  it('is furthest north in June, furthest south in December, and on the equator in between', () => {
    expect(sunDeclination(JUNE_21) / DEG).toBeCloseTo(23.44, 1);
    expect(sunDeclination(DECEMBER_21) / DEG).toBeCloseTo(-23.44, 1);
    expect(Math.abs(sunDeclination(MARCH_20) / DEG)).toBeLessThan(1.5);
  });
});

describe('sunPosition', () => {
  it('rises in the east and sets in the west', () => {
    for (const day of [MARCH_20, JUNE_21, DECEMBER_21]) {
      for (const latitude of [0, 30, 45, 55]) {
        const rise = hourOfSunAt(0, 'morning', day, latitude);
        const set = hourOfSunAt(0, 'evening', day, latitude);
        expect(rise).not.toBeNull();
        expect(set).not.toBeNull();
        // East is a bearing of 90 degrees, west of 270: the eastern and the western half.
        const atRise = bearingDeg(rise ?? 0, day, latitude);
        const atSet = bearingDeg(set ?? 0, day, latitude);
        expect(atRise).toBeGreaterThan(0);
        expect(atRise).toBeLessThan(180);
        expect(atSet).toBeGreaterThan(180);
        expect(atSet).toBeLessThan(360);
        // It comes up: a little later it stands higher. And it goes down in the evening.
        expect(elevationDeg((rise ?? 0) + 0.5, day, latitude)).toBeGreaterThan(0);
        expect(elevationDeg((set ?? 0) + 0.5, day, latitude)).toBeLessThan(0);
      }
    }
  });

  it('rises due east and sets due west when day and night are equally long', () => {
    expect(bearingDeg(6, MARCH_20, 45)).toBeCloseTo(90, -0.5);
    expect(bearingDeg(18, MARCH_20, 45)).toBeCloseTo(270, -0.5);
    expect(Math.abs(elevationDeg(6, MARCH_20, 45))).toBeLessThan(1.5);
  });

  it('is highest at noon', () => {
    for (const day of [MARCH_20, JUNE_21, DECEMBER_21]) {
      for (const latitude of [10, 45, 55]) {
        const noon = elevationDeg(12, day, latitude);
        for (let hour = 0; hour < 24; hour += 0.25) {
          if (hour !== 12) {
            expect(elevationDeg(hour, day, latitude)).toBeLessThan(noon);
          }
        }
      }
    }
  });

  it('stands due south at noon north of the tropics, and due north south of them', () => {
    expect(bearingDeg(12, JUNE_21, 45)).toBeCloseTo(180, 5);
    expect(bearingDeg(12, DECEMBER_21, 45)).toBeCloseTo(180, 5);
    expect(bearingDeg(12, JUNE_21, -40) % 360).toBeCloseTo(0, 5);
  });

  it('stands as high at noon as the latitude and the season say', () => {
    expect(elevationDeg(12, JUNE_21, 45)).toBeCloseTo(90 - 45 + 23.44, 1);
    expect(elevationDeg(12, DECEMBER_21, 45)).toBeCloseTo(90 - 45 - 23.44, 1);
    expect(elevationDeg(12, MARCH_20, 0)).toBeGreaterThan(88.5);
  });

  it('is below the horizon at midnight', () => {
    expect(elevationDeg(0, JUNE_21, 45)).toBeLessThan(-18);
    expect(elevationDeg(24, DECEMBER_21, 45)).toBeLessThan(-60);
  });

  it('moves from east through south to west during the day', () => {
    let before = bearingDeg(4, JUNE_21, 45);
    for (let hour = 4.5; hour <= 20; hour += 0.5) {
      const now = bearingDeg(hour, JUNE_21, 45);
      expect(now).toBeGreaterThan(before);
      before = now;
    }
  });

  it('gives long days in summer and short ones in winter', () => {
    const length = (day: number): number =>
      (hourOfSunAt(0, 'evening', day, 45) ?? 0) - (hourOfSunAt(0, 'morning', day, 45) ?? 0);
    expect(length(JUNE_21)).toBeGreaterThan(15);
    expect(length(DECEMBER_21)).toBeLessThan(9);
    expect(length(MARCH_20)).toBeCloseTo(12, 0);
  });
});

describe('hourOfSunAt', () => {
  it('finds the hour at which the sun stands at a height', () => {
    for (const height of [-6, 0, 10, 40]) {
      const morning = hourOfSunAt(height, 'morning', JUNE_21, 45);
      const evening = hourOfSunAt(height, 'evening', JUNE_21, 45);
      expect(elevationDeg(morning ?? 0, JUNE_21, 45)).toBeCloseTo(height, 6);
      expect(elevationDeg(evening ?? 0, JUNE_21, 45)).toBeCloseTo(height, 6);
      expect((morning ?? 0) + (evening ?? 0)).toBeCloseTo(24, 9);
    }
  });

  it('says so when the sun never stands that high or that low on the day', () => {
    expect(hourOfSunAt(80, 'morning', JUNE_21, 45)).toBeNull();
    // A summer night far north: the sun never goes 18 degrees below the horizon.
    expect(hourOfSunAt(-18, 'evening', JUNE_21, 60)).toBeNull();
  });
});

describe('skyDirection', () => {
  it('points north along -Z, east along +X and up along +Y', () => {
    const at = (elevation: number, bearing: number) =>
      skyDirection({ elevation: elevation * DEG, azimuth: bearing * DEG });
    expect(at(0, 0).z).toBeCloseTo(-1, 9);
    expect(at(0, 90).x).toBeCloseTo(1, 9);
    expect(at(0, 180).z).toBeCloseTo(1, 9);
    expect(at(0, 270).x).toBeCloseTo(-1, 9);
    expect(at(90, 0).y).toBeCloseTo(1, 9);
    const any = at(37, 121);
    expect(Math.hypot(any.x, any.y, any.z)).toBeCloseTo(1, 9);
  });

  it('puts the morning sun in the east of the world', () => {
    expect(skyDirection(sunPosition(7, JUNE_21, 45)).x).toBeGreaterThan(0.5);
    expect(skyDirection(sunPosition(17, JUNE_21, 45)).x).toBeLessThan(-0.5);
  });
});

describe('the moon', () => {
  it('goes from new through full and back in a month', () => {
    expect(moonPhase(6)).toBeCloseTo(0, 9);
    expect(moonPhase(6 + 29.53 / 2)).toBeCloseTo(0.5, 9);
    expect(moonPhase(6 + 29.53 * 3 + 1)).toBeCloseTo(1 / 29.53, 9);
    expect(moonPhase(1)).toBeGreaterThan(0.8);
  });

  it('stands with the sun when it is new', () => {
    const sun = sunPosition(12, 6, 45);
    const moon = moonPosition(12, 6 - 0.5, 45);
    expect(moon.elevation).toBeCloseTo(sun.elevation, 1);
  });

  it('stands opposite the sun when it is full: high at midnight, down at noon', () => {
    const full = Math.round(6 + 29.53 * 5.5);
    expect(moonPhase(full)).toBeCloseTo(0.5, 1);
    expect(moonPosition(0, full, 45).elevation).toBeGreaterThan(10 * DEG);
    expect(moonPosition(12, full, 45).elevation).toBeLessThan(-10 * DEG);
  });
});
