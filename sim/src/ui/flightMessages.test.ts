import { AUTO_KINDS, AUTO_NAMES, AUTO_REFUSALS, type AutoRefusal } from '../drone/autoFlight';
import { describe, expect, it } from 'vitest';
import { FLIGHT_EVENT_TYPES } from '../drone/flightEvents';
import { flightMessage } from './flightMessages';

describe('flightMessage', () => {
  it('has words for every flight event', () => {
    for (const type of FLIGHT_EVENT_TYPES) {
      const message = flightMessage({ type, mode: 'N' });

      expect(message.text.length, type).toBeGreaterThan(5);
      expect(message.key.length, type).toBeGreaterThan(0);
    }
  });

  it('names the new mode and its top speed', () => {
    expect(flightMessage({ type: 'modeChanged', mode: 'C' }).text).toBe('Cine mode · up to 5 m/s');
    expect(flightMessage({ type: 'modeChanged', mode: 'N' }).text).toBe(
      'Normal mode · up to 15 m/s',
    );
    expect(flightMessage({ type: 'modeChanged', mode: 'S' }).text).toBe(
      'Sport mode · up to 19 m/s',
    );
  });

  it('says how high the automatic take-off went', () => {
    expect(flightMessage({ type: 'takeoffComplete' }).text).toBe(
      'Take-off complete · hovering at 1.2 m',
    );
  });

  it('marks what the pilot must not miss as a warning', () => {
    const warnings = FLIGHT_EVENT_TYPES.filter(
      (type) => flightMessage({ type }).kind === 'warning',
    );

    expect(warnings).toEqual([
      'motorsCut',
      'hitGround',
      'crashed',
      'inWater',
      'controlLost',
      'highWind',
      'windTooStrong',
      'batteryReturnStarted',
      'batteryLow',
      'batteryReturnSoon',
      'batteryReturnDeclined',
      'batteryLanding',
      'batteryEmpty',
      'takeoffRefused',
      'obstacleAhead',
      'obstacleBehind',
      'obstacleAbove',
      'signalWeak',
      'signalLost',
      'failsafeReturn',
      'failsafeLanding',
      'failsafeHover',
      'heightLimit',
      'distanceLimit',
      'autoBlocked',
      'autoRefused',
    ]);
    expect(flightMessage({ type: 'inWater' }).text).toBe('In the water · flight over');
  });

  it('says what an automatic flight does as it begins, and how to stop it', () => {
    const texts = AUTO_KINDS.map((auto) => {
      const message = flightMessage({ type: 'autoStarted', auto });
      expect(message.key).toBe('auto');
      expect(message.kind).toBe('info');
      expect(message.text.startsWith(AUTO_NAMES[auto])).toBe(true);
      expect(message.text).toContain('Space');
      return message;
    });
    expect(new Set(texts.map((message) => message.text)).size).toBe(AUTO_KINDS.length);
    expect(flightMessage({ type: 'autoStarted', auto: 'circle' }).text).toBe(
      'Circle · once round the subject · Space stops',
    );
  });

  it('says how an automatic flight ended', () => {
    expect(flightMessage({ type: 'autoFinished', auto: 'helix' }).text).toBe(
      'Helix finished · back at its start · hovering',
    );
    expect(flightMessage({ type: 'autoStopped', auto: 'cruise' }).text).toBe(
      'Cruise control stopped · hovering',
    );
    expect(flightMessage({ type: 'autoBlocked', auto: 'pullAway' })).toEqual({
      key: 'auto',
      text: 'Pull away cannot go on from here · hovering',
      kind: 'warning',
    });
  });

  it('says why an automatic flight did not begin, and what to do about it', () => {
    const why = (reason: AutoRefusal): string =>
      flightMessage({ type: 'autoRefused', auto: 'orbit', reason }).text;
    expect(why('notFlying')).toBe('Orbit not started · take off first');
    expect(why('tooLow')).toBe('Orbit not started · climb to 2 m first');
    expect(why('tooClose')).toContain('tilt it up');
    expect(why('unheard')).toContain('does not hear the controller');
    expect(flightMessage({ type: 'autoRefused', auto: 'cruise', reason: 'noSticks' }).text).toBe(
      'Cruise control not started · hold the sticks where you want them, then press 9',
    );
    const all = AUTO_REFUSALS.map(why);
    expect(new Set(all).size).toBe(AUTO_REFUSALS.length);
  });

  it('tells the pilot what the obstacle sensors do, one message at a time', () => {
    expect(flightMessage({ type: 'obstacleAhead' })).toEqual({
      key: 'obstacle',
      text: 'Obstacle ahead · braking',
      kind: 'warning',
    });
    expect(flightMessage({ type: 'obstacleBehind' }).text).toBe('Obstacle behind · braking');
    expect(flightMessage({ type: 'obstacleAbove' }).text).toBe('Obstacle above');
    expect(flightMessage({ type: 'obstacleRound' })).toEqual({
      key: 'obstacle',
      text: 'Obstacle ahead · going round',
      kind: 'info',
    });
    expect(flightMessage({ type: 'obstacleOver' }).text).toBe('Obstacle ahead · climbing over');
  });

  it('tells the pilot about the wind, one message at a time', () => {
    expect(flightMessage({ type: 'highWind' }).text).toBe('High wind · fly with care');
    expect(flightMessage({ type: 'windTooStrong' }).text).toBe(
      'Wind too strong · the aircraft is drifting · come lower',
    );
    expect(flightMessage({ type: 'windEased' })).toEqual({
      key: 'wind',
      text: 'The wind has eased',
      kind: 'info',
    });
    expect(flightMessage({ type: 'highWind' }).key).toBe(
      flightMessage({ type: 'windTooStrong' }).key,
    );
  });

  it('lets a later message about the flight replace the earlier one', () => {
    expect(flightMessage({ type: 'takeoffStarted' }).key).toBe(
      flightMessage({ type: 'takeoffComplete' }).key,
    );
    expect(flightMessage({ type: 'motorsCut' }).key).toBe(flightMessage({ type: 'hitGround' }).key);
  });

  it('keeps home point, mode and controller messages apart from the flight ones', () => {
    const keys = new Set(
      (['homePointSet', 'takeoffStarted', 'modeChanged', 'controlLost'] as const).map(
        (type) => flightMessage({ type }).key,
      ),
    );

    expect(keys.size).toBe(4);
  });

  it('tells the pilot about the battery and the return to home', () => {
    expect(flightMessage({ type: 'returnStarted' })).toEqual({
      key: 'flight',
      text: 'Returning to home',
      kind: 'info',
    });
    expect(flightMessage({ type: 'batteryReturnStarted' }).text).toBe(
      'Low battery · returning to home',
    );
    expect(flightMessage({ type: 'homeReached' }).text).toBe('Over the home point · landing');
    expect(flightMessage({ type: 'batteryReturnSoon' }).text).toContain('returning in 10 s');
    // Battery news stands next to what the aircraft is doing, not in its place.
    const keys = (['batteryLow', 'batteryLanding', 'batteryEmpty', 'takeoffRefused'] as const).map(
      (type) => flightMessage({ type }).key,
    );
    expect(new Set(keys)).toEqual(new Set(['battery']));
  });
});

describe('messages about the signal and the limits', () => {
  it('says why the signal is weak or lost', () => {
    expect(flightMessage({ type: 'signalWeak', blocked: true }).text).toBe(
      'Weak signal · something is between you and the aircraft · climb or come back',
    );
    expect(flightMessage({ type: 'signalWeak', blocked: false }).text).toBe(
      'Weak signal · the aircraft is far away · come back',
    );
    expect(flightMessage({ type: 'signalLost', blocked: true }).text).toBe(
      'Signal lost · something is between you and the aircraft',
    );
    expect(flightMessage({ type: 'signalLost' }).text).toBe(
      'Signal lost · the aircraft is out of range',
    );
    expect(flightMessage({ type: 'signalRestored' })).toEqual({
      key: 'signal',
      text: 'Signal restored',
      kind: 'info',
    });
  });

  it('says what the aircraft does after six seconds without the controller', () => {
    expect(flightMessage({ type: 'failsafeReturn' }).text).toBe(
      'No signal for 6 s · returning to home',
    );
    expect(flightMessage({ type: 'failsafeLanding' }).text).toBe('No signal for 6 s · landing');
    expect(flightMessage({ type: 'failsafeHover' }).text).toBe(
      'No signal for 6 s · hovering until it is back',
    );
    expect(flightMessage({ type: 'failsafeReturn' }).key).toBe('flight');
  });

  it('names the limit that was reached, with its number when it is known', () => {
    expect(flightMessage({ type: 'heightLimit', limit: 120 }).text).toBe(
      'Height limit reached · 120 m above home',
    );
    expect(flightMessage({ type: 'distanceLimit', limit: 500 }).text).toBe(
      'Distance limit reached · 500 m from home',
    );
    expect(flightMessage({ type: 'heightLimit' }).text).toBe('Height limit reached');
    expect(flightMessage({ type: 'distanceLimit', limit: Infinity }).text).toBe(
      'Distance limit reached',
    );
  });
});
