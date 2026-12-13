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
    ]);
    expect(flightMessage({ type: 'inWater' }).text).toBe('In the water · flight over');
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
