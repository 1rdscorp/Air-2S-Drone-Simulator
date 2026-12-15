import type { MissionSound } from '../audio/soundModel';
import type { Prompt } from '../audio/spokenPrompts';
import type { ToastMessage } from '../ui/toasts';
import type { Mission } from './mission';
import {
  currentGoal,
  type Failure,
  holdLeft,
  type MissionResult,
  type MissionRun,
  type RunEvent,
} from './missionRun';
import type { BestResult } from './missionStorage';

/** The words of the missions: what the panel, the messages and the result say. */

/** A time as the mission's clock shows it: 83.4 is "1:23". */
export function formatMissionTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** A distance for the pointer: whole metres, kilometres from one on. */
export function formatGoalDistance(metres: number): string {
  return metres < 999.5 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(1)} km`;
}

export function starsText(stars: number): string {
  return '★'.repeat(stars) + '☆'.repeat(Math.max(3 - stars, 0));
}

export const FAILURE_WORDS: Record<Failure, string> = {
  crashed: 'The aircraft crashed',
  inWater: 'The aircraft went into the water',
  outOfTime: 'The time ran out',
};

/** What the panel shows while a mission is flown. */
export interface PanelText {
  /** "Goal 2 of 5", or how it ended. */
  step: string;
  /** What to do next. */
  goal: string;
  /** The clock, and the good time to beat. */
  clock: string;
  par: string;
}

export function panelText(run: MissionRun): PanelText {
  const par = `good time ${formatMissionTime(run.parSeconds)}`;
  const clock = formatMissionTime(run.seconds);
  if (run.status === 'complete') {
    return { step: 'Mission complete', goal: '', clock, par };
  }
  if (run.status === 'failed') {
    return {
      step: 'Mission failed',
      goal: run.failure ? FAILURE_WORDS[run.failure] : '',
      clock,
      par,
    };
  }
  const goal = currentGoal(run);
  const left = holdLeft(run);
  const holding = left !== null && run.held > 0 ? ` · ${Math.ceil(left)} s to go` : '';
  return {
    step: `Goal ${run.goal + 1} of ${run.goals.length}`,
    goal: `${goal?.text ?? ''}${holding}`,
    clock,
    par: run.status === 'ready' ? `${par} · the clock starts with the motors` : par,
  };
}

/** The message for something that happened in a mission; null for what needs none. */
export function runMessage(event: RunEvent, run: MissionRun): ToastMessage | null {
  switch (event.type) {
    case 'started':
      return null;
    case 'goalReached': {
      const next = run.goals[event.goal + 1];
      // The last goal is followed by the result, which says it all.
      return next
        ? {
            key: 'mission',
            text: `Goal ${event.goal + 1} of ${run.goals.length} reached`,
            kind: 'info',
          }
        : null;
    }
    case 'missedLanding':
      return {
        key: 'mission',
        text: 'That was not on the mark · take off again and land on it',
        kind: 'warning',
      };
    case 'photoMissed':
      return {
        key: 'mission',
        text:
          event.why === 'tooFar'
            ? 'Too far away for the photo · fly nearer'
            : 'The subject is not in the middle of the picture · turn and tilt the camera to it',
        kind: 'warning',
      };
    case 'complete':
      return { key: 'mission', text: 'Mission complete', kind: 'info' };
    case 'failed':
      return {
        key: 'mission',
        text: `Mission failed · ${FAILURE_WORDS[event.failure].toLowerCase()}`,
        kind: 'warning',
      };
  }
}

/** The tone for something that happened in a mission; null for what has none. */
export function runSound(event: RunEvent, run: MissionRun): MissionSound | null {
  switch (event.type) {
    case 'goalReached':
      // The last goal is followed at once by the tone of the finished mission.
      return event.goal + 1 < run.goals.length ? 'goal' : null;
    case 'complete':
      return 'complete';
    case 'failed':
      return 'failed';
    default:
      return null;
  }
}

/** What is said out loud for something that happened in a mission; null for what is not spoken. */
export function runPrompt(event: RunEvent, run: MissionRun): Prompt | null {
  switch (event.type) {
    case 'goalReached':
      return event.goal + 1 < run.goals.length ? { text: 'Goal reached', urgent: false } : null;
    case 'complete':
      return { text: 'Mission complete', urgent: false };
    case 'failed':
      return { text: 'Mission failed', urgent: true };
    default:
      return null;
  }
}

/** A line of the result: what it is for, what was flown, and the points it gave. */
export interface ResultLine {
  label: string;
  value: string;
  points: string;
}

export interface ResultText {
  title: string;
  /** Filled and empty stars; empty when the mission failed. */
  stars: string;
  /** "78 points", and how that compares with the best flight. */
  score: string;
  best: string;
  lines: ResultLine[];
}

/** What the result of a finished mission says. */
export function resultText(
  result: MissionResult,
  parSeconds: number,
  best: BestResult | undefined,
  isBest: boolean,
): ResultText {
  const lines: ResultLine[] = [
    { label: 'Every goal reached', value: '', points: `${result.donePoints}` },
    {
      label: 'Time',
      value: `${formatMissionTime(result.seconds)} · good time ${formatMissionTime(parSeconds)}`,
      points: `${result.timePoints}`,
    },
  ];
  if (result.landingMiss !== null) {
    lines.push({
      label: 'Landing',
      value: `${result.landingMiss.toFixed(1)} m from the middle of the mark`,
      points: `${result.landingPoints}`,
    });
  }
  return {
    title: 'Mission complete',
    stars: starsText(result.stars),
    score: `${result.score} points`,
    best: isBest
      ? 'Your best flight of this mission'
      : best
        ? `Your best: ${best.score} points in ${formatMissionTime(best.seconds)}`
        : '',
    lines,
  };
}

/** What is said of a mission that failed. */
export function failureResultText(failure: Failure): ResultText {
  return { title: 'Mission failed', stars: '', score: FAILURE_WORDS[failure], best: '', lines: [] };
}

/** The label in the corner: the mission that is flown, or how to open the list. */
export function missionLabelText(mission: Pick<Mission, 'name'> | null): string {
  return mission ? `Mission: ${mission.name} · 0 for the list` : 'Missions · 0 for the list';
}

/** One line under a mission's name in the list: the best flight so far. */
export function bestText(best: BestResult | undefined): string {
  return best
    ? `${starsText(best.stars)} ${best.score} points · ${formatMissionTime(best.seconds)}`
    : 'Not flown yet';
}
