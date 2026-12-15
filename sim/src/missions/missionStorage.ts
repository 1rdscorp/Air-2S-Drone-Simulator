import type { SettingsStorage } from '../core/graphicsSettings';
import { MISSION_IDS, type MissionId } from './mission';
import { type MissionResult, starsFor } from './missionRun';

/**
 * The best result of every mission, kept in the browser.
 * TODO(step-34): the settings screen keeps all settings in one place.
 */
export interface BestResult {
  /** 0 to 100. */
  score: number;
  stars: 1 | 2 | 3;
  /** The time of that flight, in seconds. */
  seconds: number;
}

export type BestResults = Partial<Record<MissionId, BestResult>>;

/** Where the results are kept in the browser. */
export const MISSION_STORAGE_KEY = 'air2s-sim.missions';

/** Results from whatever was stored: anything not understood is left out. */
export function parseBestResults(stored: unknown): BestResults {
  const results: BestResults = {};
  if (typeof stored !== 'object' || stored === null) {
    return results;
  }
  for (const id of MISSION_IDS) {
    const entry: unknown = (stored as Record<string, unknown>)[id];
    if (typeof entry !== 'object' || entry === null) {
      continue;
    }
    const { score, seconds } = entry as Record<string, unknown>;
    if (
      typeof score === 'number' &&
      typeof seconds === 'number' &&
      Number.isFinite(score) &&
      Number.isFinite(seconds) &&
      score >= 0 &&
      score <= 100 &&
      seconds >= 0
    ) {
      results[id] = { score: Math.round(score), stars: starsFor(score), seconds };
    }
  }
  return results;
}

/** The results saved in this browser; none when there are none or they cannot be read. */
export function loadBestResults(storage: SettingsStorage | null): BestResults {
  try {
    const text = storage?.getItem(MISSION_STORAGE_KEY);
    return parseBestResults(text ? (JSON.parse(text) as unknown) : null);
  } catch {
    return {};
  }
}

/** Saves the results. Returns false when the browser would not keep them. */
export function saveBestResults(storage: SettingsStorage | null, results: BestResults): boolean {
  try {
    storage?.setItem(MISSION_STORAGE_KEY, JSON.stringify(results));
    return storage !== null;
  } catch {
    return false;
  }
}

/** Whether a result beats the best so far: more points, or the same points in less time. */
export function isBetter(result: MissionResult, best: BestResult | undefined): boolean {
  return (
    !best ||
    result.score > best.score ||
    (result.score === best.score && result.seconds < best.seconds)
  );
}

/**
 * Takes a finished mission into the results.
 * @returns true when it is the best flight of that mission so far
 */
export function recordResult(results: BestResults, id: MissionId, result: MissionResult): boolean {
  if (!isBetter(result, results[id])) {
    return false;
  }
  results[id] = { score: result.score, stars: result.stars, seconds: result.seconds };
  return true;
}
