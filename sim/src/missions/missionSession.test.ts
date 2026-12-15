import { describe, expect, it } from 'vitest';
import { SIM_DT } from '../core/gameLoop';
import { createDroneState, createFlyingState } from '../drone/droneState';
import type { Mission, MissionSite } from './mission';
import type { RunEvent } from './missionRun';
import { MissionSession } from './missionSession';
import { MISSION_STORAGE_KEY } from './missionStorage';

const SITE: MissionSite = {
  spawn: { x: 0, y: 0, z: 0, headingDeg: 0 },
  stats: {},
  surfaceAt: () => 0,
};

/** A short mission: fly into a ball, land on the pad. */
const SHORT: Mission = {
  id: 'first',
  name: 'Short',
  place: 'test',
  summary: '',
  brief: '',
  setup: { time: 10, weather: 'clear' },
  parSeconds: 20,
  limitSeconds: 60,
  plan: (site) => [
    { kind: 'hover', text: 'Ball', x: 0, y: site.spawn.y + 5, z: 0, radius: 2, hold: 0 },
    { kind: 'land', text: 'Pad', x: 0, y: site.spawn.y, z: 0, radius: 1.5 },
  ],
};

function memory() {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value);
    },
  };
}

/** Flies the short mission: into the ball, then down onto the pad, `miss` metres off its middle. */
function flyShort(session: MissionSession, miss: number, events: RunEvent[] = []): RunEvent[] {
  const report = (event: RunEvent): void => {
    events.push(event);
  };
  const flying = createFlyingState(5, { x: miss });
  session.step(flying, false, SIM_DT, report);
  const landed = createDroneState({ x: miss });
  session.step(landed, false, SIM_DT, report);
  return events;
}

describe('MissionSession', () => {
  it('is free flight until a mission is chosen and begun', () => {
    const session = new MissionSession(null);
    expect(session.mission).toBeNull();
    expect(session.begin(SITE)).toEqual([]);
    session.choose(SHORT);
    expect(session.mission).toBe(SHORT);
    // Its place may still be loading: nothing is flown yet.
    expect(session.run).toBeNull();
    const events: RunEvent[] = [];
    session.step(createFlyingState(5), false, SIM_DT, (event) => events.push(event));
    expect(events).toEqual([]);

    const goals = session.begin(SITE);
    expect(goals).toHaveLength(2);
    expect(session.run?.status).toBe('ready');
    expect(session.run?.parSeconds).toBe(20);
  });

  it('reports what happens, shows the result and keeps the best flight', () => {
    const storage = memory();
    const session = new MissionSession(storage);
    session.choose(SHORT);
    session.begin(SITE);
    const events = flyShort(session, 0.2);
    expect(events.map((event) => event.type)).toEqual([
      'started',
      'goalReached',
      'goalReached',
      'complete',
    ]);
    expect(session.result).toMatchObject({ score: 100, stars: 3 });
    expect(session.resultShown?.title).toBe('Mission complete');
    expect(session.resultShown?.best).toBe('Your best flight of this mission');
    expect(session.best.first).toMatchObject({ score: 100, stars: 3 });
    expect(storage.items.get(MISSION_STORAGE_KEY)).toContain('"first"');

    // Another session in the same browser knows the result.
    expect(new MissionSession(storage).best.first?.score).toBe(100);
  });

  it('says how a worse flight compares with the best one, and keeps the best', () => {
    const session = new MissionSession(memory());
    session.choose(SHORT);
    session.begin(SITE);
    flyShort(session, 0.2);
    session.begin(SITE);
    expect(session.resultShown).toBeNull();
    expect(session.result).toBeNull();
    flyShort(session, 1.2);
    expect(session.result?.score).toBeLessThan(100);
    expect(session.resultShown?.best).toMatch(/^Your best: 100 points in /);
    expect(session.best.first?.score).toBe(100);
  });

  it('shows why a mission failed, and saves nothing for it', () => {
    const storage = memory();
    const session = new MissionSession(storage);
    session.choose(SHORT);
    session.begin(SITE);
    const events: RunEvent[] = [];
    const state = createFlyingState(3, { x: 20 });
    session.step(state, false, SIM_DT, (event) => events.push(event));
    state.phase = 'crashed';
    session.step(state, false, SIM_DT, (event) => events.push(event));
    expect(events.map((event) => event.type)).toEqual(['started', 'failed']);
    expect(session.resultShown).toMatchObject({
      title: 'Mission failed',
      score: 'The aircraft crashed',
    });
    expect(session.result).toBeNull();
    expect(session.best).toEqual({});
    expect(storage.items.size).toBe(0);
    // Nothing more happens in a mission that is over.
    session.step(state, false, SIM_DT, (event) => events.push(event));
    expect(events).toHaveLength(2);
  });

  it('puts the result away without ending the mission, and forgets everything on leaving', () => {
    const session = new MissionSession(null);
    session.choose(SHORT);
    session.begin(SITE);
    flyShort(session, 0);
    session.dismissResult();
    expect(session.resultShown).toBeNull();
    expect(session.run?.status).toBe('complete');
    expect(session.mission).toBe(SHORT);
    session.leave();
    expect(session.mission).toBeNull();
    expect(session.run).toBeNull();
    expect(session.result).toBeNull();
    // The best flights stay.
    expect(session.best.first?.score).toBe(100);
  });
});
