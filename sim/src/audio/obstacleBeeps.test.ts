import { describe, expect, it } from 'vitest';
import { SENSING_CHOSEN } from '../drone/air2s.config';
import { createFlyingState } from '../drone/droneState';
import { beepLevel, ObstacleBeeper, obstacleBeep } from './obstacleBeeps';
import { toneLength } from './soundModel';

/** A hover facing north with something `front` metres ahead. */
function facing(front: number, more: Partial<ReturnType<typeof createFlyingState>> = {}) {
  return { ...createFlyingState(5), obstacleFront: front, ...more };
}

describe('how urgently the aircraft beeps', () => {
  it('for what it flies towards, by how near that is', () => {
    expect(beepLevel(facing(8, { vz: -3 }))).toBe('warn');
    expect(beepLevel(facing(4, { vz: -3 }))).toBe('near');
    expect(beepLevel(facing(2, { vz: -1 }))).toBe('close');
    expect(beepLevel(facing(20, { vz: -10 }))).toBe('none');
    expect(beepLevel(facing(Infinity, { vz: -10 }))).toBe('none');
  });

  it('not for what it only hovers next to, or flies away from', () => {
    expect(beepLevel(facing(2))).toBe('none');
    expect(beepLevel(facing(2, { vz: 4 }))).toBe('none');
    // Sideways along a wall is not towards it either.
    expect(beepLevel(facing(2, { vx: 4 }))).toBe('none');
  });

  it('for what the sensors hold it back from, even standing still', () => {
    expect(beepLevel(facing(2, { avoiding: 'front' }))).toBe('close');
    expect(beepLevel(facing(6, { avoiding: 'round' }))).toBe('warn');
    expect(beepLevel({ ...createFlyingState(5), obstacleUp: 1, avoiding: 'up' })).toBe('close');
    expect(beepLevel({ ...createFlyingState(5), obstacleBack: 4, avoiding: 'back' })).toBe('near');
  });

  it('for what is behind when it flies backwards, and above when it climbs', () => {
    const state = { ...createFlyingState(5), obstacleFront: 2, obstacleBack: 8, obstacleUp: 4 };
    expect(beepLevel({ ...state, vz: 2 })).toBe('warn');
    expect(beepLevel({ ...state, vy: 1 })).toBe('near');
    // The nearest of the two it is moving towards.
    expect(beepLevel({ ...state, vz: 2, vy: 1 })).toBe('near');
  });

  it('goes by the nose, not by the compass', () => {
    // Facing east and flying east: +x is ahead.
    expect(beepLevel(facing(4, { heading: Math.PI / 2, vx: 3 }))).toBe('near');
    expect(beepLevel(facing(4, { heading: Math.PI / 2, vz: -3 }))).toBe('none');
  });
});

describe('the beeps', () => {
  it('are short, and higher the nearer something is', () => {
    const tones = (['warn', 'near', 'close'] as const).map((level) => obstacleBeep(level));
    const pitches = tones.map((tone) => tone.notes[0]?.frequency ?? 0);
    expect(pitches).toEqual([...pitches].sort((a, b) => a - b));
    expect(new Set(pitches).size).toBe(3);
    for (const tone of tones) {
      expect(toneLength(tone)).toBeLessThan(0.1);
      expect(tone.name).toMatch(/^obstacle-/);
    }
  });

  /** Counts the beeps of `seconds` at one level, asked 120 times a second. */
  function count(
    beeper: ObstacleBeeper,
    from: number,
    seconds: number,
    level: 'warn' | 'near' | 'close',
  ) {
    let beeps = 0;
    for (let step = 0; step < seconds * 120; step++) {
      beeps += beeper.due(from + step / 120, level) ? 1 : 0;
    }
    return beeps;
  }

  it('come faster the nearer something is', () => {
    expect(count(new ObstacleBeeper(), 0, 10, 'warn')).toBe(10 / SENSING_CHOSEN.beepEvery.warn);
    expect(count(new ObstacleBeeper(), 0, 10, 'near')).toBe(10 / SENSING_CHOSEN.beepEvery.near);
    expect(count(new ObstacleBeeper(), 0, 10, 'close')).toBe(10 / SENSING_CHOSEN.beepEvery.close);
  });

  it('begin at once, and at once again when something comes nearer', () => {
    const beeper = new ObstacleBeeper();
    expect(beeper.due(5, 'none')).toBeNull();
    expect(beeper.due(5.1, 'warn')?.name).toBe('obstacle-warn');
    expect(beeper.due(5.2, 'warn')).toBeNull();
    expect(beeper.due(5.3, 'near')?.name).toBe('obstacle-near');
    expect(beeper.due(5.4, 'close')?.name).toBe('obstacle-close');
    // Further off again: no extra beep, the slower rhythm.
    expect(beeper.due(5.5, 'warn')).toBeNull();
    expect(beeper.due(5.7, 'warn')?.name).toBe('obstacle-warn');
  });

  it('stop when nothing is near, and start afresh in a new flight', () => {
    const beeper = new ObstacleBeeper();
    expect(beeper.due(100, 'warn')).not.toBeNull();
    expect(beeper.due(100.2, 'none')).toBeNull();
    // The clock starts again at 0 with a new place.
    expect(beeper.due(0.1, 'warn')).not.toBeNull();
  });
});
