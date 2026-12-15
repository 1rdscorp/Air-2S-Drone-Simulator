import { describe, expect, it } from 'vitest';
import { SIM_DT } from '../core/gameLoop';
import { createDroneState } from '../drone/droneState';
import { flyFor, press, testFlight } from '../drone/flightTestKit';
import type { FlightWorld, Gap } from '../world/collision';
import { ENV_IDS } from '../world/environment';
import { TestField } from '../world/testField';
import {
  type Goal,
  highestGoal,
  isPlaced,
  MISSION_IDS,
  type MissionSite,
  siteNumber,
} from './mission';
import { type RunEvent, resultOf, startRun, stepRun } from './missionRun';
import { bearingDeg, isMissionId, MISSION_LIST, MISSIONS } from './missions';

/** A place for planning: level land at a height, with what the real places report (seed 1). */
function site(ground = 0, stats: MissionSite['stats'] = {}): MissionSite {
  return {
    spawn: { x: 0, y: ground, z: 0, headingDeg: 0 },
    stats,
    surfaceAt: () => ground,
  };
}

const SITES: Record<(typeof MISSION_IDS)[number], MissionSite> = {
  first: site(),
  gates: site(),
  pier: site(2.3, { pierHeadX: 44, pierHeadZ: 123, pierDeck: 3.1, pierHeadRadius: 2.3 }),
  wind: site(-12),
  lighthouse: site(10.1, {
    lighthouseX: -226.6,
    lighthouseZ: 535.3,
    lighthouseGround: 18.2,
    shipX: 168.4,
    shipZ: 326.3,
    shipRadius: 2.3,
  }),
  night: site(5, { roofX: 24.7, roofZ: -572.6, roofTop: 199.9, roofRadius: 2.2 }),
};

describe('the six missions', () => {
  it('are six, in the order of the list, each with its own name', () => {
    expect(MISSION_LIST.map((mission) => mission.id)).toEqual([...MISSION_IDS]);
    expect(MISSION_LIST).toHaveLength(6);
    expect(new Set(MISSION_LIST.map((mission) => mission.name)).size).toBe(6);
    for (const id of MISSION_IDS) {
      expect(MISSIONS[id].id).toBe(id);
    }
  });

  it('begin with the first take-off and end with a night landing in the city', () => {
    expect(MISSION_LIST[0]).toMatchObject({ id: 'first', place: 'test' });
    expect(MISSION_LIST[5]).toMatchObject({ id: 'night', place: 'city' });
    expect(MISSIONS.night.setup.time).toBe(22);
  });

  it('are flown in places that exist, with words for the list and the start', () => {
    for (const mission of MISSION_LIST) {
      expect(ENV_IDS).toContain(mission.place);
      expect(mission.summary.length).toBeGreaterThan(20);
      expect(mission.brief.length).toBeGreaterThan(20);
      // The brief is one message on the screen, next to the mission's panel: it has to fit.
      expect(mission.brief.length).toBeLessThanOrEqual(72);
    }
  });

  it('give more time than the good time, and no points for the last part of it', () => {
    for (const mission of MISSION_LIST) {
      expect(mission.parSeconds).toBeGreaterThan(20);
      expect(mission.limitSeconds).toBeGreaterThanOrEqual(mission.parSeconds * 3);
    }
  });

  it('know their names from the address', () => {
    expect(isMissionId('gates')).toBe(true);
    expect(isMissionId('moon')).toBe(false);
    expect(isMissionId(3)).toBe(false);
    // The address is read in small letters.
    for (const id of MISSION_IDS) {
      expect(id).toBe(id.toLowerCase());
    }
  });

  for (const id of MISSION_IDS) {
    describe(`"${MISSIONS[id].name}"`, () => {
      const mission = MISSIONS[id];
      const place = SITES[id];
      const goals = mission.plan(place);

      it('starts with a take-off and ends with a landing', () => {
        expect(goals[0]?.kind).toBe('takeOff');
        expect(goals[goals.length - 1]?.kind).toBe('land');
        expect(goals.length).toBeGreaterThanOrEqual(3);
      });

      it('says what to do at every goal', () => {
        for (const goal of goals) {
          expect(goal.text.length).toBeGreaterThan(10);
          expect(goal.text.length).toBeLessThan(80);
        }
      });

      it('puts every marker above the surface, at a size that can be flown', () => {
        for (const goal of goals.filter(isPlaced)) {
          const surface = place.surfaceAt(goal.x, goal.z);
          if (goal.kind === 'hover' || goal.kind === 'gate') {
            expect(goal.y - goal.radius).toBeGreaterThan(surface);
            expect(goal.radius).toBeGreaterThanOrEqual(1.8);
          }
          if (goal.kind === 'hover') {
            expect(goal.hold).toBeGreaterThanOrEqual(0);
            expect(goal.hold).toBeLessThanOrEqual(10);
          }
          if (goal.kind === 'land') {
            expect(goal.radius).toBeGreaterThanOrEqual(1.5);
          }
        }
      });

      it('gives the same goals every time', () => {
        expect(mission.plan(place)).toEqual(goals);
      });
    });
  }

  it('place their goals by what the place reports, wherever that is', () => {
    const moved = site(2.3, { pierHeadX: -80, pierHeadZ: 200, pierDeck: 4, pierHeadRadius: 2 });
    const goals = MISSIONS.pier.plan(moved);
    expect(goals[goals.length - 1]).toMatchObject({
      kind: 'land',
      x: -80,
      y: 4,
      z: 200,
      radius: 2,
    });
    // The gate is on the way there, and stands across the way.
    const gate = goals[1];
    expect(gate).toMatchObject({ kind: 'gate' });
    if (gate?.kind === 'gate') {
      expect(gate.headingDeg).toBeCloseTo(bearingDeg({ x: 0, z: 0 }, { x: -80, z: 200 }), 6);
      expect(gate.x).toBeLessThan(0);
      expect(gate.z).toBeGreaterThan(0);
    }
  });

  it('cannot be planned in a place that does not say where things are', () => {
    expect(() => MISSIONS.pier.plan(site())).toThrow(/pierHeadX/);
    expect(() => MISSIONS.night.plan(site(5, { roofX: 1, roofZ: 2 }))).toThrow(/roofTop/);
    expect(() => siteNumber(site(0, { shipX: 'somewhere' }), 'shipX')).toThrow();
    expect(siteNumber(site(0, { shipX: 12 }), 'shipX')).toBe(12);
  });

  it('put the photo of the lighthouse on its lantern', () => {
    const photo = MISSIONS.lighthouse.plan(SITES.lighthouse)[1];
    expect(photo).toMatchObject({ kind: 'photo', x: -226.6, z: 535.3 });
    // The lantern stands on a tower of 20 m, on ground 18.2 m up.
    expect(photo && isPlaced(photo) ? photo.y : 0).toBeGreaterThan(18.2 + 20);
    expect(photo && isPlaced(photo) ? photo.y : 0).toBeLessThan(18.2 + 25);
  });

  it('fly against the wind first in the wind mission', () => {
    const { wind } = MISSIONS.wind.setup;
    expect(wind?.speed).toBeGreaterThanOrEqual(8);
    const upwind = MISSIONS.wind.plan(SITES.wind)[2];
    expect(upwind?.kind).toBe('gate');
    if (upwind?.kind === 'gate') {
      // The gate stands where the wind comes from.
      expect(bearingDeg({ x: 0, z: 0 }, upwind)).toBeCloseTo(wind?.fromDeg ?? 0, 6);
      expect(upwind.headingDeg).toBe(wind?.fromDeg);
    }
  });
});

describe('bearingDeg', () => {
  it('is a compass bearing: north is -z, east is +x', () => {
    const here = { x: 0, z: 0 };
    expect(bearingDeg(here, { x: 0, z: -10 })).toBeCloseTo(0, 6);
    expect(bearingDeg(here, { x: 10, z: 0 })).toBeCloseTo(90, 6);
    expect(bearingDeg(here, { x: 0, z: 10 })).toBeCloseTo(180, 6);
    expect(bearingDeg(here, { x: -10, z: 0 })).toBeCloseTo(270, 6);
  });
});

describe('highestGoal', () => {
  it('is the top of the highest marker above the start', () => {
    const goals: Goal[] = [
      { kind: 'takeOff', text: 'Up', height: 1 },
      { kind: 'gate', text: 'Gate', x: 0, y: 40, z: 0, radius: 3, headingDeg: 0 },
      { kind: 'land', text: 'Roof', x: 0, y: 30, z: 0, radius: 2 },
    ];
    expect(highestGoal(goals, 5)).toBe(38);
    expect(highestGoal([{ kind: 'takeOff', text: 'Up', height: 1 }], 5)).toBe(0);
  });

  it('shows that the roof of the night mission needs more than the usual height limit', () => {
    const goals = MISSIONS.night.plan(SITES.night);
    expect(highestGoal(goals, SITES.night.spawn.y)).toBeGreaterThan(120);
    // Everything else stays under it.
    for (const id of MISSION_IDS.filter((other) => other !== 'night')) {
      expect(highestGoal(MISSIONS[id].plan(SITES[id]), SITES[id].spawn.y)).toBeLessThan(100);
    }
  });
});

describe('the missions of the test field, on the test field as it is', () => {
  const field = new TestField();
  const place: MissionSite = {
    spawn: { x: 0, y: 0, z: 0, headingDeg: 0 },
    stats: {},
    surfaceAt: (x, z) => field.heightAt(x, z),
  };
  const room: Gap = { floor: 0, ceiling: Infinity };

  it('have every gate and marker in free air, with room to fly through', () => {
    for (const id of ['first', 'gates'] as const) {
      for (const goal of MISSIONS[id].plan(place)) {
        if (goal.kind !== 'hover' && goal.kind !== 'gate') {
          continue;
        }
        field.spaceAt(goal.x, goal.z, goal.y, 0, room);
        expect(goal.y - room.floor).toBeGreaterThanOrEqual(1.5);
        expect(room.ceiling - goal.y).toBeGreaterThanOrEqual(1.2);
      }
    }
  });

  it('send the course between the pillars and under the arch', () => {
    const goals = MISSIONS.gates.plan(place);
    const pillars = goals[1];
    const arch = goals[5];
    expect(pillars).toMatchObject({ kind: 'gate', z: -22 });
    expect(arch).toMatchObject({ kind: 'gate', z: 20 });
    if (arch?.kind === 'gate') {
      // Under the beam: there is a ceiling over this gate, and the ring fits below it.
      field.spaceAt(arch.x, arch.z, arch.y, 0, room);
      expect(room.ceiling).toBeLessThan(5);
      expect(arch.y + arch.radius).toBeLessThanOrEqual(room.ceiling);
    }
    if (pillars?.kind === 'gate') {
      // A pillar stands to either side of the ring, just outside it.
      expect(field.heightAt(pillars.x - pillars.radius - 1, pillars.z)).toBeGreaterThan(5);
      expect(field.heightAt(pillars.x + pillars.radius + 1, pillars.z)).toBeGreaterThan(5);
    }
  });

  it('can be flown: the first mission, with the real flight model', () => {
    const mission = MISSIONS.first;
    const goals = mission.plan(place);
    const run = startRun(goals, mission);
    const events: RunEvent[] = [];
    const world: FlightWorld = {
      heightAt: (x, z) => field.heightAt(x, z),
      spaceAt: (x, z, y, time, out) => field.spaceAt(x, z, y, time, out),
      spawn: { x: 0, z: 0, heading: 0 },
    };
    const flight = testFlight(createDroneState(), { world });
    const watch = {
      watch: (state: typeof flight.state) => stepRun(run, state, false, SIM_DT, events),
    };
    const until = (reached: (state: typeof flight.state) => boolean) => ({
      ...watch,
      until: reached,
    });

    // Take off, climb into the first marker and wait there.
    press(flight, 'takeoffLand');
    flyFor(
      flight,
      6,
      {},
      until((state) => state.phase === 'flying'),
    );
    stepRun(run, flight.state, false, SIM_DT, events);
    expect(run.goal).toBe(1);
    flyFor(
      flight,
      10,
      { throttle: 0.6 },
      until((state) => state.y >= 9.2),
    );
    flyFor(
      flight,
      8,
      {},
      until(() => run.goal === 2),
    );
    expect(run.goal).toBe(2);
    // Forward into the second one.
    flyFor(
      flight,
      20,
      { pitch: 0.4 },
      until((state) => state.z <= -22),
    );
    flyFor(
      flight,
      8,
      {},
      until(() => run.goal === 3),
    );
    expect(run.goal).toBe(3);
    // Back over the pad, slower the nearer it is, and down.
    for (let i = 0; i < 200; i++) {
      const pitch = Math.max(-0.4, Math.min(0.4, flight.state.z * 0.05));
      flyFor(flight, 0.1, { pitch }, watch);
    }
    press(flight, 'takeoffLand');
    flyFor(
      flight,
      30,
      {},
      until((state) => state.phase === 'motorsOff'),
    );
    stepRun(run, flight.state, false, SIM_DT, events);

    expect(run.status).toBe('complete');
    expect(events.map((event) => event.type)).toEqual([
      'started',
      'goalReached',
      'goalReached',
      'goalReached',
      'goalReached',
      'complete',
    ]);
    const result = resultOf(run);
    expect(result.seconds).toBeLessThan(mission.parSeconds * 1.5);
    expect(result.landingMiss).toBeLessThan(1.5);
    expect(result.score).toBeGreaterThanOrEqual(65);
  });
});
