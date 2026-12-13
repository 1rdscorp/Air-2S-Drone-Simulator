import { describe, expect, it } from 'vitest';
import { AIR_2S_SPECS, BATTERY_CHOSEN, HOVER_POWER_W, RTH_CHOSEN } from './air2s.config';
import {
  batteryLevel,
  chargeUsed,
  landingNeed,
  landingSeconds,
  powerDraw,
  powerOf,
  returnNeed,
  setCharge,
} from './battery';
import { createDroneState, createFlyingState, distanceFromHome } from './droneState';
import { flyFor, hoverAwayFromHome, press, testFlight } from './flightTestKit';

/** Minutes a full battery lasts at a steady power. */
function minutes(watts: number): number {
  return (AIR_2S_SPECS.battery.energyWh / watts) * 60;
}

const SETTINGS = { drain: 1, returnAltitude: RTH_CHOSEN.altitude };

describe('power: the three published figures', () => {
  it('hovers for 30 minutes on a full battery', () => {
    expect(minutes(powerDraw(0, 0))).toBeCloseTo(AIR_2S_SPECS.maxHoverTimeMin, 6);
    expect(powerDraw(0, 0)).toBe(HOVER_POWER_W);
  });

  it('flies longest at a gentle speed: about 31 minutes', () => {
    let best = 0;
    let bestSpeed = 0;
    for (let speed = 0; speed <= 19; speed += 0.1) {
      const time = minutes(powerDraw(speed, 0));
      if (time > best) {
        best = time;
        bestSpeed = speed;
      }
    }
    expect(best).toBeGreaterThan(30.8);
    expect(best).toBeLessThan(31.5);
    expect(Math.round(best)).toBe(AIR_2S_SPECS.maxFlightTimeMin);
    // Slow forward flight, not a hover and not a dash.
    expect(bestSpeed).toBeGreaterThan(3);
    expect(bestSpeed).toBeLessThan(8);
  });

  it('flies furthest at a brisk speed: about 18.5 km', () => {
    let best = 0;
    let bestSpeed = 0;
    for (let speed = 1; speed <= 19; speed += 0.1) {
      const km = (speed * minutes(powerDraw(speed, 0)) * 60) / 1000;
      if (km > best) {
        best = km;
        bestSpeed = speed;
      }
    }
    expect(best).toBeGreaterThan(17.5);
    expect(best).toBeLessThan(19.5);
    expect(Math.abs(best - AIR_2S_SPECS.maxFlightDistanceKm)).toBeLessThan(0.6);
    expect(bestSpeed).toBeGreaterThan(11);
    expect(bestSpeed).toBeLessThan(17);
  });
});

describe('power: what costs more', () => {
  it('draws more when climbing and less when coming down, but never nothing', () => {
    expect(powerDraw(0, 6)).toBeGreaterThan(HOVER_POWER_W * 1.4);
    expect(powerDraw(0, 3)).toBeGreaterThan(powerDraw(0, 1));
    expect(powerDraw(0, -3)).toBeLessThan(HOVER_POWER_W);
    expect(powerDraw(0, -6)).toBeGreaterThanOrEqual(
      HOVER_POWER_W * BATTERY_CHOSEN.leastFlightShare,
    );
  });

  it('draws far more at top speed than in a hover', () => {
    expect(powerDraw(19, 0)).toBeGreaterThan(HOVER_POWER_W * 1.5);
    expect(powerDraw(19, 0)).toBeGreaterThan(powerDraw(15, 0));
    // Sport mode flat out empties the battery in well under 20 minutes.
    expect(minutes(powerDraw(19, 0))).toBeLessThan(20);
    expect(minutes(powerDraw(19, 0))).toBeGreaterThan(8);
  });

  it('counts the speed through the air: holding against wind costs as much as flying', () => {
    const hover = createFlyingState(50);
    hover.windX = 12; // the air moves, the aircraft stands
    expect(powerOf(hover)).toBeCloseTo(powerDraw(12, 0), 9);

    const downwind = createFlyingState(50);
    downwind.vx = 12;
    downwind.windX = 12; // carried along by the air
    expect(powerOf(downwind)).toBeCloseTo(HOVER_POWER_W, 9);
  });

  it('draws nothing with the motors off and little standing on the ground', () => {
    const parked = createDroneState();
    expect(powerOf(parked)).toBe(0);
    parked.phase = 'idle';
    expect(powerOf(parked)).toBeCloseTo(HOVER_POWER_W * BATTERY_CHOSEN.idleShare, 9);
    const crashed = createFlyingState(10);
    crashed.phase = 'crashed';
    expect(powerOf(crashed)).toBe(0);
  });

  it('turns power and time into percent of the battery', () => {
    expect(chargeUsed(HOVER_POWER_W, 18)).toBeCloseTo(1, 9);
    expect(chargeUsed(HOVER_POWER_W, 18, 10)).toBeCloseTo(10, 9);
    expect(chargeUsed(HOVER_POWER_W, 18, 0)).toBe(0);
  });
});

describe('levels and needs', () => {
  it('names the charge', () => {
    expect(batteryLevel(100)).toBe('ok');
    expect(batteryLevel(20.01)).toBe('ok');
    expect(batteryLevel(20)).toBe('low');
    expect(batteryLevel(10.01)).toBe('low');
    expect(batteryLevel(10)).toBe('critical');
    expect(batteryLevel(0.01)).toBe('critical');
    expect(batteryLevel(0)).toBe('empty');
  });

  it('keeps a charge that is put in between 0 and 100', () => {
    const state = createDroneState();
    setCharge(state, 140);
    expect(state.battery).toBe(100);
    setCharge(state, -5);
    expect(state.battery).toBe(0);
    expect(state.batteryLevel).toBe('empty');
    setCharge(state, 15);
    expect(state.batteryLevel).toBe('low');
  });

  it('knows how long a landing takes', () => {
    for (const height of [3, 30, 120]) {
      const flight = testFlight(createFlyingState(height));
      press(flight, 'takeoffLand');
      const started = flight.time;
      flyFor(flight, 200, {}, { until: (state) => state.phase === 'motorsOff' });
      const took = flight.time - started;
      expect(flight.state.onGround).toBe(true);
      expect(landingSeconds(height) / took).toBeGreaterThan(0.85);
      expect(landingSeconds(height) / took).toBeLessThan(1.15);
    }
    expect(landingNeed(120)).toBeGreaterThan(landingNeed(30));
    expect(landingNeed(120, 10)).toBeCloseTo(landingNeed(120) * 10, 9);
  });

  it('needs more for a longer way home, a higher climb and a headwind', () => {
    const near = hoverAwayFromHome(200, 0, 100);
    const far = hoverAwayFromHome(2000, 0, 100);
    const low = hoverAwayFromHome(2000, 0, 20);
    expect(returnNeed(far, SETTINGS, 0)).toBeGreaterThan(returnNeed(near, SETTINGS, 0) * 3);
    expect(returnNeed(low, SETTINGS, 0)).toBeGreaterThan(returnNeed(far, SETTINGS, 0));

    // Home lies to the west (-x). A wind from the west blows towards +x.
    const headwind = hoverAwayFromHome(2000, 0, 100);
    headwind.windEstimateX = 8;
    const tailwind = hoverAwayFromHome(2000, 0, 100);
    tailwind.windEstimateX = -8;
    expect(returnNeed(headwind, SETTINGS, 0)).toBeGreaterThan(returnNeed(far, SETTINGS, 0));
    expect(returnNeed(tailwind, SETTINGS, 0)).toBeLessThan(returnNeed(headwind, SETTINGS, 0));

    // Over home, all it needs is the way down.
    const over = hoverAwayFromHome(1, 0, 60);
    expect(returnNeed(over, SETTINGS, 0)).toBeCloseTo(landingNeed(60), 9);
  });
});

describe('the battery in a flight', () => {
  it('runs down by one percent in 18 seconds of hovering, and faster when asked to', () => {
    const real = flyFor(testFlight(createFlyingState(50)), 18);
    expect(real.state.battery).toBeCloseTo(99, 6);

    const fast = flyFor(testFlight(createFlyingState(50), { options: { drain: 10 } }), 18);
    expect(fast.state.battery).toBeCloseTo(90, 6);

    const never = flyFor(testFlight(createFlyingState(50), { options: { drain: 0 } }), 18);
    expect(never.state.battery).toBe(100);
  });

  it('runs down faster flying fast or climbing than hovering', () => {
    const hover = flyFor(testFlight(createFlyingState(200)), 20);
    const dash = flyFor(testFlight(createFlyingState(200)), 20, { pitch: 1, mode: 'S' });
    const climb = flyFor(testFlight(createFlyingState(200)), 20, { throttle: 1, mode: 'S' });
    const used = (flight: typeof hover): number => 100 - flight.state.battery;
    expect(used(dash)).toBeGreaterThan(used(hover) * 1.3);
    expect(used(climb)).toBeGreaterThan(used(hover) * 1.3);
  });

  it('does not run down with the motors off, and slowly with them idling', () => {
    const parked = flyFor(testFlight(createDroneState()), 60);
    expect(parked.state.battery).toBe(100);

    const idle = createDroneState();
    idle.phase = 'idle';
    const idling = flyFor(testFlight(idle), 60);
    expect(100 - idling.state.battery).toBeCloseTo((60 / 18) * BATTERY_CHOSEN.idleShare, 6);
  });

  it('warns at 20 %, and lands by itself at 10 % when it hovers over home', () => {
    const flight = testFlight(createFlyingState(20), { options: { drain: 5 } });
    const levels: string[] = [];
    flyFor(
      flight,
      900,
      {},
      {
        watch: (state) => {
          if (levels.at(-1) !== state.batteryLevel) {
            levels.push(state.batteryLevel);
          }
        },
        until: (state) => state.phase === 'motorsOff',
      },
    );
    expect(levels.slice(0, 2)).toEqual(['ok', 'low']);
    expect(flight.state.onGround).toBe(true);
    expect(flight.state.battery).toBeGreaterThan(BATTERY_CHOSEN.criticalPercent);
    expect(flight.state.battery).toBeLessThan(BATTERY_CHOSEN.criticalPercent + 4);
  });

  it('counts down and flies home while the charge still gets it there', () => {
    const flight = testFlight(hoverAwayFromHome(600, -400, 60), { options: { drain: 4 } });
    flyFor(flight, 600, {}, { until: (state) => state.batteryReturnCountdown > 0 });
    const asked = flight.state.battery;
    // Asked well before the battery is critical: there is a way to fly.
    expect(asked).toBeGreaterThan(BATTERY_CHOSEN.criticalPercent + 5);
    expect(flight.state.phase).toBe('flying');

    // Ten seconds to say no.
    flyFor(flight, BATTERY_CHOSEN.returnCountdown - 0.5);
    expect(flight.state.phase).toBe('flying');
    flyFor(flight, 1);
    expect(flight.state.phase).toBe('returning');
    expect(flight.state.returnByBattery).toBe(true);

    let forced = false;
    flyFor(
      flight,
      600,
      {},
      {
        watch: (state) => (forced ||= state.landingForced),
        until: (state) => state.phase === 'motorsOff',
      },
    );
    // Home, on the ground, by its own landing and with something left.
    expect(distanceFromHome(flight.state)).toBeLessThan(0.6);
    expect(flight.state.onGround).toBe(true);
    expect(forced).toBe(false);
    // What it kept in hand is still there, and not much more: it did not turn back early.
    expect(flight.state.battery).toBeGreaterThan(BATTERY_CHOSEN.criticalPercent);
    expect(flight.state.battery).toBeLessThan(BATTERY_CHOSEN.criticalPercent + 8);
  });

  it('lets the pilot stay out, asks no more, and then lands where it is', () => {
    const flight = testFlight(hoverAwayFromHome(600, -400, 60), { options: { drain: 4 } });
    flyFor(flight, 600, {}, { until: (state) => state.batteryReturnCountdown > 0 });
    press(flight, 'pause');
    expect(flight.state.batteryReturnCountdown).toBe(0);
    expect(flight.state.batteryReturnDeclined).toBe(true);

    // Not asked again; it hovers until the charge is critical.
    flyFor(flight, 600, {}, { until: (state) => state.phase !== 'flying' });
    expect(flight.state.phase).toBe('landing');
    expect(flight.state.landingForced).toBe(true);
    expect(flight.state.battery).toBeCloseTo(BATTERY_CHOSEN.criticalPercent, 1);

    // That landing cannot be stopped ...
    press(flight, 'pause');
    press(flight, 'takeoffLand');
    expect(flight.state.phase).toBe('landing');
    // ... but it can be steered.
    flyFor(flight, 3, { roll: 1 });
    expect(flight.state.x).toBeGreaterThan(602);

    flyFor(flight, 200, {}, { until: (state) => state.phase === 'motorsOff' });
    expect(flight.state.onGround).toBe(true);
    expect(distanceFromHome(flight.state)).toBeGreaterThan(500);
    expect(flight.state.landingForced).toBe(false);
  });

  it('starts the forced landing sooner from high up', () => {
    const startedAt = (height: number): number => {
      const flight = testFlight(hoverAwayFromHome(0, 0, height), { options: { drain: 20 } });
      flight.state.batteryReturnDeclined = true;
      flyFor(flight, 900, {}, { until: (state) => state.landingForced });
      return flight.state.battery;
    };
    expect(startedAt(10)).toBeCloseTo(BATTERY_CHOSEN.criticalPercent, 1);
    expect(startedAt(400)).toBeGreaterThan(BATTERY_CHOSEN.criticalPercent + 5);
  });

  it('stops the motors when nothing is left, in the air too', () => {
    const state = createFlyingState(400);
    setCharge(state, 1);
    const flight = testFlight(state, { options: { drain: 60 } });
    flyFor(flight, 60, {}, { until: (now) => now.battery === 0 });
    expect(flight.state.battery).toBe(0);
    expect(flight.state.batteryLevel).toBe('empty');
    expect(flight.state.phase).toBe('motorsOff');
    expect(flight.state.onGround).toBe(false);

    flyFor(flight, 30, {}, { until: (now) => now.phase === 'crashed' });
    expect(flight.state.phase).toBe('crashed');
  });

  it('does not start the motors with the battery all but empty', () => {
    const state = createDroneState();
    setCharge(state, 8);
    const flight = testFlight(state);
    press(flight, 'takeoffLand');
    expect(flight.state.phase).toBe('motorsOff');
    expect(flight.state.takeoffsRefused).toBe(1);

    // The stick command is refused as well.
    flyFor(flight, 3, { roll: 1, pitch: -1, yaw: -1, throttle: -1 });
    expect(flight.state.phase).toBe('motorsOff');
    expect(flight.state.takeoffsRefused).toBe(2);

    setCharge(state, 50);
    press(flight, 'takeoffLand');
    expect(flight.state.phase).toBe('takingOff');
  });

  it('asks again in the next flight', () => {
    const state = createDroneState();
    state.batteryReturnDeclined = true;
    state.returnByBattery = true;
    const flight = testFlight(state);
    press(flight, 'takeoffLand');
    expect(flight.state.batteryReturnDeclined).toBe(false);
    expect(flight.state.returnByBattery).toBe(false);
  });
});
