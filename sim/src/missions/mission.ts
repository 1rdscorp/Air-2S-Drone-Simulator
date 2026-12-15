import type { TimePresetId } from '../sky/timeOfDay';
import type { WeatherId, WindOverride } from '../sky/weather';
import type { EnvId, WorldStats } from '../world/environment';

/**
 * A training mission as plain data: where it is flown, in what light and weather, and the
 * goals the pilot has to reach, one after the other. What happens while it is flown is
 * `missionRun.ts`; the six missions themselves are in `missions.ts`.
 */

export const MISSION_IDS = ['first', 'gates', 'pier', 'wind', 'lighthouse', 'night'] as const;
export type MissionId = (typeof MISSION_IDS)[number];

/** Start the motors and climb: reached once the aircraft flies this high above the surface. */
export interface TakeOffGoal {
  kind: 'takeOff';
  text: string;
  /** Metres above whatever the aircraft stood on. */
  height: number;
}

/** A ball in the air to fly into and stay in for a while. */
export interface HoverGoal {
  kind: 'hover';
  text: string;
  x: number;
  /** The middle of the ball, in the world. */
  y: number;
  z: number;
  radius: number;
  /** Seconds to stay inside without leaving; 0: flying into it is enough. */
  hold: number;
}

/** A ring to fly through, from either side. */
export interface GateGoal {
  kind: 'gate';
  text: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  /** The way through it, as a compass bearing in degrees; the other way counts as well. */
  headingDeg: number;
}

/** Something to take a photo of: the shutter counts while the camera points at it. */
export interface PhotoGoal {
  kind: 'photo';
  text: string;
  /** What is to be in the middle of the picture. */
  x: number;
  y: number;
  z: number;
  /** The aircraft is to be no further from it than this, in metres. */
  within: number;
}

/** A spot to land on and stop the motors. */
export interface LandGoal {
  kind: 'land';
  text: string;
  x: number;
  /** The height of the surface to land on, in the world. */
  y: number;
  z: number;
  radius: number;
}

export type Goal = TakeOffGoal | HoverGoal | GateGoal | PhotoGoal | LandGoal;
export type GoalKind = Goal['kind'];

/** A goal that is somewhere: every one but the take-off. */
export type PlacedGoal = Exclude<Goal, TakeOffGoal>;

export function isPlaced(goal: Goal): goal is PlacedGoal {
  return goal.kind !== 'takeOff';
}

/** The light and the weather a mission is flown in. */
export interface MissionSetup {
  /** One of the moments of the day, or an hour (0 to 24). */
  time: TimePresetId | number;
  weather: WeatherId;
  /** A wind in place of the weather's own. */
  wind?: WindOverride;
  /** The charge the flight starts with, in percent; a full battery when left out. */
  battery?: number;
  /**
   * True: the controller's signal is not weakened by distance or by what stands in the
   * way, for a goal the pilot cannot see from the start.
   */
  clearSignal?: boolean;
}

/** What a mission is told about the place it is flown in, to put its goals there. */
export interface MissionSite {
  /** Where the flight starts; `y` is the surface there. */
  spawn: { x: number; y: number; z: number; headingDeg: number };
  /** What the place reports about itself: where its pier, its ship or its roof is. */
  stats: WorldStats;
  /** The top of whatever is over a spot, or the water where that is higher. */
  surfaceAt(x: number, z: number): number;
}

export interface Mission {
  id: MissionId;
  name: string;
  place: EnvId;
  /** One line for the list of missions. */
  summary: string;
  /** What the pilot is told when it starts. */
  brief: string;
  setup: MissionSetup;
  /** A good time, in seconds: flown this fast, the time gives its full points. */
  parSeconds: number;
  /** Later than this the mission has failed, in seconds. */
  limitSeconds: number;
  /** The goals, in the order they are flown, placed in the place as it is. */
  plan(site: MissionSite): Goal[];
}

/** The rules every mission is flown and scored by. */
export const MISSION_RULES = {
  /** A landing counts on a surface no further than this from the goal's height, in metres. */
  landingHeightWithin: 2,
  /** A photo counts with its subject no further than this from the middle of the picture, in degrees. */
  photoAimDeg: 8,
  /** The points: for reaching every goal, for the time, and for landing in the middle of the mark. */
  points: { done: 50, time: 30, landing: 20 },
  /** At this many times the good time, and beyond, the time gives no points. */
  slowestTimes: 2,
  /** A landing this near the middle of the mark gives its full points, in metres. */
  landingFullWithin: 0.3,
  /** A mission needs a height limit this far above its highest goal, in metres. */
  heightRoom: 15,
  /** Stars by points: three from the first number, two from the second, one for finishing. */
  stars: { three: 85, two: 65 },
} as const;

/** A number the place reports about itself; a mission cannot be planned without it. */
export function siteNumber(site: MissionSite, name: string): number {
  const value = site.stats[name];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`The place does not say where "${name}" is`);
  }
  return value;
}

/**
 * The highest goal above the start, in metres: a mission cannot be flown under a height
 * limit lower than that.
 */
export function highestGoal(goals: readonly Goal[], startY: number): number {
  let highest = 0;
  for (const goal of goals) {
    if (isPlaced(goal)) {
      const top = goal.kind === 'hover' || goal.kind === 'gate' ? goal.y + goal.radius : goal.y;
      highest = Math.max(highest, top - startY);
    }
  }
  return highest;
}
