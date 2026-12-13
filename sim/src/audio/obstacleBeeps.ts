import { SENSING_CHOSEN } from '../drone/air2s.config';
import type { DroneState } from '../drone/droneState';
import { type ObstacleLevel, obstacleLevel } from '../drone/obstacleSensing';
import type { ToneSpec } from './soundModel';

/**
 * The beeps of the obstacle sensors: the nearer something is, the faster and the higher
 * they come. Plain code that is told the simulated time; the engine only plays them.
 */

const URGENCY: Record<ObstacleLevel, number> = { none: 0, warn: 1, near: 2, close: 3 };

/** The aircraft counts as moving towards something from this speed, in m/s. */
const MOVING = 0.3;

/**
 * How urgently the aircraft should beep right now. It beeps for what it is flying
 * towards and for what its sensors hold it back from, not for something it merely
 * hovers next to: a pilot who has parked the aircraft under a tree is not nagged.
 */
export function beepLevel(
  state: Pick<
    DroneState,
    'obstacleFront' | 'obstacleBack' | 'obstacleUp' | 'avoiding' | 'heading' | 'vx' | 'vy' | 'vz'
  >,
): ObstacleLevel {
  const forward = state.vx * Math.sin(state.heading) - state.vz * Math.cos(state.heading);
  const held = state.avoiding;
  const levels: ObstacleLevel[] = [];
  if (forward > MOVING || held === 'front' || held === 'round' || held === 'over') {
    levels.push(obstacleLevel(state.obstacleFront));
  }
  if (forward < -MOVING || held === 'back') {
    levels.push(obstacleLevel(state.obstacleBack));
  }
  if (state.vy > MOVING || held === 'up') {
    levels.push(obstacleLevel(state.obstacleUp));
  }
  return levels.reduce<ObstacleLevel>(
    (worst, level) => (URGENCY[level] > URGENCY[worst] ? level : worst),
    'none',
  );
}

/** One beep: short and harsh, higher the nearer the obstacle is. */
export function obstacleBeep(level: Exclude<ObstacleLevel, 'none'>): ToneSpec {
  const frequency = { warn: 880, near: 1047, close: 1319 }[level];
  return {
    name: `obstacle-${level}`,
    notes: [{ frequency, start: 0, duration: 0.06, shape: 'square', level: 0.22 }],
  };
}

/** Decides when the next beep is due. Ask it once for every step of the simulation. */
export class ObstacleBeeper {
  private nextAt = -Infinity;
  private lastTime = -Infinity;
  private last: ObstacleLevel = 'none';

  /**
   * @param time simulated time in seconds
   * @returns the beep to play now, or null
   */
  due(time: number, level: ObstacleLevel): ToneSpec | null {
    const nearer = URGENCY[level] > URGENCY[this.last];
    // Time that runs backwards is a new flight: nothing is owed from the old one.
    const newFlight = time < this.lastTime;
    this.last = level;
    this.lastTime = time;
    if (level === 'none') {
      return null;
    }
    if (!nearer && !newFlight && time < this.nextAt) {
      return null;
    }
    this.nextAt = time + SENSING_CHOSEN.beepEvery[level];
    return obstacleBeep(level);
  }
}
