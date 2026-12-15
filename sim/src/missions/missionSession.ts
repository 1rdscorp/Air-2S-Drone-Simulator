import type { SettingsStorage } from '../core/graphicsSettings';
import type { DroneState } from '../drone/droneState';
import type { Goal, Mission, MissionSite } from './mission';
import {
  type MissionResult,
  type MissionRun,
  resultOf,
  type RunEvent,
  startRun,
  stepRun,
} from './missionRun';
import { type BestResults, loadBestResults, recordResult, saveBestResults } from './missionStorage';
import { failureResultText, type ResultText, resultText } from './missionText';

/**
 * The mission the pilot is flying, if any: which one, how the flight of it stands, the
 * result to show when it is over, and the best results so far. It is told what the
 * aircraft does after every step of the simulation and never changes the flight.
 */
export class MissionSession {
  /** The mission that was chosen; null in free flight. */
  mission: Mission | null = null;
  /** The flight of it; null while its place is still loading. */
  run: MissionRun | null = null;
  /** The numbers of the mission that was finished last; null until one is. */
  result: MissionResult | null = null;
  /** What the result on the screen says; null when none is shown. */
  resultShown: ResultText | null = null;
  readonly best: BestResults;
  private readonly events: RunEvent[] = [];

  constructor(private readonly storage: SettingsStorage | null) {
    this.best = loadBestResults(storage);
  }

  /** Chooses a mission. Its flight begins with `begin`, once its place is there. */
  choose(mission: Mission): void {
    this.mission = mission;
    this.run = null;
    this.result = null;
    this.resultShown = null;
  }

  /**
   * Starts the chosen mission from the beginning, with its goals placed in the place.
   * @returns the goals, for the markers
   */
  begin(site: MissionSite): readonly Goal[] {
    const { mission } = this;
    if (!mission) {
      return [];
    }
    const goals = mission.plan(site);
    this.run = startRun(goals, mission);
    this.result = null;
    this.resultShown = null;
    return goals;
  }

  /** Back to free flight. */
  leave(): void {
    this.mission = null;
    this.run = null;
    this.result = null;
    this.resultShown = null;
  }

  /** Puts the result away; the mission stays as it ended. */
  dismissResult(): void {
    this.resultShown = null;
  }

  /**
   * Looks at the aircraft after a step of the simulation.
   * @param report called for everything that happened in the mission with this step
   */
  step(
    state: Readonly<DroneState>,
    shutter: boolean,
    dt: number,
    report: (event: RunEvent, run: MissionRun) => void,
  ): void {
    const { run, mission } = this;
    if (!run || !mission || run.status === 'complete' || run.status === 'failed') {
      return;
    }
    this.events.length = 0;
    stepRun(run, state, shutter, dt, this.events);
    for (const event of this.events) {
      if (event.type === 'complete') {
        const result = resultOf(run);
        const before = this.best[mission.id];
        const isBest = recordResult(this.best, mission.id, result);
        if (isBest) {
          saveBestResults(this.storage, this.best);
        }
        this.result = result;
        this.resultShown = resultText(result, run.parSeconds, before, isBest);
      } else if (event.type === 'failed') {
        this.resultShown = failureResultText(event.failure);
      }
      report(event, run);
    }
  }
}
