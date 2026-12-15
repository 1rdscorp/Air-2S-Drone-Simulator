import { describe, expect, it } from 'vitest';
import { ENV_IDS } from '../world/environment';
import {
  AMBIENCE,
  AMBIENCE_TUNING,
  type AmbienceInput,
  ambienceFrame,
  AmbientLife,
  birdCall,
  cricketCall,
  gullCall,
  LIFE_KINDS,
  nearestWater,
  wash,
} from './ambience';
import { toneLength } from './soundModel';

/** On the ground, by day, in still air, far from water. */
const HERE: AmbienceInput = { height: 1.5, water: Infinity, wind: 0, night: 0, fromStart: 0 };

describe('the sound of a place', () => {
  it('every place has one, with every part between nothing and a lot', () => {
    for (const id of ENV_IDS) {
      const profile = AMBIENCE[id];
      for (const part of [
        profile.air,
        profile.birds,
        profile.gulls,
        profile.crickets,
        profile.hum,
      ]) {
        expect(part).toBeGreaterThanOrEqual(0);
        expect(part).toBeLessThanOrEqual(1);
      }
      // No place is dead silent.
      expect(profile.air).toBeGreaterThan(0);
    }
  });

  it('is never silent, and the wind is heard the more the harder it blows', () => {
    const still = ambienceFrame(AMBIENCE.hills, HERE, 0);
    const breeze = ambienceFrame(AMBIENCE.hills, { ...HERE, wind: 5 }, 0);
    const gale = ambienceFrame(AMBIENCE.hills, { ...HERE, wind: 18 }, 0);
    expect(still.windGain).toBeCloseTo(AMBIENCE.hills.air, 6);
    expect(breeze.windGain).toBeGreaterThan(still.windGain + 0.1);
    expect(gale.windGain).toBeCloseTo(1, 6);
    expect(ambienceFrame(AMBIENCE.hills, { ...HERE, wind: 40 }, 0).windGain).toBe(1);
    // A harder wind is a brighter roar.
    expect(breeze.windFrequency).toBeGreaterThan(still.windFrequency);
    expect(gale.windFrequency).toBeGreaterThan(breeze.windFrequency);
  });

  it('has water only where the place has some, and the louder the nearer', () => {
    expect(ambienceFrame(AMBIENCE.hills, { ...HERE, water: 2 }, 0).waterGain).toBe(0);
    expect(ambienceFrame(AMBIENCE.beach, HERE, 0).waterGain).toBe(0);

    const at = (water: number): number =>
      ambienceFrame(AMBIENCE.beach, { ...HERE, water }, 3).waterGain;
    expect(at(2)).toBeGreaterThan(at(45));
    expect(at(45)).toBeGreaterThan(at(400));
    expect(at(45)).toBeCloseTo(at(0) / 2, 6);
    expect(at(2000)).toBeLessThan(0.01);
  });

  it('the surf comes and goes; a lake and a river are steady', () => {
    const surf = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(
      (time) => ambienceFrame(AMBIENCE.ocean, { ...HERE, water: 5 }, time).waterGain,
    );
    expect(Math.max(...surf)).toBeGreaterThan(Math.min(...surf) * 1.8);
    for (const place of [AMBIENCE.mountains, AMBIENCE.city]) {
      const steady = [0, 2, 4, 6].map(
        (time) => ambienceFrame(place, { ...HERE, water: 5 }, time).waterGain,
      );
      expect(new Set(steady).size).toBe(1);
      expect(steady[0]).toBeGreaterThan(0.1);
    }
    // The sea is far louder than a lake.
    expect(Math.max(...surf)).toBeGreaterThan(
      3 * ambienceFrame(AMBIENCE.mountains, { ...HERE, water: 5 }, 0).waterGain,
    );
  });

  it('a wave washes in between a lull and a break, and brightens as it does', () => {
    const levels = Array.from({ length: 400 }, (_, index) => wash(index * 0.1));
    expect(Math.min(...levels)).toBeGreaterThanOrEqual(AMBIENCE_TUNING.washLeast - 1e-9);
    expect(Math.min(...levels)).toBeLessThan(AMBIENCE_TUNING.washLeast + 0.02);
    expect(Math.max(...levels)).toBeGreaterThan(0.98);
    expect(Math.max(...levels)).toBeLessThanOrEqual(1);
    const lull = ambienceFrame(
      AMBIENCE.beach,
      { ...HERE, water: 5 },
      levels.indexOf(Math.min(...levels)) * 0.1,
    );
    const breaking = ambienceFrame(
      AMBIENCE.beach,
      { ...HERE, water: 5 },
      levels.indexOf(Math.max(...levels)) * 0.1,
    );
    expect(breaking.waterFrequency).toBeGreaterThan(lull.waterFrequency + 300);
  });

  it('a town hums in the town, less at night, less from high up, and not out in the hills', () => {
    const town = ambienceFrame(AMBIENCE.city, HERE, 0);
    // Standing in the street, a metre and a half up: all but the whole hum.
    expect(town.humGain).toBeGreaterThan(AMBIENCE.city.hum * 0.98);
    expect(town.humGain).toBeLessThanOrEqual(AMBIENCE.city.hum);
    expect(ambienceFrame(AMBIENCE.city, { ...HERE, night: 1 }, 0).humGain).toBeLessThan(
      town.humGain * 0.7,
    );
    expect(ambienceFrame(AMBIENCE.city, { ...HERE, height: 200 }, 0).humGain).toBeCloseTo(
      AMBIENCE.city.hum / 2,
      6,
    );
    expect(ambienceFrame(AMBIENCE.city, { ...HERE, fromStart: 600 }, 0).humGain).toBeGreaterThan(
      town.humGain * 0.95,
    );
    expect(ambienceFrame(AMBIENCE.city, { ...HERE, fromStart: 3000 }, 0).humGain).toBeLessThan(
      town.humGain * 0.02,
    );
    expect(ambienceFrame(AMBIENCE.hills, HERE, 0).humGain).toBe(0);
  });

  it('birds sing by day near the ground, crickets by night, gulls by the sea', () => {
    const day = ambienceFrame(AMBIENCE.hills, HERE, 0);
    const night = ambienceFrame(AMBIENCE.hills, { ...HERE, night: 1 }, 0);
    expect(day.birds).toBeGreaterThan(0.7);
    expect(day.crickets).toBe(0);
    expect(night.birds).toBe(0);
    expect(night.crickets).toBeGreaterThan(0.7);

    // From high up nothing of them is left, and in a storm birds keep quiet.
    expect(ambienceFrame(AMBIENCE.hills, { ...HERE, height: 300 }, 0).birds).toBeLessThan(0.02);
    expect(
      ambienceFrame(AMBIENCE.hills, { ...HERE, height: 300, night: 1 }, 0).crickets,
    ).toBeLessThan(0.01);
    expect(ambienceFrame(AMBIENCE.hills, { ...HERE, wind: 20 }, 0).birds).toBeLessThan(
      day.birds / 4,
    );

    expect(day.gulls).toBe(0);
    const shore = ambienceFrame(AMBIENCE.beach, { ...HERE, water: 40 }, 0);
    expect(shore.gulls).toBeGreaterThan(0.6);
    expect(ambienceFrame(AMBIENCE.beach, { ...HERE, water: 3000 }, 0).gulls).toBeLessThan(0.02);
    expect(ambienceFrame(AMBIENCE.beach, { ...HERE, water: 40, night: 1 }, 0).gulls).toBeLessThan(
      shore.gulls / 3,
    );
  });
});

describe('the nearest water', () => {
  /** A sea south of the line z = 100 (z grows to the south), its surface at height 0. */
  const sea = (_x: number, z: number): number | null => (z >= 100 ? 0 : null);

  it('is straight below when the spot is over water', () => {
    expect(nearestWater(sea, 0, 30, 500, 0)).toBe(30);
    // Under the surface counts as at it.
    expect(nearestWater(sea, 0, -2, 500, 0)).toBe(0);
  });

  it('is found on the rings round the spot, the nearer the shore the nearer', () => {
    const close = nearestWater(sea, 0, 2, 95, 0);
    const further = nearestWater(sea, 0, 2, 50, 0);
    const far = nearestWater(sea, 0, 2, -300, 0);
    expect(close).toBeGreaterThanOrEqual(5);
    expect(close).toBeLessThan(10);
    expect(further).toBeGreaterThanOrEqual(50);
    expect(further).toBeLessThan(70);
    expect(far).toBeGreaterThanOrEqual(400);
    expect(far).toBeLessThan(500);
  });

  it('counts the height above the water too', () => {
    expect(nearestWater(sea, 0, 100, 95, 0)).toBeGreaterThan(100);
  });

  it('is nowhere when there is none within reach', () => {
    expect(nearestWater(sea, 0, 2, -2000, 0)).toBe(Infinity);
    expect(nearestWater(() => null, 0, 2, 0, 0)).toBe(Infinity);
  });

  it('asks for the water of the moment', () => {
    const tide = (_x: number, _z: number, time: number): number | null => time;
    expect(nearestWater(tide, 0, 10, 0, 4)).toBe(6);
  });
});

describe('calls of birds, gulls and crickets', () => {
  /** A stand-in for the generator: always the same number. */
  const always = (value: number) => () => value;

  it('are short, and each kind sounds its own way', () => {
    for (const value of [0, 0.3, 0.6, 0.99]) {
      const bird = birdCall(always(value));
      expect(bird.name).toMatch(/^bird-/);
      expect(toneLength(bird)).toBeLessThan(0.8);
      for (const note of bird.notes) {
        expect(note.frequency).toBeGreaterThan(1500);
        expect(note.frequency).toBeLessThan(5500);
      }

      const gull = gullCall(always(value));
      expect(gull.notes.length).toBeGreaterThanOrEqual(3);
      expect(toneLength(gull)).toBeLessThan(2.2);
      for (const note of gull.notes) {
        expect(note.frequency).toBeGreaterThan(700);
        expect(note.frequency).toBeLessThan(1600);
      }

      const cricket = cricketCall(always(value));
      expect(cricket.notes.length).toBeGreaterThanOrEqual(9);
      expect(toneLength(cricket)).toBeLessThan(0.8);
      for (const note of cricket.notes) {
        expect(note.frequency).toBeGreaterThanOrEqual(4200);
        expect(note.duration).toBeLessThan(0.03);
      }
    }
  });

  it('there are four songs of birds', () => {
    const songs = new Set([0, 0.26, 0.51, 0.76].map((value) => birdCall(always(value)).name));
    expect(songs.size).toBe(4);
  });

  const LIVELY = { birds: 1, gulls: 0, crickets: 0 };

  /** Listens for a while in steps of a sixtieth of a second and collects the calls. */
  function listen(life: AmbientLife, seconds: number, lively: typeof LIVELY, from = 0) {
    const heard: { time: number; kind: string; name: string; level: number; pan: number }[] = [];
    for (let frame = 0; frame <= seconds * 60; frame++) {
      const time = from + frame / 60;
      for (const call of life.due(time, lively)) {
        heard.push({
          time,
          kind: call.kind,
          name: call.tone.name,
          level: call.level,
          pan: call.pan,
        });
      }
    }
    return heard;
  }

  it('come one after the other, not all at once, and from either side', () => {
    const heard = listen(new AmbientLife(7), 60, LIVELY);
    expect(heard.length).toBeGreaterThan(20);
    expect(heard.length).toBeLessThan(70);
    for (let index = 1; index < heard.length; index++) {
      const gap = (heard[index]?.time ?? 0) - (heard[index - 1]?.time ?? 0);
      expect(gap).toBeGreaterThan(0.9);
      expect(gap).toBeLessThan(2.4);
    }
    expect(heard.every((call) => call.kind === 'birds')).toBe(true);
    expect(heard.some((call) => call.pan < -0.2)).toBe(true);
    expect(heard.some((call) => call.pan > 0.2)).toBe(true);
    expect(heard.every((call) => Math.abs(call.pan) <= AMBIENCE_TUNING.panWidth)).toBe(true);
  });

  it('are the same for the same seed and others for another', () => {
    const first = listen(new AmbientLife(7), 30, LIVELY);
    const again = listen(new AmbientLife(7), 30, LIVELY);
    const other = listen(new AmbientLife(8), 30, LIVELY);
    expect(again).toEqual(first);
    expect(other).not.toEqual(first);
  });

  it('are fewer and quieter where a kind is less lively, and none where it is not', () => {
    const many = listen(new AmbientLife(3), 120, LIVELY);
    const few = listen(new AmbientLife(3), 120, { ...LIVELY, birds: 0.2 });
    expect(few.length).toBeGreaterThan(5);
    expect(few.length).toBeLessThan(many.length / 3);
    expect(Math.max(...few.map((call) => call.level))).toBeLessThan(
      Math.min(...many.map((call) => call.level)),
    );
    expect(listen(new AmbientLife(3), 120, { birds: 0.01, gulls: 0, crickets: 0 })).toEqual([]);
  });

  it('every kind keeps its own time', () => {
    const heard = listen(new AmbientLife(5), 60, { birds: 1, gulls: 1, crickets: 1 });
    const count = (kind: string): number => heard.filter((call) => call.kind === kind).length;
    for (const kind of LIFE_KINDS) {
      expect(count(kind)).toBeGreaterThan(5);
    }
    // Gulls call far less often than crickets chirp.
    expect(count('gulls')).toBeLessThan(count('crickets') / 3);
  });

  it('begin again after the time was set back or far ahead, without a burst', () => {
    const life = new AmbientLife(9);
    listen(life, 20, LIVELY);
    // A new flight: time starts over.
    expect(life.due(0, LIVELY)).toEqual([]);
    const after = listen(life, 10, LIVELY, 1 / 60);
    expect(after.length).toBeGreaterThan(2);
    // Far ahead (a long pause, a jump of the clock): one moment of nothing, then as ever.
    expect(life.due(500, LIVELY)).toEqual([]);
    expect(listen(life, 10, LIVELY, 500 + 1 / 60).length).toBeLessThan(10);
  });
});
