import { describe, expect, it } from 'vitest';
import type { Goal } from './mission';
import { type MissionResult, startRun } from './missionRun';
import {
  bestText,
  failureResultText,
  formatGoalDistance,
  formatMissionTime,
  missionLabelText,
  panelText,
  resultText,
  runMessage,
  runPrompt,
  runSound,
  starsText,
} from './missionText';

const goals: Goal[] = [
  { kind: 'takeOff', text: 'Start the motors and take off', height: 1 },
  { kind: 'hover', text: 'Hold in the marker', x: 0, y: 10, z: 0, radius: 2, hold: 5 },
  { kind: 'land', text: 'Land on the pad', x: 0, y: 0, z: 0, radius: 1.5 },
];
const newRun = () => startRun(goals, { parSeconds: 75, limitSeconds: 300 });

describe('the words of a mission', () => {
  it('writes times and distances', () => {
    expect(formatMissionTime(0)).toBe('0:00');
    expect(formatMissionTime(59.9)).toBe('0:59');
    expect(formatMissionTime(83.4)).toBe('1:23');
    expect(formatMissionTime(-3)).toBe('0:00');
    expect(formatGoalDistance(7.4)).toBe('7 m');
    expect(formatGoalDistance(581)).toBe('581 m');
    expect(formatGoalDistance(999.7)).toBe('1.0 km');
    expect(formatGoalDistance(1840)).toBe('1.8 km');
  });

  it('draws stars', () => {
    expect(starsText(3)).toBe('★★★');
    expect(starsText(2)).toBe('★★☆');
    expect(starsText(1)).toBe('★☆☆');
  });

  it('says in the panel which goal is next and what the clock shows', () => {
    const run = newRun();
    expect(panelText(run)).toEqual({
      step: 'Goal 1 of 3',
      goal: 'Start the motors and take off',
      clock: '0:00',
      par: 'good time 1:15 · the clock starts with the motors',
    });
    run.status = 'running';
    run.goal = 1;
    run.seconds = 12.3;
    expect(panelText(run)).toEqual({
      step: 'Goal 2 of 3',
      goal: 'Hold in the marker',
      clock: '0:12',
      par: 'good time 1:15',
    });
  });

  it('counts down a hover while the aircraft is in the ball', () => {
    const run = newRun();
    run.status = 'running';
    run.goal = 1;
    run.held = 1.2;
    expect(panelText(run).goal).toBe('Hold in the marker · 4 s to go');
    run.held = 4.9;
    expect(panelText(run).goal).toBe('Hold in the marker · 1 s to go');
  });

  it('says in the panel how a mission ended', () => {
    const run = newRun();
    run.status = 'complete';
    run.goal = 3;
    run.seconds = 61;
    expect(panelText(run)).toMatchObject({ step: 'Mission complete', goal: '', clock: '1:01' });
    run.status = 'failed';
    run.failure = 'outOfTime';
    expect(panelText(run)).toMatchObject({ step: 'Mission failed', goal: 'The time ran out' });
  });

  it('has a message for what the pilot needs to be told', () => {
    const run = newRun();
    expect(runMessage({ type: 'started' }, run)).toBeNull();
    expect(runMessage({ type: 'goalReached', goal: 0 }, run)).toEqual({
      key: 'mission',
      text: 'Goal 1 of 3 reached',
      kind: 'info',
    });
    // The last goal is followed by the result.
    expect(runMessage({ type: 'goalReached', goal: 2 }, run)).toBeNull();
    expect(runMessage({ type: 'missedLanding' }, run)?.kind).toBe('warning');
    expect(runMessage({ type: 'photoMissed', why: 'tooFar' }, run)?.text).toContain('nearer');
    expect(runMessage({ type: 'photoMissed', why: 'notAimed' }, run)?.text).toContain('middle');
    expect(runMessage({ type: 'complete' }, run)?.text).toBe('Mission complete');
    expect(runMessage({ type: 'failed', failure: 'inWater' }, run)).toEqual({
      key: 'mission',
      text: 'Mission failed · the aircraft went into the water',
      kind: 'warning',
    });
  });

  it('has a tone and spoken words for goals and endings only', () => {
    const run = newRun();
    expect(runSound({ type: 'started' }, run)).toBeNull();
    expect(runSound({ type: 'goalReached', goal: 0 }, run)).toBe('goal');
    expect(runSound({ type: 'goalReached', goal: 2 }, run)).toBeNull();
    expect(runSound({ type: 'complete' }, run)).toBe('complete');
    expect(runSound({ type: 'failed', failure: 'crashed' }, run)).toBe('failed');
    expect(runSound({ type: 'missedLanding' }, run)).toBeNull();

    expect(runPrompt({ type: 'goalReached', goal: 1 }, run)).toEqual({
      text: 'Goal reached',
      urgent: false,
    });
    expect(runPrompt({ type: 'goalReached', goal: 2 }, run)).toBeNull();
    expect(runPrompt({ type: 'complete' }, run)?.text).toBe('Mission complete');
    expect(runPrompt({ type: 'failed', failure: 'crashed' }, run)).toEqual({
      text: 'Mission failed',
      urgent: true,
    });
    expect(runPrompt({ type: 'photoMissed', why: 'tooFar' }, run)).toBeNull();
  });

  it('writes out the result of a finished mission', () => {
    const result: MissionResult = {
      score: 84,
      stars: 2,
      seconds: 83.4,
      donePoints: 50,
      timePoints: 21,
      landingPoints: 13,
      landingMiss: 0.72,
    };
    const text = resultText(result, 75, { score: 90, stars: 3, seconds: 70 }, false);
    expect(text.title).toBe('Mission complete');
    expect(text.stars).toBe('★★☆');
    expect(text.score).toBe('84 points');
    expect(text.best).toBe('Your best: 90 points in 1:10');
    expect(text.lines).toEqual([
      { label: 'Every goal reached', value: '', points: '50' },
      { label: 'Time', value: '1:23 · good time 1:15', points: '21' },
      { label: 'Landing', value: '0.7 m from the middle of the mark', points: '13' },
    ]);
    expect(resultText(result, 75, undefined, true).best).toBe('Your best flight of this mission');
    expect(resultText(result, 75, undefined, false).best).toBe('');
    expect(resultText({ ...result, landingMiss: null }, 75, undefined, true).lines).toHaveLength(2);
  });

  it('says why a mission failed', () => {
    expect(failureResultText('crashed')).toMatchObject({
      title: 'Mission failed',
      stars: '',
      score: 'The aircraft crashed',
      lines: [],
    });
  });

  it('names the mission in the corner, and the key of the list', () => {
    expect(missionLabelText(null)).toBe('Missions · 0 for the list');
    expect(missionLabelText({ name: 'Gate course' })).toBe('Mission: Gate course · 0 for the list');
  });

  it('says in the list what the best flight was', () => {
    expect(bestText(undefined)).toBe('Not flown yet');
    expect(bestText({ score: 91, stars: 3, seconds: 48 })).toBe('★★★ 91 points · 0:48');
  });
});
