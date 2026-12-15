import type { EnvId } from '../world/environment';
import type { ToneNote, ToneSpec } from './soundModel';

/**
 * What a place sounds like where the listener is: the wind, water close by, the hum of a
 * town, and what lives there (birds by day, crickets by night, gulls by the sea).
 *
 * Like `soundModel.ts`, nothing here makes a sound: these functions say how loud each
 * part is, and when a bird calls. The audio engine plays it. The listener is the camera.
 *
 * All of it is generated; there are no recordings.
 */

/** How water sounds: surf washes in and out, a lake laps quietly, a river runs steadily. */
export type WaterKind = 'surf' | 'lake' | 'river';

/** The sound of a place, as how much of each part it has (0: none, 1: a lot). */
export interface AmbienceProfile {
  /** The open air with no wind at all: no place is dead silent. */
  air: number;
  /** Songbirds, by day and near the ground. */
  birds: number;
  /** Gulls, by day and near water. */
  gulls: number;
  /** Crickets, in the dark and near the ground. */
  crickets: number;
  /** The hum of a town. */
  hum: number;
  /** How far from the place's start the town hums, in metres; 0: everywhere. */
  humWithin: number;
  /** What its water sounds like, or null where it has none. */
  water: WaterKind | null;
}

/** Tune the sound of a place here. */
export const AMBIENCE: Readonly<Record<EnvId, AmbienceProfile>> = {
  test: { air: 0.05, birds: 0.5, gulls: 0, crickets: 0.6, hum: 0, humWithin: 0, water: null },
  hills: { air: 0.07, birds: 0.8, gulls: 0, crickets: 0.8, hum: 0, humWithin: 0, water: null },
  mountains: {
    air: 0.12,
    birds: 0.5,
    gulls: 0,
    crickets: 0.3,
    hum: 0,
    humWithin: 0,
    water: 'lake',
  },
  ocean: { air: 0.14, birds: 0.15, gulls: 0.8, crickets: 0.2, hum: 0, humWithin: 0, water: 'surf' },
  beach: { air: 0.1, birds: 0.2, gulls: 0.7, crickets: 0.5, hum: 0, humWithin: 0, water: 'surf' },
  city: {
    air: 0.05,
    birds: 0.4,
    gulls: 0,
    crickets: 0.25,
    hum: 0.8,
    humWithin: 1400,
    water: 'river',
  },
};

/** Where the listener is, and what the moment is like there. */
export interface AmbienceInput {
  /** Height of the listener above the land or the water below, in metres. */
  height: number;
  /** Distance to the nearest water, in metres; Infinity: none near. */
  water: number;
  /** Speed of the wind where the listener is, in m/s. */
  wind: number;
  /** 0 by day, 1 in the dark (`SceneLight.lamps`). */
  night: number;
  /** Distance over the ground from the place's start, in metres. */
  fromStart: number;
}

/** What the audio engine needs of the surroundings for one moment. Loudness is 0 to 1. */
export interface AmbienceFrame {
  windGain: number;
  /** The wind is a dull roar; everything above this many hertz is taken away. */
  windFrequency: number;
  waterGain: number;
  /** Where the water's noise is centred, in hertz: higher as a wave washes in. */
  waterFrequency: number;
  humGain: number;
  /** How lively each kind of animal is right now, 0 (silent) to 1. */
  birds: number;
  gulls: number;
  crickets: number;
}

export const SILENT_AMBIENCE: Readonly<AmbienceFrame> = {
  windGain: 0,
  windFrequency: 200,
  waterGain: 0,
  waterFrequency: 600,
  humGain: 0,
  birds: 0,
  gulls: 0,
  crickets: 0,
};

export const AMBIENCE_TUNING = {
  /** Wind speed at which the wind is at full loudness, in m/s. */
  windFull: 18,
  /** Loudness follows the wind's speed to this power. */
  windExponent: 1.5,
  /** The wind's roar: this many hertz in still air, and so many more for every m/s. */
  windFrequency: 160,
  windFrequencyPerSpeed: 28,
  /** By kind of water: how loud next to it, and the distance at which that has halved. */
  water: {
    surf: { level: 0.75, reach: 45, low: 420, high: 1500 },
    lake: { level: 0.2, reach: 10, low: 500, high: 900 },
    river: { level: 0.3, reach: 14, low: 700, high: 1100 },
  },
  /** A wave of the surf takes about this long to wash in and out, in seconds. */
  washPeriod: 8.3,
  /** A second, slower swing, so that no two waves sound the same. */
  washDrift: 23,
  /** The quietest moment between two waves, as a share of the loudest. */
  washLeast: 0.35,
  /** Height above the ground at which each has halved (the hum), or is a half (the rest). */
  humHalfHeight: 200,
  birdsHalfHeight: 35,
  gullsHalfHeight: 70,
  cricketsHalfHeight: 20,
  /** A town at night hums this much less. */
  humNightDrop: 0.45,
  /** Birds keep quiet in a wind of about this many m/s. */
  birdsCalmWind: 10,
  /** Gulls keep to within about this of the water, in metres. */
  gullsNearWater: 300,
  /** Seconds between two calls when a kind is at its liveliest. */
  callEvery: { birds: 1.6, gulls: 5.5, crickets: 1.1 },
  /** A kind this quiet makes no call at all. */
  leastLively: 0.03,
  /** How far to one side a call can be heard, 0 to 1. */
  panWidth: 0.7,
} as const;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** 1 next to something and a half at `half`, falling off faster beyond. */
function near(distance: number, half: number): number {
  const ratio = Math.max(distance, 0) / half;
  return 1 / (1 + ratio * ratio);
}

/**
 * How far a wave of the surf has washed in at a moment: 1 as it breaks, `washLeast` in
 * the lull before the next. By simulated time, so the same flight hears the same sea.
 */
export function wash(time: number): number {
  const { washPeriod, washDrift, washLeast } = AMBIENCE_TUNING;
  const swing =
    0.5 +
    0.5 *
      Math.sin(
        (2 * Math.PI * time) / washPeriod + 0.7 * Math.sin((2 * Math.PI * time) / washDrift),
      );
  // A wave comes in quickly and runs out slowly: the swing, sharpened.
  return washLeast + (1 - washLeast) * swing * swing;
}

/**
 * The surroundings at the listener for one moment.
 * @param time simulated seconds, for the wash of the surf
 */
export function ambienceFrame(
  profile: Readonly<AmbienceProfile>,
  input: Readonly<AmbienceInput>,
  time: number,
): AmbienceFrame {
  const tuning = AMBIENCE_TUNING;
  const day = 1 - clamp(input.night, 0, 1);
  const wind = Math.max(input.wind, 0);

  const blowing = Math.pow(clamp(wind / tuning.windFull, 0, 1), tuning.windExponent);
  const windGain = clamp(profile.air + (1 - profile.air) * blowing, 0, 1);

  let waterGain = 0;
  let waterFrequency = SILENT_AMBIENCE.waterFrequency;
  if (profile.water && Number.isFinite(input.water)) {
    const water = tuning.water[profile.water];
    // Only the surf comes and goes; a lake and a river are steady.
    const swell = profile.water === 'surf' ? wash(time) : 1;
    waterGain = water.level * near(input.water, water.reach) * swell;
    waterFrequency = water.low + (water.high - water.low) * swell;
  }

  const inTown =
    profile.humWithin > 0 ? 1 / (1 + Math.pow(input.fromStart / profile.humWithin, 6)) : 1;
  const humGain =
    (profile.hum * inTown * (1 - tuning.humNightDrop * (1 - day))) /
    (1 + Math.max(input.height, 0) / tuning.humHalfHeight);

  return {
    windGain,
    windFrequency: tuning.windFrequency + tuning.windFrequencyPerSpeed * Math.min(wind, 30),
    waterGain,
    waterFrequency,
    humGain,
    birds:
      profile.birds *
      day *
      near(input.height, tuning.birdsHalfHeight) *
      near(wind, tuning.birdsCalmWind),
    gulls:
      profile.gulls *
      (0.2 + 0.8 * day) *
      near(input.height, tuning.gullsHalfHeight) *
      near(input.water, tuning.gullsNearWater),
    crickets: profile.crickets * (1 - day) * near(input.height, tuning.cricketsHalfHeight),
  };
}

/** Rings round the listener in which water is looked for, in metres. */
const WATER_RINGS = [6, 14, 30, 60, 120, 240, 480];
const WATER_DIRECTIONS = 8;

/**
 * The distance from a spot to the nearest water, in metres, or Infinity where none is
 * within reach. It looks straight below and on rings round the spot, which is plenty for
 * something that only sets a loudness.
 * @param waterAt the place's water: the height of its surface over a spot, or null
 */
export function nearestWater(
  waterAt: (x: number, z: number, time: number) => number | null,
  x: number,
  y: number,
  z: number,
  time: number,
): number {
  const below = waterAt(x, z, time);
  if (below !== null) {
    return Math.max(y - below, 0);
  }
  for (const ring of WATER_RINGS) {
    let nearest = Infinity;
    for (let step = 0; step < WATER_DIRECTIONS; step++) {
      const angle = (2 * Math.PI * step) / WATER_DIRECTIONS;
      const surface = waterAt(x + Math.sin(angle) * ring, z + Math.cos(angle) * ring, time);
      if (surface !== null) {
        nearest = Math.min(nearest, Math.hypot(ring, y - surface));
      }
    }
    if (nearest !== Infinity) {
      return nearest;
    }
  }
  return Infinity;
}

// ---- What lives in a place: calls, one at a time ------------------------------------------

export const LIFE_KINDS = ['birds', 'gulls', 'crickets'] as const;
export type LifeKind = (typeof LIFE_KINDS)[number];

/** One call of a bird, a gull or a cricket. */
export interface AmbientCall {
  kind: LifeKind;
  tone: ToneSpec;
  /** Loudness, 0 to 1. */
  level: number;
  /** Where it is heard from, left (-1) to right (1). */
  pan: number;
}

/** A small generator of numbers from 0 to 1, the same for the same seed. */
function randomFrom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** A songbird: one of four short songs, a little higher or lower every time. */
export function birdCall(random: () => number): ToneSpec {
  const pitch = 0.85 + 0.35 * random();
  const note = (
    frequency: number,
    slideTo: number,
    start: number,
    duration: number,
    level = 0.22,
  ): ToneNote => ({
    frequency: frequency * pitch,
    slideTo: slideTo * pitch,
    start,
    duration,
    shape: 'sine',
    level,
  });
  const song = Math.floor(random() * 4);
  switch (song) {
    case 0:
      // Two notes, up and then down.
      return {
        name: 'bird-two-notes',
        notes: [note(3200, 3900, 0, 0.08), note(2700, 2400, 0.12, 0.13)],
      };
    case 1:
      // A quick trill on one note.
      return {
        name: 'bird-trill',
        notes: [0, 1, 2, 3, 4, 5].map((index) => note(4300, 4100, index * 0.07, 0.04, 0.18)),
      };
    case 2:
      // One rising whistle.
      return { name: 'bird-whistle', notes: [note(1900, 2800, 0, 0.24, 0.2)] };
    default:
      // High and low by turns.
      return {
        name: 'bird-two-tone',
        notes: [0, 1, 2, 3].map((index) =>
          index % 2 === 0
            ? note(3600, 3500, index * 0.16, 0.09)
            : note(3000, 2900, index * 0.16, 0.09),
        ),
      };
  }
}

/** A gull: a few falling cries, the first one drawn out. */
export function gullCall(random: () => number): ToneSpec {
  const pitch = 0.9 + 0.25 * random();
  const cries = 3 + Math.floor(random() * 3);
  const notes: ToneNote[] = [];
  let start = 0;
  for (let cry = 0; cry < cries; cry++) {
    const duration = cry === 0 ? 0.42 : 0.2;
    notes.push({
      frequency: (cry === 0 ? 950 : 1180) * pitch,
      slideTo: (cry === 0 ? 1250 : 830) * pitch,
      start,
      duration,
      shape: 'triangle',
      level: 0.24,
    });
    start += duration + 0.09;
  }
  return { name: 'gull', notes };
}

/** A cricket: one run of very short, very high pulses. */
export function cricketCall(random: () => number): ToneSpec {
  const frequency = 4200 + 600 * random();
  const pulses = 9 + Math.floor(random() * 7);
  return {
    name: 'cricket',
    notes: Array.from({ length: pulses }, (_, index) => ({
      frequency,
      start: index * 0.045,
      duration: 0.024,
      shape: 'sine' as const,
      level: 0.11,
    })),
  };
}

const CALL: Record<LifeKind, (random: () => number) => ToneSpec> = {
  birds: birdCall,
  gulls: gullCall,
  crickets: cricketCall,
};

/**
 * Says when the next bird, gull or cricket calls. It is told the simulated time, so the
 * same flight hears the same calls, and how lively each kind is right now: the livelier,
 * the more often and the louder.
 */
export class AmbientLife {
  private readonly random: () => number;
  private readonly next: Record<LifeKind, number> = { birds: 0, gulls: 0, crickets: 0 };
  private last = Number.NEGATIVE_INFINITY;

  constructor(seed = 1) {
    this.random = randomFrom(seed);
  }

  /**
   * The calls that are due at `time`: one of each kind at most.
   * @param out filled and returned, so that nothing is made anew for every picture
   */
  due(
    time: number,
    lively: Readonly<Pick<AmbienceFrame, LifeKind>>,
    out: AmbientCall[] = [],
  ): AmbientCall[] {
    out.length = 0;
    // A new flight, or time set back or far ahead: begin again from here.
    const jumped = time < this.last || time - this.last > 5;
    this.last = time;
    for (const kind of LIFE_KINDS) {
      if (jumped) {
        this.next[kind] = time + this.random() * AMBIENCE_TUNING.callEvery[kind];
        continue;
      }
      if (time < this.next[kind]) {
        continue;
      }
      const share = clamp(lively[kind], 0, 1);
      if (share < AMBIENCE_TUNING.leastLively) {
        // Nobody about. Look again soon.
        this.next[kind] = time + 1;
        continue;
      }
      out.push({
        kind,
        tone: CALL[kind](this.random),
        level: 0.3 + 0.7 * share,
        pan: (this.random() * 2 - 1) * AMBIENCE_TUNING.panWidth,
      });
      const wait = AMBIENCE_TUNING.callEvery[kind] * (0.6 + 0.8 * this.random());
      this.next[kind] = time + wait / Math.max(share, 0.15);
    }
    return out;
  }
}
